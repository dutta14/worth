import type { FinancialGoal, GwGoal } from '../../types'
import type { GrowthSettings } from '../../hooks/useGrowthSettings'
import type { CategoryGroup, Transaction } from '../budget/types'
import type { Account, BalanceEntry } from '../data/types'
import type { ManualYearLog } from '../tools/utils/savingsOverrides'

export type { ManualYearLog }
export type {
  AccountRef,
  AnchorStatus,
  AnnualReview,
  CashflowReview,
  CashflowSource,
  GoalSnapshot,
  GroupSpend,
  MonthPoint,
  NetWorthAnchor,
  NetWorthReview,
  PriorYearSummary,
  ReviewNote,
  SpendingReview,
} from '../../api/modules/calculations'

export interface ReviewInputs {
  year: number
  /** Injected; only year and month are read */
  today: Date
  accounts: Account[]
  balances: BalanceEntry[]
  /** Keyed by YYYY-MM, built by the hook from the budget store via parseCSV */
  transactionsByMonth: Record<string, Transaction[]>
  unreadableMonths: string[]
  /** Full list from the budget store */
  categoryGroups: CategoryGroup[]
  manual: Record<number, ManualYearLog>
  goals: FinancialGoal[]
  gwGoals: GwGoal[]
  profileBirthday: string
  growth: GrowthSettings
}
