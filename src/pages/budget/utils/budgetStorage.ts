import type { BudgetStore } from '../types'

/*
 * What remains of the old budget storage: types and re-exports. The reads and writes of the whole budget, the config,
 * the targets, the summary and the import flows live behind api.budget; the pure group rules live in the Domain and
 * reach the screens through src/app/budgetRules.ts.
 */
export type { BudgetStore }
export {
  createYear,
  getExpenseGroups,
  getGlobalCategoryGroups,
  getIncomeGroups,
  updateGlobalCategoryGroups,
} from '../../../app/budgetRules'
