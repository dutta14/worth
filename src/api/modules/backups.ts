import type { Result } from '../result'
import type { FileRef } from './health'

export interface BackupEntry {
  /** The file the copy belongs to. */
  file: FileRef
  /** Opaque name of this copy; the only thing `restore` needs besides the entry itself. */
  key: string
  /** UTC `yyyymmddThhmmssmmmZ`; see stampToDate. */
  stamp: string
  /** The copy holds an edit that never reached the disk. */
  unsaved: boolean
  size: number
}

export interface BackupsApi {
  /** Newest first. */
  list(): Promise<Result<readonly BackupEntry[]>>
  /** Backs up the current version first. An entry this API did not list is err('NotFound'). */
  restore(entry: BackupEntry): Promise<Result<void>>
}

/** Inverse of the stamp the backups are named by. */
export const stampToDate = (stamp: string): Date =>
  new Date(
    Date.UTC(
      Number(stamp.slice(0, 4)),
      Number(stamp.slice(4, 6)) - 1,
      Number(stamp.slice(6, 8)),
      Number(stamp.slice(9, 11)),
      Number(stamp.slice(11, 13)),
      Number(stamp.slice(13, 15)),
      Number(stamp.slice(15, 18)),
    ),
  )

export const formatBackupSize = (bytes: number): string => {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}
