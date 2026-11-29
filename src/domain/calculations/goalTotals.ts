import type { Account } from '../../api/modules/accounts'
import type { Balance } from '../../api/modules/balances'

/** Returns the latest-month FI and GW totals for the given accounts + balances. */
export const goalTotals = (
  accounts: readonly Account[],
  balances: readonly Balance[],
): { fiTotal: number; gwTotal: number } => {
  if (accounts.length === 0 || balances.length === 0) return { fiTotal: 0, gwTotal: 0 }
  const months = [...new Set(balances.map(b => b.month))].sort()
  const latest = months[months.length - 1]
  const balMap = new Map<number, number>()
  for (const b of balances) if (b.month === latest) balMap.set(b.accountId, b.balance)
  let fiTotal = 0
  let gwTotal = 0
  for (const a of accounts) {
    if (a.status !== 'active') continue
    const bal = balMap.get(a.id) ?? 0
    if (a.goalType === 'fi') fiTotal += bal
    else if (a.goalType === 'gw') gwTotal += bal
  }
  return { fiTotal, gwTotal }
}
