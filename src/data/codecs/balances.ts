import type { Balance } from '../../api/modules/balances'
import { serializeCSV } from './csv'

export const BALANCE_HEADER = ['month', 'accountId', 'balance']

/** The only files of balances/ that hold data; anything else in the folder belongs to the user. */
export const YEAR_FILE = /^(\d{4})\.csv$/

/** A row of a year file this version cannot read as a balance, kept as it was so a save does not drop it. */
export interface UnparsedRow {
  readonly cells: readonly string[]
  /** How many balances came before it in the file: the position it is written back at, among the balances. */
  readonly before: number
}

export interface DecodedBalanceFile {
  readonly balances: Balance[]
  readonly unparsed: readonly UnparsedRow[]
}

const hasYear = (month: string): boolean => /^\d{4}$/.test(month.slice(0, 4))

/**
 * Rows to balances, in row order, and the rows that are not balances. The header and empty rows are neither. A row
 * with fewer than three cells, a number that is not finite, or a month without a four digit year is unparsed: it is
 * not part of the value, and encodeBalanceYear writes it back where it was. Nothing gets an id.
 */
export const decodeBalanceFile = (rows: string[][]): DecodedBalanceFile => {
  const balances: Balance[] = []
  const unparsed: UnparsedRow[] = []
  for (const row of rows) {
    if (row.every(cell => cell === '')) continue
    if (row[0] === BALANCE_HEADER[0]) continue
    const [month, accountId, balance] = row
    const parsedAccountId = Number(accountId)
    const parsedBalance = Number(balance)
    if (row.length < 3 || !hasYear(month) || !Number.isFinite(parsedAccountId) || !Number.isFinite(parsedBalance)) {
      unparsed.push({ cells: row, before: balances.length })
      continue
    }
    balances.push({ accountId: parsedAccountId, month, balance: parsedBalance })
  }
  return { balances, unparsed }
}

/** The balances of a file, without the rows that are not balances. */
export const decodeBalanceRows = (rows: string[][]): Balance[] => decodeBalanceFile(rows).balances

/** Groups balances by the year embedded in their `YYYY-MM` month; a month without a four digit year is dropped. */
export const groupBalancesByYear = (balances: readonly Balance[]): Map<string, Balance[]> => {
  const byYear = new Map<string, Balance[]>()
  for (const entry of balances) {
    const year = String(entry.month).slice(0, 4)
    if (!/^\d{4}$/.test(year)) continue
    const list = byYear.get(year)
    if (list) list.push(entry)
    else byYear.set(year, [entry])
  }
  return byYear
}

/**
 * The text of one year file: a header row, then one row per balance in the given order, with each unparsed row put
 * back after as many balances as it followed (or at the end, when fewer are left).
 */
export const encodeBalanceYear = (entries: readonly Balance[], unparsed: readonly UnparsedRow[] = []): string => {
  const rows: string[][] = [BALANCE_HEADER]
  let next = 0
  const flush = (upTo: number) => {
    while (next < unparsed.length && unparsed[next].before <= upTo) rows.push([...unparsed[next++].cells])
  }
  entries.forEach((e, index) => {
    flush(index)
    rows.push([e.month, String(e.accountId), String(e.balance)])
  })
  flush(Infinity)
  return serializeCSV(rows)
}
