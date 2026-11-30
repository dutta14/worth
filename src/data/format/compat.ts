import type { Capabilities, CompatStatus } from '../../api/modules/compat'
import { MODULE_NAMES, type ModuleName } from '../../api/types'
import type { Clock } from '../../domain/ports/clock'
import { StorageError } from '../storage/errors'
import type { StoragePort } from '../storage/port'
import { buildManifest, readManifest, SUPPORTED_FORMAT, SUPPORTED_MODULES, writeManifest } from './manifest'
import type { ManifestState } from './manifest'
import { PATHS } from './paths'

/*
 * The compatibility rules (design 10.2, parent spec 5.3) applied to a vault's manifest:
 *  - a major greater than this client supports makes every module read-only;
 *  - a module version greater than this client supports makes only that module read-only;
 *  - a greater minor is accepted (additive changes only), and a module the manifest does not list is supported.
 * Read-only means a write or delete answers UnsupportedVersion without touching storage; reads are never blocked.
 */

const allCapabilities = (capability: Capabilities[ModuleName]): Capabilities =>
  Object.fromEntries(MODULE_NAMES.map(name => [name, capability])) as Capabilities

export const evaluateCompat = (state: ManifestState): CompatStatus => {
  if (state.kind !== 'present') return { readOnly: 'none', capabilities: allCapabilities('read-write') }
  const { formatVersion, modules } = state.manifest
  if (formatVersion.major > SUPPORTED_FORMAT.major) return { readOnly: 'vault', capabilities: allCapabilities('read') }
  const capabilities = allCapabilities('read-write')
  let any = false
  for (const name of MODULE_NAMES) {
    const version = modules[name]
    if (version !== undefined && version > SUPPORTED_MODULES[name]) {
      capabilities[name] = 'read'
      any = true
    }
  }
  return { readOnly: any ? 'modules' : 'none', capabilities }
}

export interface VaultGateOptions {
  /** The unguarded storage: the manifest is read and written through it. */
  storage: StoragePort
  clock: Clock
  /**
   * Whether the first write creates worth.json. False for demo and test sessions that hold their vault in memory,
   * so a manifest is never written for them (and never reaches a real folder).
   */
  createManifest: boolean
}

export interface VaultGate {
  /** Reads the manifest once (concurrent callers share the read). A failed read is not remembered. */
  status(): Promise<CompatStatus>
  /** The capabilities, once known; undefined until the first `status()` has settled. */
  peek(): CompatStatus | undefined
  /** Called after a data write succeeded: creates worth.json if the vault has none. Never throws. */
  wrote(path: string): Promise<void>
}

/** A write to one of these says nothing about the user's data, so it does not make a vault "written". */
const isDerivedPath = (path: string): boolean =>
  path === PATHS.budgetSummaryCache || path === PATHS.manifest || path.startsWith(`${PATHS.backupsDir}/`)

export const createVaultGate = ({ storage, clock, createManifest }: VaultGateOptions): VaultGate => {
  let state: ManifestState | undefined
  let current: CompatStatus | undefined
  let pending: Promise<CompatStatus> | undefined
  let creating: Promise<void> | undefined

  const settle = (next: ManifestState): CompatStatus => {
    state = next
    current = evaluateCompat(next)
    return current
  }

  const status = (): Promise<CompatStatus> => {
    if (current) return Promise.resolve(current)
    pending ??= readManifest(storage).then(settle, (cause: unknown) => {
      pending = undefined
      throw cause
    })
    return pending
  }

  const create = async (): Promise<void> => {
    try {
      await writeManifest(storage, buildManifest(clock.now()))
      state = { kind: 'present', manifest: buildManifest(clock.now()) }
    } catch {
      // The data write already succeeded; the next write tries again.
    } finally {
      creating = undefined
    }
  }

  return {
    status,
    peek: () => current,
    wrote: path => {
      if (!createManifest || isDerivedPath(path) || state?.kind !== 'absent') return Promise.resolve()
      creating ??= create()
      return creating
    },
  }
}

const unsupported = (): StorageError =>
  new StorageError('UnsupportedVersion', 'this data was saved by a newer version of the app')

/**
 * The storage one module sees. Writes and deletes are refused while the vault marks the module read-only; the check
 * is synchronous once the manifest is known, so a write is handed to the store in the same turn it is requested (the
 * page-hide flush depends on that). A successful write may create the manifest. Reads pass straight through.
 */
export const guardStorage = (inner: StoragePort, module: ModuleName, gate: VaultGate): StoragePort => {
  const writable = (status: CompatStatus): boolean => status.capabilities[module] === 'read-write'

  const run = <T>(start: () => Promise<T>): Promise<T> => {
    const known = gate.peek()
    if (known) return writable(known) ? start() : Promise.reject(unsupported())
    return gate.status().then(status => (writable(status) ? start() : Promise.reject(unsupported())))
  }

  return {
    capabilities: inner.capabilities,
    read: path => inner.read(path),
    list: dir => inner.list(dir),
    stat: path => inner.stat(path),
    watch: inner.watch ? (path, cb) => inner.watch!(path, cb) : undefined,
    write: (path, bytes, opts) =>
      run(async () => {
        await inner.write(path, bytes, opts)
        await gate.wrote(path)
      }),
    delete: path => run(() => inner.delete(path)),
  }
}
