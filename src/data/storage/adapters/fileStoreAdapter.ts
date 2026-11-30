import { parseCSV, serializeCSV } from '../../codecs/csv'
import type { FileStore } from '../../../utils/fileStoreTypes'
import { StorageError, storageErrorCode, storageErrorMessage } from '../errors'
import type { StorageCapabilities, StoragePort } from '../port'

const MISSING = Symbol('missing')

const encoder = new TextEncoder()
const decoder = new TextDecoder()

const toBytes = (buffer: ArrayBuffer): Uint8Array => new Uint8Array(buffer)
const toBuffer = (bytes: Uint8Array): ArrayBuffer =>
  bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer

/** Uploaded documents keep their bytes whatever their extension: a .csv or .json upload is not parsed. */
const DOCUMENT_PATH = /^taxes\/\d{4}\/files\//

/** For a FileStore that declares nothing (a test double): the conservative truth, change notifications only. */
const UNDECLARED_CAPABILITIES: StorageCapabilities = {
  atomicReplace: false,
  modifiedTime: false,
  contentVersion: false,
  conditionalWrite: false,
  watch: true,
  locking: false,
  caseSensitive: true,
}

/*
 * Adapts today's FileStore to StoragePort by delegating to its existing methods, so nothing behaves differently.
 * JSON and CSV files go through readJSON/writeJSON and readCSV/writeCSV because that is where the stores apply
 * their safety handling; everything else is binary. Capabilities are the ones the FileStore declares.
 */
export class FileStoreAdapter implements StoragePort {
  /** Read through from the store, so a capability the store changes later (`holdsFailedWrites`) is seen. */
  readonly capabilities: StorageCapabilities

  constructor(private readonly fileStore: FileStore) {
    this.capabilities = fileStore.capabilities ?? { ...UNDECLARED_CAPABILITIES }
  }

  /**
   * A JSON file that exists but cannot be parsed throws StorageError('Corrupt'); a missing file reads as null.
   * The file kind is chosen by extension first, because readBinary would replace the store's parsed cache entry.
   */
  async read(path: string): Promise<Uint8Array | null> {
    try {
      if (DOCUMENT_PATH.test(path)) {
        const binary = await this.fileStore.readBinary(path)
        return binary ? toBytes(binary) : null
      }
      if (path.endsWith('.json')) {
        const value = await this.fileStore.readJSON<unknown>(path, MISSING)
        if (value !== MISSING) return encoder.encode(JSON.stringify(value, null, 2))
        if (await this.fileStore.exists(path)) throw new StorageError('Corrupt', 'A file is not valid JSON.')
        return null
      }
      if (path.endsWith('.csv')) {
        if (!(await this.fileStore.exists(path))) return null
        return encoder.encode(serializeCSV(await this.fileStore.readCSV(path)))
      }
      const binary = await this.fileStore.readBinary(path)
      return binary ? toBytes(binary) : null
    } catch (cause) {
      if (cause instanceof StorageError) throw cause
      throw new StorageError(storageErrorCode(cause), storageErrorMessage(cause))
    }
  }

  async write(path: string, bytes: Uint8Array): Promise<void> {
    try {
      if (DOCUMENT_PATH.test(path)) return await this.fileStore.writeBinary(path, toBuffer(bytes))
      if (path.endsWith('.json')) return await this.fileStore.writeJSON(path, JSON.parse(decoder.decode(bytes)))
      if (path.endsWith('.csv')) return await this.fileStore.writeCSV(path, parseCSV(decoder.decode(bytes)))
      return await this.fileStore.writeBinary(path, toBuffer(bytes))
    } catch (cause) {
      throw new StorageError(storageErrorCode(cause), storageErrorMessage(cause))
    }
  }

  async delete(path: string): Promise<void> {
    try {
      await this.fileStore.delete(path)
    } catch (cause) {
      throw new StorageError(storageErrorCode(cause), storageErrorMessage(cause))
    }
  }

  list(dir: string): Promise<string[]> {
    return this.fileStore.listFiles(dir)
  }

  async stat(path: string): Promise<{ size: number } | null> {
    const bytes = await this.read(path)
    return bytes ? { size: bytes.byteLength } : null
  }

  watch(path: string, cb: () => void): () => void {
    return this.fileStore.subscribe(path, cb)
  }
}
