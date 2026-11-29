import type { Result } from '../result'
import type { BackupEntry } from './health'

export interface BackupsApi {
  list(): Promise<Result<readonly BackupEntry[]>>
  /** Backs up the current version first. */
  restore(entry: BackupEntry): Promise<Result<void>>
}
