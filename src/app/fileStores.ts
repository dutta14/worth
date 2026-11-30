import { GuardedFileStore } from '../data/middleware/safety/guardedFileStore'
import type { FileStore } from '../data/storage/fileStore'
import { BrowserFolderAdapter } from '../data/storage/adapters/browserFolder'
import { MemoryAdapter } from '../data/storage/adapters/memory'

/*
 * The legacy FileStore the UI contexts still hold (FileStoreContext), built here so they do not import the data
 * layer. TODO(M9): delete with useFileStore; the folder lifecycle moves to VaultLocator.
 */
export type { FileStore, SafetyNetStore } from '../data/storage/fileStore'
export { isSafetyNetStore } from '../data/storage/fileStore'
export type { MemoryAdapter } from '../data/storage/adapters/memory'

/** A store over the user's folder, with the data safety net in front of it. It has no folder until `init`. */
export const createFolderFileStore = (): FileStore => new GuardedFileStore(new BrowserFolderAdapter())

/** A store that lives in memory: demo mode, e2e mode and the default before a folder is picked. */
export const createMemoryFileStore = (): MemoryAdapter => new MemoryAdapter()
