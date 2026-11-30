import type { Result } from '../result'

/*
 * The state of the vault folder as the UI needs to show it. A file is named by a FileRef, never by its path:
 * the label is what to display, the key is opaque and only the API that handed it out can resolve it.
 */

/** A vault file the UI can show and hand back. Do not build one; take it from a snapshot or a backup entry. */
export interface FileRef {
  /** The file's name as the user knows it, for display only. Do not parse it. */
  label: string
  /** Opaque. The only thing the API accepts back. */
  key: string
}

export type WriteFailureKind = 'permission' | 'disk-full' | 'other'

export interface FailedWrite {
  file: FileRef
  kind: WriteFailureKind
}

/** A JSON file that could not be parsed. Writes to it are held until the user chooses how to continue. */
export interface CorruptFile {
  file: FileRef
  /** Where the unreadable bytes were saved, for display; `null` when no copy could be made. */
  copyLabel: string | null
  /** True when a backup that parses exists, so "Restore latest backup" is offered. */
  hasBackup: boolean
}

/** A file whose bytes on disk no longer match what this tab last read or wrote. */
export interface StaleFile {
  file: FileRef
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

/** Shared by every vault that has nothing to report, so consumers get a stable reference. */
export const EMPTY_SAFETY_SNAPSHOT: SafetySnapshot = {
  failed: [],
  corrupt: [],
  stale: [],
  permissionLost: false,
  backupsHealthy: true,
}

export type SafetyIssue =
  | { type: 'permission' }
  | { type: 'write-failed'; files: FileRef[]; diskFull: boolean }
  | ({ type: 'corrupt' } & CorruptFile)
  | { type: 'external-change'; files: FileRef[]; deleted: boolean }

/**
 * Turns a snapshot into the issues the banner can show, highest priority first (permission, write failure, one
 * issue per corrupt file, then a single issue for every externally changed file). When permission is lost, failures
 * caused by it are folded into the permission issue so the user sees one clear next step.
 */
export const deriveIssues = (snapshot: SafetySnapshot): SafetyIssue[] => {
  const issues: SafetyIssue[] = []
  if (snapshot.permissionLost) issues.push({ type: 'permission' })
  const failed = snapshot.permissionLost
    ? snapshot.failed.filter(entry => entry.kind !== 'permission')
    : snapshot.failed
  if (failed.length > 0) {
    issues.push({
      type: 'write-failed',
      files: failed.map(entry => entry.file),
      diskFull: failed.some(entry => entry.kind === 'disk-full'),
    })
  }
  for (const file of snapshot.corrupt) issues.push({ type: 'corrupt', ...file })
  if (snapshot.stale.length > 0) {
    issues.push({
      type: 'external-change',
      files: snapshot.stale.map(entry => entry.file),
      deleted: snapshot.stale.length === 1 && snapshot.stale[0].deleted,
    })
  }
  return issues
}

export const moreIssuesText = (count: number): string =>
  count === 1 ? '1 more issue needs attention.' : `${count} more issues need attention.`

/** How a corrupt file was resolved: the stamp of the backup that replaced it, `null` when the held edit did. */
export interface CorruptResolution {
  restoredStamp: string | null
}

/** Every method answers with a Result whose message never names a file. */
export interface HealthApi {
  /** Synchronous, with a stable reference while nothing changes. */
  snapshot(): SafetySnapshot
  subscribe(cb: () => void): () => void
  retryFailed(): Promise<Result<void>>
  /** Must run inside a user gesture. A refused permission is err('PermissionLost'). */
  reconnect(): Promise<Result<void>>
  /** Focus or visibility check (folder permission, then files changed on disk), throttled by the caller to once every 5 seconds. */
  checkExternal(): Promise<Result<void>>
  /** A file the snapshot never named, or no longer names, is err('NotFound'). */
  resolveCorrupt(file: FileRef, action: CorruptAction): Promise<Result<CorruptResolution>>
  /** A restored or reloaded file reaches api.subscribe as a change of its module (cause 'restore' or 'external'). */
  resolveExternal(file: FileRef, action: ExternalAction): Promise<Result<void>>
  /** Writes everything pending before it returns. */
  flush(): Promise<void>
  hasUnsavedWork(): boolean
}
