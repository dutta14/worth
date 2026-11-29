// Moved to src/domain/calculations/monthStatus.ts (M4). Old path kept until M9.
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
} from '../../app/calculations'
export type { CheckInKind, CheckInState, MonthKey, MonthStatus, PartialMonth } from '../../app/calculations'
