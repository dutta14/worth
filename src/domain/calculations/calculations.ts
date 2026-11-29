import type { CalculationsApi } from '../../api/modules/calculations'
import type { BudgetStore } from '../ports/budgetStore'
import type { ParseTransactions } from '../ports/transactionParser'
import type { TransactionsStore } from '../ports/transactionsStore'
import { createBudgetCalculations } from './budgetCalculations'
import { calculateFI } from './fiCalculations'
import { delta } from './savingsCalc'

export interface CalculationsDeps {
  budget: BudgetStore
  transactions: TransactionsStore
  parse: ParseTransactions
}

/** The calculations that are real so far; the rest arrive with the module that owns their inputs. */
export const createCalculations = (
  deps: CalculationsDeps,
): Pick<CalculationsApi, 'fiProjection' | 'yoyDelta' | 'lastYearExpense' | 'budgetYearTotals'> => ({
  fiProjection: calculateFI,
  yoyDelta: delta,
  ...createBudgetCalculations(deps),
})
