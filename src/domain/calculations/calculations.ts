import type { CalculationsApi } from '../../api/modules/calculations'
import type { BudgetStore } from '../ports/budgetStore'
import type { ParseTransactions } from '../ports/transactionParser'
import type { TransactionsStore } from '../ports/transactionsStore'
import {
  ageOn,
  allocationAccountsForClass,
  allocationClassHistory,
  buildAllocationByScope,
  goalPercentages,
} from './allocation'
import { createAnnualReview, type AnnualReviewDeps } from './annualReview'
import { createBudgetCalculations } from './budgetCalculations'
import { formatBalanceCsv, parseBalanceCsv } from './balanceCsv'
import { calculateFI } from './fiCalculations'
import { goalTotals } from './goalTotals'
import { goalLifecycle, goalMetrics, requiredMonthlySaving } from './goalMetrics'
import { computeAcquisition, leverageRatio } from './leverage'
import { getCheckInState, getMonthStatus } from './monthStatus'
import { buildMonthTotals } from './netWorth'
import { buildExpectedSchedule } from './paydown'
import { buildSpendingTargetsLine } from './spendingTargetsLine'
import { delta } from './savingsCalc'

export interface CalculationsDeps {
  budget: BudgetStore
  transactions: TransactionsStore
  parse: ParseTransactions
  /** The API modules the annual review reads; the parser is shared with `parse`. */
  review: Omit<AnnualReviewDeps, 'parse'>
}

/** The calculations that are real so far; the rest arrive with the module that owns their inputs. */
export const createCalculations = (
  deps: CalculationsDeps,
): Pick<
  CalculationsApi,
  | 'netWorth'
  | 'goalTotals'
  | 'monthStatus'
  | 'checkInState'
  | 'parseBalanceCsv'
  | 'formatBalanceCsv'
  | 'fiProjection'
  | 'yoyDelta'
  | 'expectedSchedule'
  | 'leverageRatio'
  | 'leverageAcquisition'
  | 'lastYearExpense'
  | 'budgetYearTotals'
  | 'allocationByScope'
  | 'allocationAccountsForClass'
  | 'allocationClassHistory'
  | 'ageOn'
  | 'goalPercentages'
  | 'goalMetrics'
  | 'lifecycle'
  | 'requiredMonthlySaving'
  | 'annualReview'
  | 'annualReviewYears'
  | 'spendingTargetsLine'
> => ({
  netWorth: buildMonthTotals,
  goalTotals,
  monthStatus: getMonthStatus,
  checkInState: getCheckInState,
  parseBalanceCsv,
  formatBalanceCsv,
  fiProjection: calculateFI,
  yoyDelta: delta,
  expectedSchedule: buildExpectedSchedule,
  leverageRatio,
  leverageAcquisition: computeAcquisition,
  allocationByScope: buildAllocationByScope,
  allocationAccountsForClass,
  allocationClassHistory,
  ageOn,
  goalPercentages,
  goalMetrics,
  lifecycle: goalLifecycle,
  requiredMonthlySaving,
  spendingTargetsLine: buildSpendingTargetsLine,
  ...createBudgetCalculations(deps),
  ...createAnnualReview({ ...deps.review, parse: deps.parse }),
})
