import type { Revision } from '../../api/types'

export interface StorageCapabilities {
  atomicReplace: boolean
  modifiedTime: boolean
  contentVersion: boolean
  conditionalWrite: boolean
  watch: boolean
  locking: boolean
  caseSensitive: boolean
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
