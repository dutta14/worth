/*
 * TODO(M9): delete. The budget rules the Budget page, the Home peek and the annual review apply, reachable from the UI
 * through the composition root. The layer rules stop UI files importing src/domain, and these screens still hold the
 * whole store in state so edits show at once, so they take the pure rules from here until that state moves behind
 * api.budget.
 */
export {
  DEFAULT_GROUPS,
  EMPTY_STORE,
  cloneGroup,
  createYear,
  emptyBudgetStore,
  getBudgetConfigData,
  getExpenseGroups,
  getGlobalCategoryGroups,
  getIncomeGroups,
  migrateToGlobalGroups,
  normalizeGroups,
  updateGlobalCategoryGroups,
} from '../domain/modules/budget/groups'
export {
  INCOME_OTHERS_GROUP_ID,
  OTHERS_GROUP_ID,
  REMOVED_GROUP_ID,
  addCategoriesToGroup,
  addDiscoveredCategories,
  discoverCategories,
  mergeGroupsByType,
} from '../domain/modules/budget/discovery'
export type { DiscoveredCategories, DiscoveryItem } from '../domain/modules/budget/discovery'
export {
  MAX_TARGET,
  TARGETS_FILE_VERSION,
  emptyTargetsFile,
  normalizeTargetsFile,
  toCents,
} from '../domain/modules/budget/targets'
