import type { Account } from '../../../api/modules/accounts'
import type { Balance } from '../../../api/modules/balances'
import type { CategoryGroup } from '../../../api/modules/budget'
import type { FinancialGoal, GwGoal } from '../../../api/modules/goals'
import type { GrowthSettings, ManualYearLog } from '../../../api/modules/tools'
import type { Transaction } from '../../../api/modules/transactions'

/** What the review reads of a transaction. */
export type ReviewTransaction = Pick<Transaction, 'category' | 'amount'>

export interface ReviewInputs {
  year: number
  /** Injected; only year and month are read */
  today: Date
  accounts: Account[]
  balances: Balance[]
  /** Keyed by YYYY-MM, parsed from the month CSVs */
  transactionsByMonth: Record<string, ReviewTransaction[]>
  unreadableMonths: string[]
  /** Full list from the budget store */
  categoryGroups: CategoryGroup[]
  manual: Record<number, ManualYearLog>
  goals: FinancialGoal[]
  gwGoals: GwGoal[]
  profileBirthday: string
  growth: GrowthSettings
}
