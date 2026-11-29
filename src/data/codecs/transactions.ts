import { parseCSV, serializeCSV } from './csv'

/** The header a month file gets when this app creates it. */
export const CANONICAL_HEADER = 'Date,Category,Amount,Description'

/** A month key, as the folder layout spells it. */
export const MONTH_KEY = /^\d{4}-\d{2}$/

/** Every .csv under a year folder is a month; the file name without its extension is the key. */
export const monthOfFile = (name: string): string | null => (name.endsWith('.csv') ? name.slice(0, -4) : null)

/** A folder directly under transactions/ that holds a year of months. */
export const YEAR_FOLDER = /^\d{4}$/

/**
 * The canonical text of a month file: its cells parsed and written back, so quoting and line ends match what the
 * stores write. Header, column order, extra columns and row order are never touched.
 */
export const normalizeMonthCsv = (text: string): string => serializeCSV(parseCSV(text))

/** A file without a single row is not a month: the stores report it, the budget has always skipped it. */
export const hasRows = (text: string): boolean => parseCSV(text).length > 0
