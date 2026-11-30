import type { FileStore } from '../fileStore'
import { parseCSV, serializeCSV } from '../../codecs/csv'
import type { StorageCapabilities } from '../port'

type Entry = string | ArrayBuffer

/**
 * What a Map offers: change notifications and nothing the safety middleware needs (no modified time, no conditional
 * write), so a demo or test session is never wrapped by it and shows no safety API.
 */
export const MEMORY_CAPABILITIES: StorageCapabilities = {
  atomicReplace: false,
  modifiedTime: false,
  contentVersion: false,
  conditionalWrite: false,
  watch: true,
  locking: false,
  caseSensitive: true,
}

/**
 * In-memory FileStore. Writes land in a Map synchronously, so tests and demo
 * mode never touch disk. Subscribers fire on every write/delete for the path.
 */
export class MemoryAdapter implements FileStore {
  readonly capabilities: StorageCapabilities = { ...MEMORY_CAPABILITIES }
  private files = new Map<string, Entry>()
  private subscribers = new Map<string, Set<() => void>>()

  async init(): Promise<void> {
    /* nothing to initialize */
  }

  getHandle(): null {
    return null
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
    const raw = this.files.get(path)
    if (typeof raw !== 'string') return fallback
    try {
      return JSON.parse(raw) as T
    } catch {
      return fallback
    }
  }

  async writeJSON(path: string, data: unknown): Promise<void> {
    const serialized = JSON.stringify(data, null, 2)
    if (serialized === undefined) return
    this.files.set(path, serialized)
    this.notify(path)
  }

  async readCSV(path: string): Promise<string[][]> {
    const raw = this.files.get(path)
    if (typeof raw !== 'string') return []
    return parseCSV(raw)
  }

  async writeCSV(path: string, rows: string[][]): Promise<void> {
    this.files.set(path, serializeCSV(rows))
    this.notify(path)
  }

  async readBinary(path: string): Promise<ArrayBuffer | null> {
    const raw = this.files.get(path)
    return raw instanceof ArrayBuffer ? raw : null
  }

  async writeBinary(path: string, data: ArrayBuffer): Promise<void> {
    this.files.set(path, data)
    this.notify(path)
  }

  async exists(path: string): Promise<boolean> {
    return this.files.has(path)
  }

  async listFiles(dir: string): Promise<string[]> {
    const prefix = dir === '' || dir === '.' ? '' : dir.replace(/\/+$/, '') + '/'
    const names: string[] = []
    for (const key of this.files.keys()) {
      if (!key.startsWith(prefix)) continue
      const rest = key.slice(prefix.length)
      if (rest === '' || rest.includes('/')) continue
      names.push(rest)
    }
    return names.sort()
  }

  async delete(path: string): Promise<void> {
    this.files.delete(path)
    this.notify(path)
  }

  /** Tells the subscribers of a path it changed without writing anything: how the e2e vault fakes an outside edit. */
  announce(path: string): void {
    this.notify(path)
  }

  private notify(path: string): void {
    const subs = this.subscribers.get(path)
    if (!subs) return
    for (const cb of [...subs]) {
      try {
        cb()
      } catch (error) {
        console.error('MemoryFileStore subscriber error:', error)
      }
    }
  }
}

export default MemoryAdapter

/** TODO(M9): the name tests and the demo seed know it by, until they take a StoragePort. */
export { MemoryAdapter as MemoryFileStore }
