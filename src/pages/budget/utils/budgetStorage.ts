import type { BudgetStore } from '../types'
import type { FileStore } from '../../../utils/fileStoreTypes'
import { parseCSV as parseCSVRows } from '../../../utils/csvUtils'
import { normalizeGroups } from '../../../app/budgetRules'

/*
 * What remains of the old budget storage. The reads and writes of the whole budget, the config, the targets and the
 * summary moved behind api.budget (M6.B); the pure group rules live in the Domain and reach the screens through
 * src/app/budgetRules.ts. Only the import commit, undo and recategorize flows still write months by hand here.
 * TODO(M6.C): delete saveMonths, SaveMonthsError and monthCsvPath with those flows.
 */
export type { BudgetStore }
export {
  createYear,
  getExpenseGroups,
  getGlobalCategoryGroups,
  getIncomeGroups,
  updateGlobalCategoryGroups,
} from '../../../app/budgetRules'

const CATEGORIES_PATH = 'budget/categories.json'

export class SaveMonthsError extends Error {
  readonly failedMonths: string[]
  readonly categoriesFailed: boolean

  constructor(failedMonths: string[], categoriesFailed: boolean) {
    super(categoriesFailed ? 'Could not save categories.json' : `Could not save ${failedMonths.join(', ')}`)
    this.name = 'SaveMonthsError'
    this.failedMonths = failedMonths
    this.categoriesFailed = categoriesFailed
  }
}

export const monthCsvPath = (monthKey: string): string =>
  `transactions/${parseInt(monthKey.split('-')[0], 10)}/${monthKey}.csv`

/**
 * Writes only the given months plus categories.json. Every write is awaited; months are written in parallel and
 * categories.json only after all of them succeed. Throws SaveMonthsError naming the months that failed (or that
 * categories.json failed). Announces the change with the window event the screens that have not moved listen for.
 */
export async function saveMonths(fileStore: FileStore, store: BudgetStore, monthKeys: string[]): Promise<void> {
  const settled = await Promise.allSettled(
    monthKeys.map(monthKey =>
      fileStore.writeCSV(monthCsvPath(monthKey), parseCSVRows(store.csvs[monthKey]?.csv ?? '')),
    ),
  )
  const failedMonths = monthKeys.filter((_, i) => settled[i].status === 'rejected')
  if (failedMonths.length > 0) throw new SaveMonthsError(failedMonths, false)

  const csvYears = Object.keys(store.csvs).map(k => parseInt(k.split('-')[0], 10))
  const allYears = [...new Set([...store.years, ...csvYears])].sort((a, b) => a - b)
  try {
    await fileStore.writeJSON(CATEGORIES_PATH, {
      version: 1,
      years: allYears,
      categoryGroups: normalizeGroups(store.categoryGroups || []),
    })
  } catch {
    throw new SaveMonthsError([], true)
  }
  window.dispatchEvent(new Event('budget-changed'))
}
