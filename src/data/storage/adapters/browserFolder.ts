import type { FileStore } from '../../../utils/fileStoreTypes'
import { parseCSV, serializeCSV } from '../../codecs/csv'
import type { FileSnapshot, FolderPort } from '../folderPort'
import type { StorageCapabilities, StoragePort } from '../port'
import { createHandleIO } from './handleIO'

/**
 * What a real folder offers. `modifiedTime` (File.lastModified) is what the safety middleware needs to tell that a
 * file changed outside this tab; `locking` is Web Locks and `watch` is the BroadcastChannel. Nothing here is a
 * content version or a conditional write, and the browser does not say whether the volume is case sensitive.
 * `holdsFailedWrites` is not declared: only the safety middleware holds a write it cannot make.
 */
export const BROWSER_FOLDER_CAPABILITIES: StorageCapabilities = {
  atomicReplace: true,
  modifiedTime: true,
  contentVersion: false,
  conditionalWrite: false,
  watch: true,
  locking: true,
  caseSensitive: true,
}

const CHANNEL_NAME = 'filestore-sync'
const WRITE_DEBOUNCE_MS = 300

/** What the typed `FileStore` methods read and write through: the port itself, or the safety middleware over it. */
export type StorageLayer = Pick<StoragePort, 'read' | 'write' | 'delete'> & { flush(): Promise<void> }

interface PendingWrite {
  timer: ReturnType<typeof setTimeout>
  bytes: Uint8Array
  waiters: { resolve: () => void; reject: (reason: unknown) => void }[]
}

const isNotFound = (error: unknown): boolean =>
  error instanceof DOMException
    ? error.name === 'NotFoundError'
    : (error as { name?: string })?.name === 'NotFoundError'

const isJsonPath = (path: string): boolean => path.toLowerCase().endsWith('.json')

const isTextPath = (path: string): boolean => isJsonPath(path) || path.toLowerCase().endsWith('.csv')

const encoder = new TextEncoder()
const decoder = new TextDecoder()

const splitPath = (path: string): { dirs: string[]; name: string } => {
  const segments = path.split('/').filter(Boolean)
  const name = segments.pop() ?? ''
  return { dirs: segments, name }
}

async function withLock<T>(name: string, fn: () => Promise<T>): Promise<T> {
  const locks = typeof navigator !== 'undefined' ? navigator.locks : undefined
  if (!locks?.request) return fn()
  return locks.request(name, fn) as Promise<T>
}

/**
 * FileStore backed by the File System Access API, over a user-chosen folder. This is the browser-folder adapter: it
 * is the only code that talks to a directory handle. It is a plain storage adapter; the data safety net is
 * middleware around `storage` (src/data/middleware/safety).
 *
 * Reads are cached in memory; writes are debounced per path (300ms), guarded by a `navigator.locks` lock so
 * concurrent tabs never interleave, and announced on a BroadcastChannel so other tabs drop their stale cache.
 * The typed methods read and write through `io`, which is `storage` until a middleware is put in front of it.
 */
export class BrowserFolderAdapter implements FileStore {
  readonly capabilities: StorageCapabilities = { ...BROWSER_FOLDER_CAPABILITIES }
  /** The raw bytes view of the folder, for middleware. */
  readonly storage: FolderPort
  private root: FileSystemDirectoryHandle | null = null
  private cache = new Map<string, unknown>()
  private pending = new Map<string, PendingWrite>()
  private subscribers = new Map<string, Set<() => void>>()
  private channel: BroadcastChannel | null = null
  private io: StorageLayer

  /** Without a handle the store stays unattached until `init(handle)` is called. */
  constructor(handle?: FileSystemDirectoryHandle) {
    this.storage = this.createPort()
    this.io = this.storage
    if (handle) this.attach(handle)
  }

  async init(handle: FileSystemDirectoryHandle): Promise<void> {
    this.attach(handle)
  }

  /** Puts `layer` between the typed methods and the port. */
  useStorage(layer: StorageLayer): void {
    this.io = layer
  }

  private attach(handle: FileSystemDirectoryHandle): void {
    this.root = handle
    this.cache.clear()
    this.setupChannel()
  }

  getHandle(): FileSystemDirectoryHandle | null {
    return this.root
  }

  subscribe(path: string, cb: () => void): () => void {
    let set = this.subscribers.get(path)
    if (!set) {
      set = new Set()
      this.subscribers.set(path, set)
    }
    set.add(cb)
    return () => {
      this.subscribers.get(path)?.delete(cb)
    }
  }

  async readJSON<T>(path: string, fallback: T): Promise<T> {
    if (this.cache.has(path)) return this.cache.get(path) as T
    const bytes = await this.io.read(path)
    if (bytes === null) return fallback
    try {
      const parsed = JSON.parse(decoder.decode(bytes)) as T
      this.cache.set(path, parsed)
      return parsed
    } catch {
      return fallback
    }
  }

  async writeJSON(path: string, data: unknown): Promise<void> {
    const serialized = JSON.stringify(data, null, 2)
    if (serialized === undefined) {
      console.error(`FileStore.writeJSON: value for "${path}" is not serializable`)
      return
    }
    this.cache.set(path, data)
    return this.io.write(path, encoder.encode(serialized))
  }

  async readCSV(path: string): Promise<string[][]> {
    const cached = this.cache.get(path)
    if (Array.isArray(cached)) return cached as string[][]
    const bytes = await this.io.read(path)
    if (bytes === null) return []
    const rows = parseCSV(decoder.decode(bytes))
    this.cache.set(path, rows)
    return rows
  }

  async writeCSV(path: string, rows: string[][]): Promise<void> {
    this.cache.set(path, rows)
    return this.io.write(path, encoder.encode(serializeCSV(rows)))
  }

  async readBinary(path: string): Promise<ArrayBuffer | null> {
    const cached = this.cache.get(path)
    if (cached instanceof ArrayBuffer) return cached
    const bytes = await this.io.read(path)
    if (bytes === null) return null
    const buffer =
      bytes.byteOffset === 0 && bytes.byteLength === bytes.buffer.byteLength
        ? (bytes.buffer as ArrayBuffer)
        : (bytes.slice().buffer as ArrayBuffer)
    this.cache.set(path, buffer)
    return buffer
  }

  async writeBinary(path: string, data: ArrayBuffer): Promise<void> {
    this.cache.set(path, data)
    return this.io.write(path, new Uint8Array(data))
  }

  async exists(path: string): Promise<boolean> {
    if (this.cache.has(path)) return true
    if (!this.root) return false
    const { dirs, name } = splitPath(path)
    const dir = await this.resolveDir(dirs, false)
    if (!dir) return false
    try {
      await dir.getFileHandle(name)
      return true
    } catch (error) {
      if (isNotFound(error)) return false
      throw error
    }
  }

  async listFiles(dir: string): Promise<string[]> {
    if (!this.root) return []
    const segments = dir.split('/').filter(Boolean)
    const handle = await this.resolveDir(segments, false)
    if (!handle) return []
    const names: string[] = []
    try {
      for await (const entry of handle.values()) {
        names.push(entry.name)
      }
    } catch (error) {
      if (!isNotFound(error)) throw error
    }
    return names.sort()
  }

  async delete(path: string): Promise<void> {
    await this.io.delete(path)
  }

  /** Flushes any debounced writes immediately. */
  async flush(): Promise<void> {
    await this.io.flush()
  }

  /* ── The port ─────────────────────────────────────────────── */

  private createPort(): FolderPort {
    return {
      capabilities: this.capabilities,
      attached: () => this.root !== null,
      read: path => this.readBytes(path),
      write: (path, bytes) => this.queueWrite(path, bytes),
      delete: path => this.removeFile(path),
      list: dir => this.listFiles(dir),
      stat: async path => {
        const file = await this.readFile(path)
        return file === null ? null : { size: file.size, modifiedTime: file.lastModified }
      },
      watch: (path, cb) => this.subscribe(path, cb),
      readFile: path => this.readFile(path),
      writeNow: (path, data) => this.writeNow(path, data),
      removeNow: async path => {
        if (this.root) await createHandleIO(this.root).remove(path)
      },
      listEntries: async dir => (this.root ? createHandleIO(this.root).list(dir) : []),
      withLock: (path, fn) => withLock(`filestore:${path}`, fn),
      queryPermission: async () => {
        const root = this.root
        return root?.queryPermission ? root.queryPermission({ mode: 'readwrite' }) : null
      },
      requestPermission: async () => {
        const root = this.root
        if (!root) return 'denied'
        return (await root.requestPermission?.({ mode: 'readwrite' })) ?? 'granted'
      },
      flush: () => this.flushWrites(),
      hasPendingWrites: () => this.pending.size > 0,
      isLoaded: path => this.cache.has(path),
      loadedPaths: () => [...this.cache.keys()],
      cachedBytes: path => this.cachedBytes(path),
      dropCached: path => {
        this.cache.delete(path)
      },
      notify: path => this.notify(path),
      announce: path => this.announce(path),
    }
  }

  private async writeNow(path: string, data: string | Uint8Array): Promise<void> {
    if (this.root) await createHandleIO(this.root).write(path, data)
  }

  /** The tab's own version of a file as it would be saved, for a file nobody has edited since it loaded. */
  private cachedBytes(path: string): Uint8Array | null {
    const data = this.cache.get(path)
    if (data === undefined) return null
    const value = path.toLowerCase().endsWith('.csv') ? serializeCSV(data as string[][]) : JSON.stringify(data, null, 2)
    return encoder.encode(value)
  }

  private async removeFile(path: string): Promise<void> {
    this.cache.delete(path)
    const queued = this.pending.get(path)
    if (queued) {
      clearTimeout(queued.timer)
      this.pending.delete(path)
      queued.waiters.forEach(w => w.resolve())
    }
    if (!this.root) return
    const { dirs, name } = splitPath(path)
    const dir = await this.resolveDir(dirs, false)
    if (!dir) return
    try {
      await withLock(`filestore:${path}`, () => dir.removeEntry(name))
    } catch (error) {
      if (!isNotFound(error)) throw error
    }
    this.announce(path)
  }

  /* ── Internals ─────────────────────────────────────────────── */

  private setupChannel(): void {
    if (this.channel || typeof BroadcastChannel === 'undefined') return
    this.channel = new BroadcastChannel(CHANNEL_NAME)
    this.channel.onmessage = (event: MessageEvent<{ path?: string }>) => {
      const path = event.data?.path
      if (!path) return
      this.cache.delete(path)
      this.notify(path)
    }
  }

  private notify(path: string): void {
    const subs = this.subscribers.get(path)
    if (!subs) return
    for (const cb of subs) {
      try {
        cb()
      } catch (error) {
        console.error('FileStore subscriber error:', error)
      }
    }
  }

  private announce(path: string): void {
    this.notify(path)
    try {
      this.channel?.postMessage({ path })
    } catch (error) {
      console.error('FileStore broadcast error:', error)
    }
  }

  private async resolveDir(segments: string[], create: boolean): Promise<FileSystemDirectoryHandle | null> {
    if (!this.root) return null
    let current = this.root
    for (const segment of segments) {
      try {
        current = await current.getDirectoryHandle(segment, { create })
      } catch (error) {
        if (isNotFound(error)) return null
        throw error
      }
    }
    return current
  }

  private async readFile(path: string): Promise<File | null> {
    if (!this.root) return null
    const { dirs, name } = splitPath(path)
    const dir = await this.resolveDir(dirs, false)
    if (!dir) return null
    try {
      const handle = await dir.getFileHandle(name)
      return await handle.getFile()
    } catch (error) {
      if (isNotFound(error)) return null
      throw error
    }
  }

  private async readBytes(path: string): Promise<Uint8Array | null> {
    const file: FileSnapshot | null = await this.readFile(path)
    return file === null ? null : new Uint8Array(await file.arrayBuffer())
  }

  private queueWrite(path: string, bytes: Uint8Array): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      const existing = this.pending.get(path)
      if (existing) {
        clearTimeout(existing.timer)
        existing.bytes = bytes
        existing.waiters.push({ resolve, reject })
        existing.timer = setTimeout(() => void this.flushPath(path), WRITE_DEBOUNCE_MS)
        return
      }
      this.pending.set(path, {
        bytes,
        waiters: [{ resolve, reject }],
        timer: setTimeout(() => void this.flushPath(path), WRITE_DEBOUNCE_MS),
      })
    })
  }

  private async flushWrites(): Promise<void> {
    await Promise.all(
      [...this.pending.keys()].map(path => {
        const entry = this.pending.get(path)
        if (!entry) return Promise.resolve()
        clearTimeout(entry.timer)
        return this.flushPath(path)
      }),
    )
  }

  private async flushPath(path: string): Promise<void> {
    const entry = this.pending.get(path)
    if (!entry) return
    this.pending.delete(path)
    try {
      await withLock(`filestore:${path}`, () =>
        this.writeNow(path, isTextPath(path) ? decoder.decode(entry.bytes) : entry.bytes),
      )
    } catch (error) {
      entry.waiters.forEach(w => w.reject(error))
      return
    }
    this.announce(path)
    entry.waiters.forEach(w => w.resolve())
  }
}

/** Shared app-wide instance. Uninitialized until a folder is picked. */
export const createFileStore = (): FileStore => new BrowserFolderAdapter()

export default BrowserFolderAdapter
