import type { Result } from '../result'

/*
 * These types mirror the exports of the safety-net module under src/utils until M8 moves that module behind the
 * storage port; src/utils must not import from src/api, so the two copies are kept in step by
 * src/api/modules/health.types.test.ts.
 */

export type WriteFailureKind = 'permission' | 'disk-full' | 'other'

export interface FailedWrite {
  path: string
  kind: WriteFailureKind
}

/** A JSON file that could not be parsed. Writes to it are held until the user chooses how to continue. */
export interface CorruptFile {
  path: string
  /** Where the unreadable bytes were saved; `null` when no copy could be made. */
  copyPath: string | null
  /** True when a backup that parses exists, so "Restore latest backup" is offered. */
  hasBackup: boolean
}

/** A file whose bytes on disk no longer match what this tab last read or wrote. */
export interface StaleFile {
  path: string
  /** True when the file is gone from the disk. */
  deleted: boolean
}

export type CorruptAction = 'restore-latest' | 'start-fresh'

/** How the user ends the hold on externally changed files. */
export type ExternalAction = 'reload' | 'keep'

export interface SafetySnapshot {
  failed: FailedWrite[]
  corrupt: CorruptFile[]
  stale: StaleFile[]
  permissionLost: boolean
  /** False after a backup copy could not be saved; cleared by the next successful copy. */
  backupsHealthy: boolean
}

export type SafetyIssue =
  | { type: 'permission' }
  | { type: 'write-failed'; paths: string[]; diskFull: boolean }
  | ({ type: 'corrupt' } & CorruptFile)
  | { type: 'external-change'; paths: string[]; deleted: boolean }

export interface BackupEntry {
  /** The file the copy belongs to. */
  path: string
  backupPath: string
  stamp: string
  unsaved: boolean
  size: number
}

export interface HealthApi {
  /** Synchronous, with a stable reference while nothing changes. */
  snapshot(): SafetySnapshot
  subscribe(cb: () => void): () => void
  retryFailed(): Promise<Result<void>>
  /** Must run inside a user gesture. */
  reconnect(): Promise<Result<void>>
  /** Focus or visibility check, throttled to once every 5 seconds. */
  checkExternal(): Promise<Result<void>>
  resolveCorrupt(path: string, action: CorruptAction): Promise<Result<void>>
  resolveExternal(path: string, action: ExternalAction): Promise<Result<void>>
  /** Writes everything pending before it returns. */
  flush(): Promise<void>
  hasUnsavedWork(): boolean
}
