import type { BudgetApi, BudgetStore, BudgetSummary, BudgetTargetsFile } from '../api/modules/budget'
import { err, ok } from '../api/result'

interface FakeBudget {
  /** Called on every read of the whole store; a rejection is returned as an Unavailable error. */
  loadStore?: () => Promise<BudgetStore>
  /** Called on every read of the targets; null reads as an unreadable file. */
  loadTargets?: () => Promise<BudgetTargetsFile | null>
  /** Called on every read of the summary cache; unset reads as no summary. */
  loadSummary?: () => Promise<BudgetSummary | null>
}

/**
 * The whole-store, targets and summary reads of the budget answered by plain functions, for screens whose tests stage
 * the budget as one object. Mount it with `budgetWrapper`; the rest of the Domain API stays the composed one.
 */
export const createFakeBudget = ({ loadStore, loadTargets, loadSummary }: FakeBudget): Partial<BudgetApi> => ({
  getStore: async () => {
    if (!loadStore) return err('Internal', 'no store staged')
    try {
      return ok({ value: await loadStore(), revision: 'r' })
    } catch (cause) {
      return err('Unavailable', String(cause))
    }
  },
  // Targets are only replaced when staged, so tests can keep reading them from a real in-memory file.
  ...(loadTargets && {
    getTargets: async () => {
      const targets = await loadTargets()
      return targets ? ok({ value: targets, revision: 'r' }) : err('Corrupt', 'unreadable')
    },
  }),
  getSummary: async () => ok(loadSummary ? await loadSummary() : null),
})
