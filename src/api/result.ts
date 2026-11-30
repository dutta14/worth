import type { ModuleName } from './types'

export type Result<T> = { ok: true; value: T } | { ok: false; error: DataError }

export type DataErrorCode =
  | 'Validation' // input rejected by a rule. Show field-level message.
  | 'NotFound' // entity or file does not exist where it must.
  | 'Conflict' // two edits collide on the same entity.
  | 'Stale' // you wrote against an old revision, or the file changed on disk.
  | 'Corrupt' // stored bytes cannot be parsed; they are preserved, not overwritten.
  | 'UnsupportedVersion' // the vault is a newer format than this client. Read-only.
  | 'PermissionLost' // the platform revoked access to the folder.
  | 'StorageFull' // quota or disk full.
  | 'Unavailable' // no vault connected, or a transient I/O failure.
  | 'Internal' // a bug. Includes the original message for logs.

export interface DataError {
  code: DataErrorCode
  message: string // for logs and developers; never contains a file path (rule 2)
  module?: ModuleName
  /** For a batch write that part-failed: the items (such as 'YYYY-MM' months) that could not be written. */
  failed?: readonly string[]
}

export const ok = <T>(value: T): Result<T> => ({ ok: true, value })

export const err = (
  code: DataErrorCode,
  message: string,
  module?: ModuleName,
  failed?: readonly string[],
): Result<never> => ({
  ok: false,
  error: failed === undefined ? { code, message, module } : { code, message, module, failed },
})

/** For screens that today fall back to an empty value on a read error. */
export const valueOr = <T>(r: Result<T>, fallback: T): T => (r.ok ? r.value : fallback)
