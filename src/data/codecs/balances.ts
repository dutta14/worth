import type { Balance } from '../../api/modules/balances'
import { serializeCSV } from '../../utils/csvUtils'

export const BALANCE_HEADER = ['month', 'accountId', 'balance']

/** The only files of balances/ that hold data; anything else in the folder belongs to the user. */
export const YEAR_FILE = /^(\d{4})\.csv$/

/** Rows to balances, in row order. Header, short rows and non-finite numbers are skipped; nothing gets an id. */
export const decodeBalanceRows = (rows: string[][]): Balance[] => {
  const balances: Balance[] = []
  for (const row of rows) {
    if (row.length < 3) continue
    const [month, accountId, balance] = row
    if (month === BALANCE_HEADER[0]) continue
    const parsedAccountId = Number(accountId)
    const parsedBalance = Number(balance)
    if (!Number.isFinite(parsedAccountId) || !Number.isFinite(parsedBalance)) continue
    balances.push({ accountId: parsedAccountId, month, balance: parsedBalance })
  }
  return balances
}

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

/** The text of one year file: a header row, then one row per balance in the given order. */
export const encodeBalanceYear = (entries: readonly Balance[]): string =>
  serializeCSV([BALANCE_HEADER, ...entries.map(e => [e.month, String(e.accountId), String(e.balance)])])
