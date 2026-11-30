import { GuardedFileStore } from '../data/middleware/safety/guardedFileStore'
import { BrowserFolderAdapter } from '../data/storage/adapters/browserFolder'
import type { FileStore } from './fileStoreTypes'

/**
 * The browser-folder store with the data safety net in front of it: what the UI contexts have always called
 * `FileSystemFileStore`. The adapter and the middleware are separate objects, reachable as `host` and `middleware`.
 */
export class FileSystemFileStore extends GuardedFileStore {
  constructor(handle?: FileSystemDirectoryHandle) {
    super(new BrowserFolderAdapter(handle))
  }
}

export const createFileStore = (): FileStore => new FileSystemFileStore()

// TODO(M8.D): delete; the implementation moved to src/data/storage/adapters/browserFolder.ts and src/data/middleware/safety.
export default FileSystemFileStore
