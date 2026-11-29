import type { MonthCsv, Transaction } from '../../api/modules/transactions'
import type {
  BudgetConfig,
  BudgetConfigData,
  BudgetStore,
  BudgetViewMode,
  CategoryGroup,
} from '../../api/modules/budget'

export type { Transaction, BudgetConfig, BudgetConfigData, BudgetStore, BudgetViewMode, CategoryGroup }

/** Raw CSV stored per month */
export type MonthCSV = MonthCsv

/** Parsed transactions for a month */
export interface MonthData {
  month: string // "2025-05"
  transactions: Transaction[]
}

export type SpreadsheetMode = 'aggregated' | 'detailed'
export type TimePeriod = 'month' | 'quarter' | 'half'
