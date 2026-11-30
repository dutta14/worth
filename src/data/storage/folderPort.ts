import type { RawEntry } from '../middleware/safety/backupManager'
import type { StoragePort } from './port'

/** A file's metadata, with its bytes on request: a cloud placeholder is not read just to look at its size. */
export interface FileSnapshot {
  readonly size: number
  readonly lastModified: number
  arrayBuffer(): Promise<ArrayBuffer>
}

/**
 * What the safety middleware needs from a folder-backed port beyond `StoragePort`. `read`/`write`/`delete` are the
 * port's own behavior (a 300ms write queue, a lock per path); the rest let the middleware run its own queue and
 * checks inside that lock and keep the typed read cache honest.
 */
export interface FolderPort extends StoragePort {
  /** False until a folder is attached; the middleware then writes nothing. */
  attached(): boolean
  readFile(path: string): Promise<FileSnapshot | null>
  /** Writes at once: no queue, no lock, no broadcast. Creates missing folders. */
  writeNow(path: string, data: string | Uint8Array): Promise<void>
  /** Removes at once: no lock, no broadcast. A missing file is not an error. */
  removeNow(path: string): Promise<void>
  /** Direct children with their kind and size, for the backup and corrupt-copy code. */
  listEntries(dir: string): Promise<RawEntry[]>
  withLock<T>(path: string, fn: () => Promise<T>): Promise<T>
  /** `null` when the port cannot be asked. */
  queryPermission(): Promise<PermissionState | null>
  requestPermission(): Promise<PermissionState>
  /** Starts every queued write now and resolves once they have settled. */
  flush(): Promise<void>
  hasPendingWrites(): boolean
  /** The file's data is held in the read cache, so this tab has loaded it. */
  isLoaded(path: string): boolean
  loadedPaths(): string[]
  /** The tab's own version of a loaded file as it would be saved. */
  cachedBytes(path: string): Uint8Array | null
  /** Forgets the cached value so the next read goes to the disk. */
  dropCached(path: string): void
  /** Tells this tab's subscribers the file changed. */
  notify(path: string): void
  /** `notify`, plus the other tabs. */
  announce(path: string): void
}
