import type { ChangeCause, ChangeEvent } from '../../../api/events'
import type { BackupEntry, BackupsApi } from '../../../api/modules/backups'
import { EMPTY_SAFETY_SNAPSHOT } from '../../../api/modules/health'
import type { FileRef, HealthApi, SafetySnapshot } from '../../../api/modules/health'
import { err, ok } from '../../../api/result'
import type { Result } from '../../../api/result'
import type { SafetyNetStore } from '../../../utils/fileStoreTypes'
import { fileOwner } from '../../format/paths'
import { storageErrorCode } from '../../storage/errors'
import type { BackupEntry as StoredBackup, SafetySnapshot as StoredSnapshot } from './safetyNet'

/*
 * api.health and api.backups over the safety middleware. The middleware names files by path; here every path becomes
 * a FileRef whose key is a counter, so nothing the API returns or accepts is a path and a ref that was never handed
 * out (or a path passed off as a key) resolves to NotFound. Failures are reported by code with a fixed message: the
 * text of the underlying error names files.
 */

/** Gives each path (and each backup copy) one stable opaque key for the life of the API. */
class KeyRegistry {
  private readonly keys = new Map<string, string>()
  private readonly values = new Map<string, string>()

  constructor(private readonly prefix: string) {}

  keyOf(value: string): string {
    let key = this.keys.get(value)
    if (key === undefined) {
      key = `${this.prefix}-${this.keys.size + 1}`
      this.keys.set(value, key)
      this.values.set(key, value)
    }
    return key
  }

  valueOf(key: string): string | undefined {
    return this.values.get(key)
  }
}

const failure = (what: string, cause: unknown): Result<never> => {
  const code = storageErrorCode(cause)
  return err(code, `${what} (${code}).`)
}

const notFound = (what: string): Result<never> => err('NotFound', `${what} is not known (any more).`)

export interface SafetyApis {
  health: HealthApi
  backups: BackupsApi
}

/** What a vault without the safety net reports: nothing is wrong, nothing is backed up. */
export const createInertSafetyApis = (): SafetyApis => ({
  health: {
    snapshot: () => EMPTY_SAFETY_SNAPSHOT,
    subscribe: () => () => undefined,
    retryFailed: async () => ok(undefined),
    reconnect: async () => ok(undefined),
    checkExternal: async () => ok(undefined),
    resolveCorrupt: async () => notFound('The file'),
    resolveExternal: async () => notFound('The file'),
    flush: async () => undefined,
    hasUnsavedWork: () => false,
  },
  backups: {
    list: async () => ok([]),
    restore: async () => notFound('The backup'),
  },
})

const isEmpty = (snapshot: StoredSnapshot): boolean =>
  snapshot.failed.length === 0 &&
  snapshot.corrupt.length === 0 &&
  snapshot.stale.length === 0 &&
  !snapshot.permissionLost &&
  snapshot.backupsHealthy

export const createSafetyApis = (deps: { store: SafetyNetStore; emit: (event: ChangeEvent) => void }): SafetyApis => {
  const { store, emit } = deps
  const files = new KeyRegistry('file')
  const copies = new KeyRegistry('copy')
  // The backups the last list returned, so restore can find the stored entry behind an API entry.
  const listed = new Map<string, StoredBackup>()
  let announced = 0

  const refOf = (path: string): FileRef => ({ label: path, key: files.keyOf(path) })

  const announce = (path: string, cause: ChangeCause): void => {
    const owner = fileOwner(path)
    if (owner) emit({ module: owner.module, scope: owner.scope, cause, revision: `${cause}-${++announced}` })
  }

  let lastSource: StoredSnapshot | null = null
  let lastMapped: SafetySnapshot = EMPTY_SAFETY_SNAPSHOT
  const snapshot = (): SafetySnapshot => {
    const source = store.getSafetySnapshot()
    if (source === lastSource) return lastMapped
    lastSource = source
    lastMapped = isEmpty(source)
      ? EMPTY_SAFETY_SNAPSHOT
      : {
          failed: source.failed.map(entry => ({ file: refOf(entry.path), kind: entry.kind })),
          corrupt: source.corrupt.map(entry => ({
            file: refOf(entry.path),
            copyLabel: entry.copyPath,
            hasBackup: entry.hasBackup,
          })),
          stale: source.stale.map(entry => ({ file: refOf(entry.path), deleted: entry.deleted })),
          permissionLost: source.permissionLost,
          backupsHealthy: source.backupsHealthy,
        }
    return lastMapped
  }

  const health: HealthApi = {
    snapshot,
    subscribe: cb => store.subscribeSafety(cb),
    retryFailed: async () => {
      try {
        await store.retryFailed()
        return ok(undefined)
      } catch (cause) {
        return failure('The failed saves could not be retried', cause)
      }
    },
    reconnect: async () => {
      try {
        const state = await store.requestReconnect()
        return state === 'granted' ? ok(undefined) : err('PermissionLost', 'Access to the folder was not granted.')
      } catch (cause) {
        return failure('Access to the folder could not be requested', cause)
      }
    },
    checkExternal: async () => {
      const [permission, external] = await Promise.allSettled([store.checkPermission(), store.checkExternalChanges()])
      const failed = permission.status === 'rejected' ? permission : external.status === 'rejected' ? external : null
      return failed ? failure('The folder could not be checked', failed.reason) : ok(undefined)
    },
    resolveCorrupt: async (file, action) => {
      const path = files.valueOf(file.key)
      if (path === undefined || !store.getSafetySnapshot().corrupt.some(entry => entry.path === path)) {
        return notFound('The unreadable file')
      }
      try {
        const restored = await store.resolveCorrupt(path, action)
        if (restored) announce(path, 'restore')
        return ok({ restoredStamp: restored?.stamp ?? null })
      } catch (cause) {
        return failure('The unreadable file could not be resolved', cause)
      }
    },
    resolveExternal: async (file, action) => {
      const path = files.valueOf(file.key)
      if (path === undefined || !store.getSafetySnapshot().stale.some(entry => entry.path === path)) {
        return notFound('The changed file')
      }
      try {
        await store.resolveExternal(path, action)
        return ok(undefined)
      } catch (cause) {
        return failure('The changed file could not be resolved', cause)
      } finally {
        // Even a failed reload may have changed what the store holds, so pages re-read either way.
        if (action === 'reload') announce(path, 'external')
      }
    },
    flush: () => store.flush(),
    hasUnsavedWork: () => store.hasUnsavedWork(),
  }

  const backups: BackupsApi = {
    list: async () => {
      try {
        const stored = await store.listBackups()
        listed.clear()
        const entries = stored.map((entry): BackupEntry => {
          const key = copies.keyOf(entry.backupPath)
          listed.set(key, entry)
          return { file: refOf(entry.path), key, stamp: entry.stamp, unsaved: entry.unsaved, size: entry.size }
        })
        return ok(entries)
      } catch (cause) {
        return failure('The backups could not be listed', cause)
      }
    },
    restore: async entry => {
      const stored = listed.get(entry.key)
      if (!stored) return notFound('The backup')
      try {
        await store.restoreBackup(stored)
        announce(stored.path, 'restore')
        return ok(undefined)
      } catch (cause) {
        return failure('The backup could not be restored', cause)
      }
    },
  }

  return { health, backups }
}
