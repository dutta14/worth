import type { MonthCsv } from '../../../api/modules/transactions'
import type { ParseTransactions } from '../../ports/transactionParser'
import type { ReviewTransaction } from './types'

export interface ParsedMonths {
  transactionsByMonth: Record<string, ReviewTransaction[]>
  unreadableMonths: string[]
}

/** Parses the CSV months of the given years only; a file that cannot be parsed is listed, not thrown. */
export function parseReviewMonths(
  csvs: Record<string, MonthCsv>,
  years: number[],
  parse: ParseTransactions,
): ParsedMonths {
  const transactionsByMonth: Record<string, ReviewTransaction[]> = {}
  const unreadableMonths: string[] = []
  for (const key of Object.keys(csvs).sort()) {
    if (!years.includes(parseInt(key.slice(0, 4), 10))) continue
    try {
      transactionsByMonth[key] = [...parse(csvs[key].csv)]
    } catch {
      unreadableMonths.push(key)
    }
  }
  return { transactionsByMonth, unreadableMonths }
}

/** Month keys with no rows, enough for the year list without parsing every file. */
export function monthKeysOnly(csvs: Record<string, MonthCsv>): Record<string, ReviewTransaction[]> {
  return Object.fromEntries(Object.keys(csvs).map(key => [key, []]))
}
