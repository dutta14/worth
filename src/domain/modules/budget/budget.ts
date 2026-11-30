import type { BudgetApi, BudgetConfigData, BudgetStore } from '../../../api/modules/budget'
import type { MonthCsv } from '../../../api/modules/transactions'
import { err, ok } from '../../../api/result'
import type { Result } from '../../../api/result'
import type { Month, SaveOptions, Snapshot } from '../../../api/types'
import type { BudgetStore as BudgetFiles } from '../../ports/budgetStore'
import type { TransactionsStore } from '../../ports/transactionsStore'
import { migrateToGlobalGroups, normalizeGroups } from './groups'
import { normalizeTargetsFile } from './targets'

type Implemented =
  | 'getStore'
  | 'saveStore'
  | 'saveMonths'
  | 'getConfig'
  | 'saveConfig'
  | 'getTargets'
  | 'saveTargets'
  | 'getSummary'
  | 'saveSummary'

const yearOf = (month: string): number => parseInt(month.split('-')[0], 10)

/** The years a store covers: the ones it names plus the ones its months are in, ascending. */
const allYearsOf = (store: Pick<BudgetStore, 'years' | 'csvs'>): number[] =>
  [...new Set([...store.years, ...Object.keys(store.csvs).map(yearOf)])].sort((a, b) => a - b)

const configOf = (store: BudgetStore): BudgetConfigData => ({
  version: 1,
  years: allYearsOf(store),
  categoryGroups: normalizeGroups(store.categoryGroups || []),
})

/*
 * The budget use cases over the budget files and the months. Reading hands out the category groups migrated and
 * normalized, and never an empty store in place of one that could not be read. TODO(M6.C): import, rules and
 * mergeCategories.
 */
export const createBudgetApi = (deps: {
  budget: BudgetFiles
  transactions: TransactionsStore
}): Pick<BudgetApi, Implemented> => {
  const { budget, transactions } = deps

  const getConfig = async (): Promise<Result<Snapshot<BudgetConfigData>>> => {
    const loaded = await budget.loadConfig()
    if (!loaded.ok) return loaded
    const { value, revision } = loaded.value
    const migrated = migrateToGlobalGroups({
      csvs: {},
      configs: {},
      years: value.years,
      categoryGroups: value.categoryGroups,
    })
    return ok({ value: { ...value, categoryGroups: normalizeGroups(migrated.categoryGroups || []) }, revision })
  }

  const getStore = async (): Promise<Result<Snapshot<BudgetStore>>> => {
    const [loaded, all] = await Promise.all([budget.loadConfig(), transactions.loadAll()])
    if (!loaded.ok) return loaded
    if (!all.ok) return all
    const csvs: Record<Month, MonthCsv> = all.value.value
    const config = loaded.value.value
    const migrated = migrateToGlobalGroups({
      csvs,
      configs: {},
      years: allYearsOf({ years: config.years, csvs }),
      categoryGroups: config.categoryGroups,
    })
    return ok({
      value: { ...migrated, categoryGroups: normalizeGroups(migrated.categoryGroups || []) },
      revision: `${loaded.value.revision}+${all.value.revision}`,
    })
  }

  const saveConfig = (config: BudgetConfigData, opts?: SaveOptions): Promise<Result<void>> =>
    budget.saveConfig({ ...config, categoryGroups: normalizeGroups(config.categoryGroups || []) }, opts)

  const saveStore = async (store: BudgetStore, opts?: SaveOptions): Promise<Result<void>> => {
    if (opts?.expectedRevision !== undefined) {
      const current = await getStore()
      if (!current.ok) return current
      if (current.value.revision !== opts.expectedRevision) {
        return err('Stale', 'The budget changed since it was read', 'budget')
      }
    }
    const months: Record<Month, string> = {}
    for (const [month, csv] of Object.entries(store.csvs)) months[month] = csv.csv
    const written = await transactions.saveMonths(months)
    if (!written.ok) return written
    return budget.saveConfig(configOf(store))
  }

  const saveMonths = async (store: BudgetStore, months: readonly Month[]): Promise<Result<void>> => {
    const texts: Record<Month, string> = {}
    for (const month of months) texts[month] = store.csvs[month]?.csv ?? ''
    // The category config is written only after every month is, so a failed month never comes with a changed config.
    const written = await transactions.saveMonths(texts)
    if (!written.ok) return written
    const saved = await budget.saveConfig(configOf(store))
    return saved.ok ? saved : err(saved.error.code, 'Could not save the category config', 'budget')
  }

  const getTargets = async () => {
    const loaded = await budget.loadTargets()
    if (!loaded.ok) return loaded
    const value = normalizeTargetsFile(loaded.value.value)
    if (!value) return err('Corrupt', 'The targets file cannot be read', 'budget')
    return ok({ value, revision: loaded.value.revision })
  }

  const saveTargets: BudgetApi['saveTargets'] = async (targets, opts) => {
    // An unreadable file is never overwritten, whatever the storage would do with the write.
    const current = await budget.loadTargets()
    if (!current.ok) return err('Corrupt', 'The targets file could not be read; it is not overwritten', 'budget')
    const value = normalizeTargetsFile(targets)
    if (!value) return err('Validation', 'The targets are not valid', 'budget')
    return budget.saveTargets(value, opts)
  }

  return {
    getStore,
    saveStore,
    saveMonths,
    getConfig,
    saveConfig,
    getTargets,
    saveTargets,
    getSummary: () => budget.loadSummary(),
    saveSummary: summary => budget.saveSummary(summary),
  }
}
