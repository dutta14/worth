import fs from 'node:fs'
import path from 'node:path'
import { MemoryFileStore } from '../../data/storage/adapters/memory'
import { BrowserFolderAdapter } from '../../data/storage/adapters/browserFolder'
import { GuardedFileStore } from '../../data/middleware/safety/guardedFileStore'
import { FakeDirectoryHandle, asDirectoryHandle } from '../fakeDirectoryHandle'

type Entry = string | ArrayBuffer

const ROOT = path.resolve(__dirname, '../../../fixtures/vaults')
const TEXT_EXTENSIONS = new Set(['.json', '.csv', '.txt'])

const walk = (dir: string, prefix = ''): string[] =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name
    return entry.isDirectory() ? walk(path.join(dir, entry.name), rel) : [rel]
  })

/** The files of a fixture vault exactly as they are on disk (text as strings, everything else as bytes). */
export const readVaultFiles = (vault: string): Map<string, Entry> => {
  const root = path.join(ROOT, vault)
  const files = new Map<string, Entry>()
  for (const rel of walk(root)) {
    const buf = fs.readFileSync(path.join(root, rel))
    files.set(
      rel,
      TEXT_EXTENSIONS.has(path.extname(rel))
        ? buf.toString('utf8')
        : (buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer),
    )
  }
  return files
}

const filesOf = (store: MemoryFileStore) => (store as unknown as { files: Map<string, Entry> }).files

/** A MemoryFileStore holding a fixture vault byte for byte; the public API cannot store raw (even corrupt) text. */
export const openVault = (vault: string): MemoryFileStore => {
  const store = new MemoryFileStore()
  for (const [rel, entry] of readVaultFiles(vault)) filesOf(store).set(rel, entry)
  return store
}

export const snapshotFiles = (store: MemoryFileStore): Map<string, Entry> => new Map(filesOf(store))

/** The browser-folder adapter over a fake directory holding a fixture vault byte for byte, with the safety net on as the app has it. */
export const openBrowserVault = (vault: string): GuardedFileStore => {
  const root = new FakeDirectoryHandle()
  for (const [rel, entry] of readVaultFiles(vault)) root.put(rel, entry)
  const store = new GuardedFileStore(new BrowserFolderAdapter(asDirectoryHandle(root)))
  store.configureSafety({ enabled: true })
  return store
}

const sameBytes = (a: Entry | undefined, b: Entry | undefined): boolean => {
  if (a === undefined || b === undefined) return a === b
  if (typeof a === 'string' || typeof b === 'string') return a === b
  return Buffer.from(a).equals(Buffer.from(b))
}

/** Derived or app-managed files that are not part of the user's data and are not compared byte for byte. */
export const isDerived = (rel: string): boolean => rel.startsWith('_backups/') || rel === 'budget/summary-cache.json'

/** Paths whose bytes differ between two snapshots (added, removed or changed), derived files excluded. */
export const diffFiles = (before: Map<string, Entry>, after: Map<string, Entry>): string[] => {
  const paths = new Set([...before.keys(), ...after.keys()])
  return [...paths].filter(p => !isDerived(p) && !sameBytes(before.get(p), after.get(p))).sort()
}
