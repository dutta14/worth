// TODO(M6.B): delete; replaced by the budget repository.
import type { BudgetConfigData, BudgetStore as LegacyBudgetData, BudgetSummary } from '../../api/modules/budget'
import { err, ok } from '../../api/result'
import type { Result } from '../../api/result'
import type { Snapshot } from '../../api/types'
import type { BudgetStore } from '../../domain/ports/budgetStore'

const BRIDGE_REVISION = 'legacy-bridge'

const notMigrated = (): Promise<Result<never>> => Promise.resolve(err('Internal', 'not migrated'))

const snapshot = <T>(value: T): Result<Snapshot<T>> => ok({ value, revision: BRIDGE_REVISION })

/**
 * The budget config, the saved summary and the whole store, read by the old loaders, behind the final store
 * interface. Only what a migrated module needs today is implemented. The old readers are passed in by the composition
 * root, so this file reaches into no old code. The months are no longer served here for the transactions module: its
 * repository reads them. Only the whole-store loader (api.budget.getStore) still reads them the old way.
 */
export const createLegacyBudgetBridge = (
  loadLegacyConfig: () => Promise<BudgetConfigData>,
  loadLegacySummary: () => Promise<BudgetSummary | null>,
  loadLegacyStore: () => Promise<LegacyBudgetData>,
): { budget: BudgetStore; loadStore: () => Promise<Result<Snapshot<LegacyBudgetData>>> } => {
  const guard = async <T>(read: () => Promise<T>): Promise<Result<T>> => {
    try {
      return ok(await read())
    } catch (cause) {
      return err('Unavailable', cause instanceof Error ? cause.message : String(cause))
    }
  }

  const budget: BudgetStore = {
    loadConfig: async () => {
      const loaded = await guard(loadLegacyConfig)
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
    const loaded = await guard(loadLegacyStore)
    return loaded.ok ? snapshot(loaded.value) : loaded
  }

  return { budget, loadStore }
}
