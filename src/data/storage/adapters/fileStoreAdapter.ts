import { parseCSV, serializeCSV } from '../../../utils/csvUtils'
import type { FileStore } from '../../../utils/fileStoreTypes'
import type { StorageCapabilities, StoragePort } from '../port'

const MISSING = Symbol('missing')

const encoder = new TextEncoder()
const decoder = new TextDecoder()

const toBytes = (buffer: ArrayBuffer): Uint8Array => new Uint8Array(buffer)
const toBuffer = (bytes: Uint8Array): ArrayBuffer =>
  bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer

/*
 * Adapts today's FileStore to StoragePort by delegating to its existing methods, so nothing behaves differently.
 * JSON and CSV files go through readJSON/writeJSON and readCSV/writeCSV because that is where the stores apply
 * their safety handling; everything else is binary. Capabilities are the conservative truth about FileStore.
 */
export class FileStoreAdapter implements StoragePort {
  readonly capabilities: StorageCapabilities = {
    atomicReplace: false,
    modifiedTime: false,
    contentVersion: false,
    conditionalWrite: false,
    watch: true,
    locking: false,
    caseSensitive: true,
  }

  constructor(private readonly fileStore: FileStore) {}

  async read(path: string): Promise<Uint8Array | null> {
    const binary = await this.fileStore.readBinary(path)
    if (binary) return toBytes(binary)
    if (!(await this.fileStore.exists(path))) return null
    if (path.endsWith('.json')) {
      const value = await this.fileStore.readJSON<unknown>(path, MISSING)
      return value === MISSING ? null : encoder.encode(JSON.stringify(value, null, 2))
    }
    if (path.endsWith('.csv')) return encoder.encode(serializeCSV(await this.fileStore.readCSV(path)))
    return null
  }

  async write(path: string, bytes: Uint8Array): Promise<void> {
    if (path.endsWith('.json')) return this.fileStore.writeJSON(path, JSON.parse(decoder.decode(bytes)))
    if (path.endsWith('.csv')) return this.fileStore.writeCSV(path, parseCSV(decoder.decode(bytes)))
    return this.fileStore.writeBinary(path, toBuffer(bytes))
  }

  delete(path: string): Promise<void> {
    return this.fileStore.delete(path)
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
