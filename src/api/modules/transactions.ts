import type { Result } from '../result'
import type { Month, SaveOptions, Snapshot } from '../types'

/** A single row from a CSV file */
export interface Transaction {
  date: string // ISO date string (yyyy-mm-dd)
  category: string // Category name
  amount: number // Positive = income, negative = expense
  description?: string
}

/** Raw CSV stored per month */
export interface MonthCsv {
  /** Key like "2025-05" */
  month: string
  /** Raw CSV text */
  csv: string
  /** When it was uploaded */
  uploadedAt: string
}

export interface TransactionsApi {
  listMonths(): Promise<Result<readonly Month[]>>
  getMonth(month: Month): Promise<Result<Snapshot<MonthCsv | null>>>
  saveMonth(month: Month, csv: string, opts?: SaveOptions): Promise<Result<void>>
  deleteMonth(month: Month): Promise<Result<void>>
  /** Appends to the month CSV; creates the canonical header if the file is new. */
  addTransaction(tx: Transaction): Promise<Result<void>>
  renameMonth(from: Month, to: Month, opts: { replace: boolean }): Promise<Result<void>>
}
