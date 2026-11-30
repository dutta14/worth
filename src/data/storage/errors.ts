import type { DataErrorCode } from '../../api/result'

/** A storage failure a repository can turn into a typed Result. */
export class StorageError extends Error {
  readonly code: DataErrorCode

  constructor(code: DataErrorCode, message: string) {
    super(message)
    this.name = 'StorageError'
    this.code = code
  }
}

const HELD_WRITE_CODES: Readonly<Record<string, DataErrorCode>> = {
  'corrupt-blocked': 'Corrupt',
  'stale-blocked': 'Stale',
  'unseen-file': 'Stale',
}

/** Maps whatever a storage call threw (including the FileStore's held-write errors) to a DataErrorCode. */
export const storageErrorCode = (cause: unknown): DataErrorCode => {
  if (cause instanceof StorageError) return cause.code
  const code = typeof cause === 'object' && cause !== null ? (cause as { code?: unknown }).code : undefined
  if (typeof code === 'string' && code in HELD_WRITE_CODES) return HELD_WRITE_CODES[code]
  if (typeof cause === 'object' && cause !== null && (cause as { name?: unknown }).name === 'QuotaExceededError') {
    return 'StorageFull'
  }
  if (typeof cause === 'object' && cause !== null && (cause as { name?: unknown }).name === 'NotAllowedError') {
    return 'PermissionLost'
  }
  return 'Unavailable'
}

const HELD_WRITE_MESSAGES: Readonly<Record<string, string>> = {
  'corrupt-blocked': 'A file that cannot be read was left as it is, so the write was held.',
  'stale-blocked': 'A file changed on disk, so the write was held.',
  'unseen-file': 'A file was never loaded by this tab, so it was left as it is.',
}

/** The message a storage error carries across the API: the held-write texts name a file, so they are replaced. */
export const storageErrorMessage = (cause: unknown): string => {
  const code = typeof cause === 'object' && cause !== null ? (cause as { code?: unknown }).code : undefined
  if (typeof code === 'string' && code in HELD_WRITE_MESSAGES) return HELD_WRITE_MESSAGES[code]
  return cause instanceof Error ? cause.message : String(cause)
}
