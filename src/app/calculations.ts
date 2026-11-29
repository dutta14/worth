/*
 * TODO(M9): delete. The pure calculations, reachable from the UI through the composition root.
 * The layer rules stop UI files importing src/domain, but M4 must leave the old paths (pages/data/monthStatus,
 * pages/review/utils/netWorth, ...) re-exporting the moved code for one release. Those shims re-export from here
 * so they add no UI -> domain edges; M6 and M7 move each consumer onto api.calculations and this file shrinks away.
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
