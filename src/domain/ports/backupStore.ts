import type { BackupsApi } from '../../api/modules/backups'

/** Backups are a thin pass-through in the Domain, so their store has the same shape as the API. */
export type BackupStore = BackupsApi
