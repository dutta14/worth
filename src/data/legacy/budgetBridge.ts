// TODO(M6): delete; replaced by the budget and transactions repositories.
import type { BudgetConfigData, BudgetStore as LegacyBudgetData, BudgetSummary } from '../../api/modules/budget'
import type { MonthCsv } from '../../api/modules/transactions'
import { err, ok } from '../../api/result'
import type { Result } from '../../api/result'
import type { Month, Snapshot } from '../../api/types'
import type { BudgetStore } from '../../domain/ports/budgetStore'
import type { TransactionsStore } from '../../domain/ports/transactionsStore'

const BRIDGE_REVISION = 'legacy-bridge'

const notMigrated = (): Promise<Result<never>> => Promise.resolve(err('Internal', 'not migrated'))

const snapshot = <T>(value: T): Result<Snapshot<T>> => ok({ value, revision: BRIDGE_REVISION })

/**
 * The budget and the transactions, read by the old loader, behind the final store interfaces. Only what a
 * migrated module needs today is implemented: the category config, every month's CSV, the whole store and the
 * saved summary. The old readers are passed in by the composition root, so this file reaches into no old code.
 */
export const createLegacyBudgetBridge = (
  loadLegacy: () => Promise<LegacyBudgetData>,
  loadLegacySummary: () => Promise<BudgetSummary | null>,
): {
  budget: BudgetStore
  transactions: TransactionsStore
  loadStore: () => Promise<Result<Snapshot<LegacyBudgetData>>>
} => {
  // One old load answers the calls that arrive together.
  let inflight: Promise<LegacyBudgetData> | null = null
  const loadOnce = (): Promise<LegacyBudgetData> => {
    if (!inflight) {
      const run = loadLegacy()
      inflight = run
      const clear = (): void => {
        inflight = null
      }
      void run.then(clear, clear)
    }
    return inflight
  }

  const guard = async <T>(read: () => Promise<T>): Promise<Result<T>> => {
    try {
      return ok(await read())
    } catch (cause) {
      return err('Unavailable', cause instanceof Error ? cause.message : String(cause))
    }
  }

  const budget: BudgetStore = {
    loadConfig: async () => {
      // loadBudgetStore already returns the normalized groups.
      const loaded = await guard(async (): Promise<BudgetConfigData> => {
        const store = await loadOnce()
        return { version: 1, years: store.years, categoryGroups: store.categoryGroups ?? [] }
      })
      return loaded.ok ? snapshot(loaded.value) : loaded
    },
    saveConfig: notMigrated,
    loadTargets: notMigrated,
    saveTargets: notMigrated,
    loadFormats: notMigrated,
    saveFormats: notMigrated,
    loadRules: notMigrated,
    saveRules: notMigrated,
    loadSummary: () => guard(loadLegacySummary),
    saveSummary: notMigrated,
  }

  const loadStore = async (): Promise<Result<Snapshot<LegacyBudgetData>>> => {
    const loaded = await guard(loadOnce)
    return loaded.ok ? snapshot(loaded.value) : loaded
  }

  const transactions: TransactionsStore = {
    listMonths: notMigrated,
    loadMonth: notMigrated,
    loadAll: async () => {
      const loaded = await guard(async () => (await loadOnce()).csvs as Record<Month, MonthCsv>)
      return loaded.ok ? snapshot(loaded.value) : loaded
    },
    saveMonths: notMigrated,
    deleteMonth: notMigrated,
  }

  return { budget, transactions, loadStore }
}
