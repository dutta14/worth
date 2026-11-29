import type { MonthCsv } from '../../api/modules/transactions'
import type { Result } from '../../api/result'
import type { Month, SaveOptions, Snapshot } from '../../api/types'

export interface TransactionsStore {
  listMonths(): Promise<Result<readonly Month[]>>
  loadMonth(month: Month): Promise<Result<Snapshot<MonthCsv | null>>>
  /** Used by budget.getStore. */
  loadAll(): Promise<Result<Snapshot<Record<Month, MonthCsv>>>>
  /** Queues every write before awaiting any. */
  saveMonths(months: Record<Month, string>, opts?: SaveOptions): Promise<Result<void>>
  deleteMonth(month: Month): Promise<Result<void>>
}
