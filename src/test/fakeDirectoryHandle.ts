import { vi } from 'vitest'

/*
 * A fake File System Access directory, enough for BrowserFolderAdapter. Files live in memory, every commit moves the
 * file's modified time forward, and `faults` lets a test make a write fail the way a disk or permission error does.
 */

const notFound = (): DOMException => new DOMException('not found', 'NotFoundError')

/** Every commit takes the next tick, so a file's modified time moves only when something writes it. */
let clock = 1_000_000
export const tick = (): number => (clock += 1000)

export class FakeFileHandle {
  kind = 'file' as const
  constructor(
    public name: string,
    private dir: FakeDirectoryHandle,
  ) {}

  async getFile(): Promise<File> {
    const data = this.dir.contents.get(this.name)
    if (data === undefined) throw notFound()
    return new File([data], this.name, { lastModified: this.dir.mtimes.get(this.name) ?? 1000 })
  }

  async createWritable() {
    const dir = this.dir
    const name = this.name
    dir.faults.createWritable?.(name)
    let buffer: string | Blob = ''
    return {
      async write(data: string | Blob) {
        buffer = data
      },
      async close() {
        dir.faults.close?.(name)
        dir.contents.set(name, buffer)
        dir.mtimes.set(name, tick())
      },
    }
  }
}

export class FakeDirectoryHandle {
  kind = 'directory' as const
  contents = new Map<string, string | Blob>()
  mtimes = new Map<string, number>()
  dirs = new Map<string, FakeDirectoryHandle>()
  /** Hooks that throw to simulate disk and permission faults. */
  faults: { createWritable?: (name: string) => void; close?: (name: string) => void } = {}
  queryPermission = vi.fn<() => Promise<PermissionState>>(async () => 'granted')
  requestPermission = vi.fn<() => Promise<PermissionState>>(async () => 'granted')
  constructor(public name = 'root') {}

  async getDirectoryHandle(name: string, options?: { create?: boolean }): Promise<FakeDirectoryHandle> {
    let dir = this.dirs.get(name)
    if (!dir) {
      if (!options?.create) throw notFound()
      dir = new FakeDirectoryHandle(name)
      this.dirs.set(name, dir)
    }
    return dir
  }

  async getFileHandle(name: string, options?: { create?: boolean }): Promise<FakeFileHandle> {
    if (!this.contents.has(name)) {
      if (!options?.create) throw notFound()
      this.contents.set(name, '')
    }
    return new FakeFileHandle(name, this)
  }

  async removeEntry(name: string): Promise<void> {
    if (!this.contents.delete(name) && !this.dirs.delete(name)) throw notFound()
  }

  async *values() {
    for (const name of this.contents.keys()) yield new FakeFileHandle(name, this)
    for (const dir of this.dirs.values()) yield dir
  }

  /** The folder at a slash-separated path, created on the way when `create` is set. */
  private dirAt(segments: string[], create: boolean): FakeDirectoryHandle | undefined {
    const [first, ...rest] = segments
    if (first === undefined) return this
    let next = this.dirs.get(first)
    if (!next && create) {
      next = new FakeDirectoryHandle(first)
      this.dirs.set(first, next)
    }
    return next?.dirAt(rest, create)
  }

  /** Puts a file at a slash-separated path, creating the folders on the way. Text stays text, bytes become a Blob. */
  put(path: string, data: string | ArrayBuffer): void {
    const segments = path.split('/')
    const name = segments.pop() as string
    const dir = this.dirAt(segments, true) as FakeDirectoryHandle
    dir.contents.set(name, typeof data === 'string' ? data : new Blob([data]))
    dir.mtimes.set(name, tick())
  }

  /** The text of a file, or null when it is absent. */
  text(path: string): string | null {
    const segments = path.split('/')
    const name = segments.pop() as string
    const data = this.dirAt(segments, false)?.contents.get(name)
    return typeof data === 'string' ? data : null
  }
}

export const asDirectoryHandle = (dir: FakeDirectoryHandle): FileSystemDirectoryHandle =>
  dir as unknown as FileSystemDirectoryHandle
