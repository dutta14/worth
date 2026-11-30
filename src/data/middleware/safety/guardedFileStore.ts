import type { VaultRoot } from '../../../platform/vaultLocator'
import type { FileStore, SafetyNetStore } from '../../storage/fileStore'
import type { FolderPort } from '../../storage/folderPort'
import type { StorageCapabilities } from '../../storage/port'
import { supportsSafetyMiddleware } from '../../storage/port'
import { SafetyMiddleware } from './middleware'
import type { SafetyOptions } from './middleware'
import type { BackupEntry, CorruptAction, ExternalAction, SafetySnapshot } from './safetyNet'

/** A `FileStore` whose typed methods can be pointed at a middleware over its own `FolderPort`. */
export interface SafetyHost extends FileStore {
  readonly storage: FolderPort
  useStorage(layer: SafetyMiddleware): void
  flush(): Promise<void>
}

/**
 * The legacy `FileStore` + `SafetyNetStore` surface (what the UI contexts use) over a store whose I/O runs through
 * the safety middleware. Typed reads and writes go to the host store, which routes them through the middleware;
 * the safety calls go to the middleware.
 */
export class GuardedFileStore implements FileStore, SafetyNetStore {
  readonly middleware: SafetyMiddleware

  constructor(
    readonly host: SafetyHost,
    options?: SafetyOptions,
  ) {
    this.middleware = new SafetyMiddleware(host.storage, options)
    host.useStorage(this.middleware)
  }

  /** `holdsFailedWrites` is true while the safety net is on, because the middleware is what holds the write. */
  get capabilities(): StorageCapabilities {
    return this.middleware.capabilities
  }

  async init(root: VaultRoot): Promise<void> {
    await this.host.init(root)
    this.middleware.reset()
  }

  getHandle(): VaultRoot | null {
    return this.host.getHandle()
  }

  readJSON<T>(path: string, fallback: T): Promise<T> {
    return this.host.readJSON(path, fallback)
  }

  writeJSON(path: string, data: unknown): Promise<void> {
    return this.host.writeJSON(path, data)
  }

  readCSV(path: string): Promise<string[][]> {
    return this.host.readCSV(path)
  }

  writeCSV(path: string, rows: string[][]): Promise<void> {
    return this.host.writeCSV(path, rows)
  }

  readBinary(path: string): Promise<ArrayBuffer | null> {
    return this.host.readBinary(path)
  }

  writeBinary(path: string, data: ArrayBuffer): Promise<void> {
    return this.host.writeBinary(path, data)
  }

  exists(path: string): Promise<boolean> {
    return this.host.exists(path)
  }

  listFiles(dir: string): Promise<string[]> {
    return this.host.listFiles(dir)
  }

  delete(path: string): Promise<void> {
    return this.host.delete(path)
  }

  subscribe(path: string, cb: () => void): () => void {
    return this.host.subscribe(path, cb)
  }

  flush(): Promise<void> {
    return this.host.flush()
  }

  configureSafety(opts: { enabled: boolean }): void {
    this.middleware.configureSafety(opts)
  }

  getSafetySnapshot(): SafetySnapshot {
    return this.middleware.getSafetySnapshot()
  }

  subscribeSafety(cb: () => void): () => void {
    return this.middleware.subscribeSafety(cb)
  }

  hasUnsavedWork(): boolean {
    return this.middleware.hasUnsavedWork()
  }

  retryFailed(): Promise<void> {
    return this.middleware.retryFailed()
  }

  checkPermission(): Promise<void> {
    return this.middleware.checkPermission()
  }

  requestReconnect(): Promise<PermissionState> {
    return this.middleware.requestReconnect()
  }

  listBackups(): Promise<BackupEntry[]> {
    return this.middleware.listBackups()
  }

  restoreBackup(entry: BackupEntry): Promise<void> {
    return this.middleware.restoreBackup(entry)
  }

  resolveCorrupt(path: string, action: CorruptAction): Promise<BackupEntry | null> {
    return this.middleware.resolveCorrupt(path, action)
  }

  checkExternalChanges(): Promise<void> {
    return this.middleware.checkExternalChanges()
  }

  reloadFromDisk(): Promise<void> {
    return this.middleware.reloadFromDisk()
  }

  keepLocal(): Promise<void> {
    return this.middleware.keepLocal()
  }

  resolveExternal(path: string, action: ExternalAction): Promise<void> {
    return this.middleware.resolveExternal(path, action)
  }
}

const NO_CAPABILITIES: StorageCapabilities = {
  atomicReplace: false,
  modifiedTime: false,
  contentVersion: false,
  conditionalWrite: false,
  watch: false,
  locking: false,
  caseSensitive: true,
}

const hostsSafety = (store: FileStore): store is SafetyHost =>
  'storage' in store && 'useStorage' in store && supportsSafetyMiddleware(store.capabilities ?? NO_CAPABILITIES)

/**
 * Puts the data safety net in front of a store, but only one whose port can tell that a file changed outside this
 * tab (`modifiedTime` or `conditionalWrite`). Anything else, such as the memory store, comes back as it is and has
 * no safety API, so demo and e2e modes can never reach a real folder. Wrapping twice is a no-op.
 */
export const withSafetyMiddleware = (store: FileStore, options?: SafetyOptions): FileStore => {
  if ('getSafetySnapshot' in store || !hostsSafety(store)) return store
  return new GuardedFileStore(store, options)
}
