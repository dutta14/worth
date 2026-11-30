import type { BudgetStore } from '../../../api/modules/budget'
import type { DataError } from '../../../api/result'
import type { Month } from '../../../api/types'
import type { BudgetStore as BudgetFiles } from '../../ports/budgetStore'
import type { TransactionsStore } from '../../ports/transactionsStore'
import { configOf } from './storeConfig'

export interface MonthWriters {
  budget: BudgetFiles
  transactions: TransactionsStore
}

export type MonthsWrite =
  | { ok: true }
  | {
      ok: false
      error: DataError
      /** Months whose write failed; all of them when the storage did not say which. */
      failedMonths: string[]
      /** True when the months were written but the category config was not. */
      categoriesFailed: boolean
    }

/**
 * Writes only the given months, then the category config, and only after every month was written, so a failed month
 * never comes with a changed config. Failed months are reported and nothing is announced for a failed batch. This is
 * not `saveStore`, which rewrites every month the store holds.
 */
export async function writeMonths(
  { budget, transactions }: MonthWriters,
  store: BudgetStore,
  months: readonly Month[],
): Promise<MonthsWrite> {
  const texts: Record<Month, string> = {}
  for (const month of months) texts[month] = store.csvs[month]?.csv ?? ''
  const written = await transactions.saveMonths(texts)
  if (!written.ok) {
    const failed = written.error.failed
    return {
      ok: false,
      error: written.error,
      failedMonths: failed && failed.length > 0 ? [...failed] : [...months],
      categoriesFailed: false,
    }
  }
  const saved = await budget.saveConfig(configOf(store))
  if (!saved.ok) {
    const error: DataError = { code: saved.error.code, message: 'Could not save the category config', module: 'budget' }
    return { ok: false, error, failedMonths: [], categoriesFailed: true }
  }
  return { ok: true }
}
