import type { BudgetApi, BudgetConfigData, BudgetStore, PlanInput } from '../../../api/modules/budget'
import type { MonthCsv } from '../../../api/modules/transactions'
import { err, ok } from '../../../api/result'
import type { Result } from '../../../api/result'
import type { Month, SaveOptions, Snapshot } from '../../../api/types'
import type { BudgetStore as BudgetFiles } from '../../ports/budgetStore'
import type { Clock } from '../../ports/clock'
import type { TransactionsStore } from '../../ports/transactionsStore'
import { applyRecategorize, commitImport, undoImport } from './import/commit'
import { buildImportPlan } from './import/buildImportPlan'
import { applyFormatUpdates, emptyFormatsFile } from './import/formats'
import { retargetRules } from './import/rules'
import { migrateToGlobalGroups, normalizeGroups } from './groups'
import { mergeCategoriesInStore } from './merge'
import { allYearsOf, configOf } from './storeConfig'
import { normalizeTargetsFile } from './targets'
import { writeMonths } from './writeMonths'

/** Today as YYYY-MM-DD in the user's own calendar, for the "last used" date of a saved format. */
const localDay = (now: Date): string => {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
}

/*
 * The budget use cases over the budget files and the months. Reading hands out the category groups migrated and
 * normalized, and never an empty store in place of one that could not be read. The import flow (commit, undo,
 * recategorize) writes only the months it touched; saveStore rewrites every month. Neither collapses into the other.
 */
export const createBudgetApi = (deps: {
  budget: BudgetFiles
  transactions: TransactionsStore
  clock: Clock
}): BudgetApi => {
  const { budget, transactions, clock } = deps
  const writers = { budget, transactions }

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
    const written = await writeMonths(writers, store, months)
    return written.ok ? ok(undefined) : { ok: false, error: written.error }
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

  /** Rules aimed at a merged-away category follow it; without this they would be skipped as dangling. */
  const retargetStoredRules = async (from: readonly string[], to: string): Promise<Result<void>> => {
    const current = await budget.loadRules()
    if (!current.ok)
      return err(current.error.code, 'Could not update the import rules after the merge (unreadable)', 'budget')
    const { rules, changed } = retargetRules([...current.value.value], from, to)
    if (changed === 0) return ok(undefined)
    const saved = await budget.saveRules(rules)
    if (saved.ok) return saved
    const reason = saved.error.code === 'Corrupt' || saved.error.code === 'UnsupportedVersion' ? 'unreadable' : 'write'
    return err(saved.error.code, `Could not update the import rules after the merge (${reason})`, 'budget')
  }

  const mergeCategories = async (sources: readonly string[], target: string): Promise<Result<void>> => {
    const merging = sources.filter(source => source !== target)
    if (merging.length === 0) return ok(undefined)

    // The rules are followed whether or not the store could be merged, as they always were.
    const loaded = await getStore()
    let storeFailure: Result<void> = ok(undefined)
    if (loaded.ok) {
      const merged = mergeCategoriesInStore(loaded.value.value, merging, target)
      if (merged) storeFailure = await saveStore(merged)
    } else {
      storeFailure = loaded
    }
    const rulesFailure = await retargetStoredRules(merging, target)
    return !storeFailure.ok ? storeFailure : rulesFailure
  }

  const importApi: BudgetApi['import'] = {
    loadFormats: () => budget.loadFormats(),
    saveFormats: async updates => {
      const current = await budget.loadFormats()
      if (!current.ok) return current
      const file = { ...emptyFormatsFile(), mappings: [...current.value.value] }
      return budget.saveFormats(applyFormatUpdates(file, updates, localDay(clock.now())).mappings)
    },
    plan: (input: PlanInput) => buildImportPlan(input),
    commit: async (plan, { store, snapshot }) => ok(await commitImport(writers, { store, plan, snapshot })),
    undo: async (record, { store }) => ok(await undoImport(writers, { store, record })),
  }

  const rulesApi: BudgetApi['rules'] = {
    load: () => budget.loadRules(),
    save: (rules, opts) => budget.saveRules(rules, opts),
    recategorize: async (plan, { store }) => ok(await applyRecategorize(writers, { store, plan })),
  }

  return {
    getStore,
    saveStore,
    saveMonths,
    getConfig,
    saveConfig,
    mergeCategories,
    getTargets,
    saveTargets,
    getSummary: () => budget.loadSummary(),
    saveSummary: summary => budget.saveSummary(summary),
    import: importApi,
    rules: rulesApi,
  }
}
