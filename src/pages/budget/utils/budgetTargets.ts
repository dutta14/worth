/*
 * TODO(M9): delete. The pure targets rules moved to src/domain/calculations/budgetTargets; the Budget screens still
 * import them from this path, so it forwards to the facade the layer rules allow.
 */
export {
  MAX_TARGET,
  TARGETS_FILE_VERSION,
  emptyTargetsFile,
  evaluatePeriod,
  formatTargetAmount,
  formatTargetStatus,
  isExpenseCategory,
  monthlyTargetFor,
  normalizeTargetsFile,
  parseTargetInput,
  pruneTargets,
  setGroupTarget,
  sumByCategory,
  summarizeGroups,
} from '../../../app/calculations'
export type {
  BudgetTargetsFile,
  GroupTargetRecord,
  MonthKey,
  ParsedTarget,
  TargetEntry,
  TargetResult,
  TargetStatus,
} from '../../../app/calculations'
