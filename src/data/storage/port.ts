import type { Revision } from '../../api/types'

export interface StorageCapabilities {
  atomicReplace: boolean
  modifiedTime: boolean
  contentVersion: boolean
  conditionalWrite: boolean
  watch: boolean
  locking: boolean
  caseSensitive: boolean
  /**
   * The store itself holds a write it cannot make (unreadable or corrupt file, lost permission), keeps the file
   * as it is and reports the problem, so a repository must still hand it the write instead of refusing early.
   * Set by the safety middleware while it is on; a plain adapter never declares it.
   */
  holdsFailedWrites?: boolean
}

export interface StoragePort {
  read(path: string): Promise<Uint8Array | null>
  write(path: string, bytes: Uint8Array, opts?: { ifMatch?: Revision }): Promise<void>
  delete(path: string): Promise<void>
  /** Direct children, sorted. */
  list(dir: string): Promise<string[]>
  stat(path: string): Promise<{ size: number; modifiedTime?: number } | null>
  /** Only when `capabilities.watch` is true. */
  watch?(path: string, cb: () => void): () => void
  readonly capabilities: StorageCapabilities
}

/** The safety middleware (M8.B) wraps a port that can tell a file changed outside this tab; a memory port cannot. */
export const supportsSafetyMiddleware = (capabilities: StorageCapabilities): boolean =>
  capabilities.conditionalWrite || capabilities.modifiedTime
