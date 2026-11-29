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
import { createBudgetCalculations } from './budgetCalculations'
import { calculateFI } from './fiCalculations'
import { computeAcquisition, leverageRatio } from './leverage'
import { buildExpectedSchedule } from './paydown'
import { delta } from './savingsCalc'

export interface CalculationsDeps {
  budget: BudgetStore
  transactions: TransactionsStore
  parse: ParseTransactions
}

/** The calculations that are real so far; the rest arrive with the module that owns their inputs. */
export const createCalculations = (
  deps: CalculationsDeps,
): Pick<
  CalculationsApi,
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
> => ({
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
  ...createBudgetCalculations(deps),
})
