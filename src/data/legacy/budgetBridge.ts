// TODO(M6.B): delete; replaced by the budget repository.
import type { BudgetConfigData, BudgetSummary } from '../../api/modules/budget'
import { err, ok } from '../../api/result'
import type { Result } from '../../api/result'
import type { Snapshot } from '../../api/types'
import type { BudgetStore } from '../../domain/ports/budgetStore'

const BRIDGE_REVISION = 'legacy-bridge'

const notMigrated = (): Promise<Result<never>> => Promise.resolve(err('Internal', 'not migrated'))

const snapshot = <T>(value: T): Result<Snapshot<T>> => ok({ value, revision: BRIDGE_REVISION })

/**
 * The budget config and the saved summary, read by the old loaders, behind the final store interface. Only what a
 * migrated module needs today is implemented. The old readers are passed in by the composition root, so this file
 * reaches into no old code. The months are no longer here: the transactions repository reads them.
 */
export const createLegacyBudgetBridge = (
  loadLegacyConfig: () => Promise<BudgetConfigData>,
  loadLegacySummary: () => Promise<BudgetSummary | null>,
): { budget: BudgetStore } => {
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

  return { budget }
}
