import type { Result } from '../result'
import type { Month, SaveOptions, Snapshot } from '../types'

/** The in-memory entry used by the UI today; the id is regenerated on every load and is not stored. */
export interface BalanceEntry {
  id: number
  accountId: number
  month: string // YYYY-MM
  balance: number
}

/** A balance as the Domain API exposes it: identified by (accountId, month), no id. */
export interface Balance {
  accountId: number
  month: Month
  balance: number // decimal as stored
}

export interface BalancesApi {
  /** Sorted by month, then accountId. */
  list(): Promise<Result<Snapshot<readonly Balance[]>>>
  replace(entries: readonly Balance[], opts?: SaveOptions): Promise<Result<Snapshot<readonly Balance[]>>>
}
