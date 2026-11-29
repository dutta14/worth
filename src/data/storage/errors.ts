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
