import { err, ok, type Result } from '../../api/result'
import type { ModuleName } from '../../api/types'
import type { Clock } from '../../domain/ports/clock'
import { storageErrorCode } from '../storage/errors'
import type { StoragePort } from '../storage/port'
import { writeManifest } from './manifest'
import type { Manifest } from './manifest'

/*
 * Format migrations (design 10.2, rule 5). A migration moves a vault from format major `from` to `from + 1`. Before a
 * migration changes anything, every file it says it touches is backed up; if one backup fails, nothing is changed.
 * After each step the manifest records the new major, so a vault stopped half way is at a format that can be resumed.
 *
 * This version ships with no migrations: format 1.0 is what the app has always written (a folder with no manifest is
 * format 0 and has the same file layouts), so there is nothing to move.
 */

export interface Migration {
  /** The format major this migration starts from; it ends at `from + 1`. */
  from: number
  /** Every file the migration changes or deletes, listed before it runs so each can be backed up. */
  touches(storage: StoragePort): Promise<readonly string[]>
  apply(storage: StoragePort): Promise<void>
  /** Module schema versions the manifest records once the step has run. */
  modules?: Partial<Record<ModuleName, number>>
}

/** Saves a copy of a file before it is changed. Rejects when the copy could not be kept. */
export type BackupFile = (path: string, bytes: Uint8Array) => Promise<void>

/** The migrations this version knows, in order. */
export const MIGRATIONS: readonly Migration[] = []

export interface MigrationReport {
  /** The format major the vault is at now. */
  major: number
  /** The files that were backed up, in the order they were saved. */
  backedUp: readonly string[]
}

export interface MigrateOptions {
  storage: StoragePort
  clock: Clock
  /** The manifest of the vault as it is now (format 0 gets `formatVersion.major` 0). */
  manifest: Manifest
  /** The major to reach. */
  target: number
  backup: BackupFile
  migrations?: readonly Migration[]
}

export const runMigrations = async ({
  storage,
  clock,
  manifest,
  target,
  backup,
  migrations = MIGRATIONS,
}: MigrateOptions): Promise<Result<MigrationReport>> => {
  let current = manifest
  const backedUp: string[] = []
  while (current.formatVersion.major < target) {
    const from = current.formatVersion.major
    const step = migrations.find(migration => migration.from === from)
    if (!step) return err('UnsupportedVersion', 'there is no migration for this format')

    try {
      for (const path of await step.touches(storage)) {
        const bytes = await storage.read(path)
        if (bytes === null) continue
        try {
          await backup(path, bytes)
        } catch {
          return err('Unavailable', 'a backup copy could not be saved, so the data was not changed')
        }
        backedUp.push(path)
      }
      await step.apply(storage)
      current = {
        ...current,
        formatVersion: { major: from + 1, minor: 0 },
        modules: { ...current.modules, ...step.modules },
        createdAt: current.createdAt ?? clock.now().toISOString(),
      }
      await writeManifest(storage, current)
    } catch (cause) {
      return err(storageErrorCode(cause), 'the data could not be migrated')
    }
  }
  return ok({ major: current.formatVersion.major, backedUp })
}
