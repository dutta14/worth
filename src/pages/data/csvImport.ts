import { parseBalanceCsv } from '../../app/calculations'
import { Account, BalanceEntry } from './types'

/**
 * The import rules live in the domain (parseBalanceCsv). This keeps the old signature, which carries the
 * UI's synthetic balance ids: new entries continue from the highest existing id.
 */
export const parseCsvImport = (
  text: string,
  existingAccounts: Account[],
  existingBalances: BalanceEntry[],
): { accounts: Account[]; balances: BalanceEntry[] } => {
  const parsed = parseBalanceCsv(text, existingAccounts, existingBalances)
  if (parsed.balances === existingBalances) return { accounts: parsed.accounts, balances: existingBalances }

  let nextBalanceId = existingBalances.length > 0 ? Math.max(...existingBalances.map(b => b.id)) + 1 : 1
  const balances: BalanceEntry[] = parsed.balances.map((b, i) =>
    i < existingBalances.length ? existingBalances[i] : { id: nextBalanceId++, ...b },
  )
  return { accounts: parsed.accounts, balances }
}
