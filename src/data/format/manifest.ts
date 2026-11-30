import { MODULE_NAMES, type ModuleName } from '../../api/types'
import { StorageError } from '../storage/errors'
import type { StoragePort } from '../storage/port'
import { PATHS } from './paths'

/*
 * worth.json, the vault manifest (design 10.3). A folder without one is format 0, exactly what the app wrote before
 * M7. The manifest says which format the folder is in and which schema version each module's files are at, so a client
 * that is older than the folder can tell it is (and stay read-only), instead of guessing from the bytes.
 */

/** The format this client reads and writes. Migrations (migrate.ts) bring a folder up to it. */
export const SUPPORTED_FORMAT = { major: 1, minor: 0 } as const

/** The schema version of each module's files that this client reads and writes. */
export const SUPPORTED_MODULES: Readonly<Record<ModuleName, number>> = {
  accounts: 1,
  balances: 1,
  budget: 1,
  goals: 1,
  taxes: 1,
  tools: 1,
  profile: 1,
  transactions: 1,
}

export const CREATED_BY = 'worth-web 1.x'

export interface Manifest {
  formatVersion: { major: number; minor: number }
  /** A module the manifest does not list is at a version this client supports. */
  modules: Partial<Record<ModuleName, number>>
  createdBy?: string
  createdAt?: string
}

/**
 * - `absent`: no worth.json, format 0.
 * - `present`: a manifest this client can read.
 * - `unreadable`: worth.json exists but is not a manifest (damaged, or not JSON). It is left as it is and never
 *   overwritten; it does not restrict the client, because a client that cannot read the folder's version has no
 *   evidence the folder is newer.
 */
export type ManifestState = { kind: 'absent' } | { kind: 'present'; manifest: Manifest } | { kind: 'unreadable' }

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const isVersionNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= 0

/** Null when `raw` is not a manifest. */
export const parseManifest = (raw: unknown): Manifest | null => {
  if (!isRecord(raw) || !isRecord(raw.formatVersion)) return null
  const { major, minor } = raw.formatVersion
  if (!isVersionNumber(major) || !isVersionNumber(minor)) return null
  const modules: Partial<Record<ModuleName, number>> = {}
  if (isRecord(raw.modules)) {
    for (const name of MODULE_NAMES) {
      const version = raw.modules[name]
      if (isVersionNumber(version)) modules[name] = version
    }
  }
  return {
    formatVersion: { major, minor },
    modules,
    createdBy: typeof raw.createdBy === 'string' ? raw.createdBy : undefined,
    createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : undefined,
  }
}

/** The manifest a vault gets on its first write after M7. */
export const buildManifest = (now: Date): Manifest => ({
  formatVersion: { ...SUPPORTED_FORMAT },
  modules: { ...SUPPORTED_MODULES },
  createdBy: CREATED_BY,
  createdAt: now.toISOString(),
})

/**
 * Reads the manifest. A storage failure other than damaged bytes is thrown as it is: nothing is known about the
 * folder's version then, and the caller must not guess.
 */
export const readManifest = async (storage: StoragePort): Promise<ManifestState> => {
  let bytes: Uint8Array | null
  try {
    bytes = await storage.read(PATHS.manifest)
  } catch (cause) {
    if (cause instanceof StorageError && cause.code === 'Corrupt') return { kind: 'unreadable' }
    throw cause
  }
  if (bytes === null) return { kind: 'absent' }
  let parsed: unknown
  try {
    parsed = JSON.parse(new TextDecoder().decode(bytes))
  } catch {
    return { kind: 'unreadable' }
  }
  const manifest = parseManifest(parsed)
  return manifest === null ? { kind: 'unreadable' } : { kind: 'present', manifest }
}

/** Writes worth.json through the storage it is given (so through the same safety path as any other file). */
export const writeManifest = (storage: StoragePort, manifest: Manifest): Promise<void> =>
  storage.write(PATHS.manifest, new TextEncoder().encode(JSON.stringify(manifest, null, 2)))
