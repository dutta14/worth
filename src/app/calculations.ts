/*
 * The pure calculations (month status, check-in, goal math, budget targets, net worth, ...), reachable from the UI
 * through the composition root: the layer rules stop UI files importing src/domain, and src/app is the one place
 * allowed to hand them on. Follow-up: shrinks as each screen takes its numbers from api.calculations.
 */
export {
  STALE_AFTER_DAYS,
  addMonths,
  currentMonthKey,
  daysSinceMonthEnd,
  getCheckInState,
  getMonthStatus,
  getPartialMonth,
  isMonthKey,
  monthLabel,
  toDayKey,
} from '../domain/calculations/monthStatus'
export type { CheckInKind, CheckInState, MonthKey, MonthStatus, PartialMonth } from '../domain/calculations/monthStatus'
export { getCheckInRequestMonth, hasCheckInRequest } from '../domain/calculations/checkInRequest'
export {
  buildMonthTotals,
  buildNetWorthReview,
  buildSeries,
  emptyNetWorthReview,
  monthKey,
  monthsOfYear,
  resolveAnchors,
} from '../domain/calculations/netWorth'
export type { MonthTotal } from '../domain/calculations/netWorth'
export { roundCents } from '../domain/calculations/math'
export { goalTotals } from '../domain/calculations/goalTotals'
export { formatBalanceCsv, parseBalanceCsv } from '../domain/calculations/balanceCsv'
export {
  calcMonthlySaving,
  getFiBreakdown,
  getGwTarget,
  getRetirementMonth,
  getTotalForMonth,
  monthsBetween,
} from '../domain/calculations/goalMath'
export type { FiBreakdown } from '../domain/calculations/goalMath'
export {
  DEFAULT_PRE_FI_GROWTH_RATE,
  calculateFV,
  calculateGoalMetrics,
  computeRequiredCorpus,
  getFiTarget,
  projectFIDate,
  projectFIDateWithDrawdown,
} from '../domain/calculations/goalCalculations'
export type { GoalCalculations } from '../domain/calculations/goalCalculations'
export {
  buildLifecycle,
  buildPlannedProjection,
  buildProjectedLifecycle,
  findEarliestFIDate,
} from '../domain/calculations/lifecycleProjection'
export type { BalanceBreakdown, ProjectionRow } from '../domain/calculations/lifecycleProjection'
export { getMonthsBetween, parseDate } from '../domain/calculations/goalDates'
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
} from '../domain/calculations/budgetTargets'
export type {
  BudgetTargetsFile,
  GroupTargetRecord,
  ParsedTarget,
  TargetEntry,
  TargetResult,
  TargetStatus,
} from '../domain/calculations/budgetTargets'
