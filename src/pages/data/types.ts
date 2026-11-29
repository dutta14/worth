import { Profile } from '../../hooks/useProfile'
import type {
  Account,
  AccountGoalType,
  AccountNature,
  AccountOwner,
  AccountStatus,
  AccountType,
  AssetAllocation,
} from '../../api/modules/accounts'
import type { BalanceEntry } from '../../api/modules/balances'

export type {
  Account,
  AccountGoalType,
  AccountNature,
  AccountOwner,
  AccountStatus,
  AccountType,
  AssetAllocation,
  BalanceEntry,
}

export const ACCOUNT_TYPE_LABELS: Record<AccountType, string> = {
  retirement: 'Retirement',
  'non-retirement': 'Non-Retirement',
  liquid: 'Liquid',
  illiquid: 'Illiquid',
}

export const FI_TYPES: AccountType[] = ['retirement', 'non-retirement']
export const GW_TYPES: AccountType[] = ['liquid', 'illiquid']

export const getTypesForGoal = (goal: AccountGoalType): AccountType[] => (goal === 'fi' ? FI_TYPES : GW_TYPES)

export const getDefaultType = (goal: AccountGoalType): AccountType => (goal === 'fi' ? 'retirement' : 'liquid')

export const getOwnerLabels = (profile: Profile): Record<AccountOwner, string> => ({
  primary: profile.name || 'Primary',
  partner: profile.partner?.name || 'Partner',
  joint: 'Joint',
})

export const GOAL_TYPE_LABELS: Record<AccountGoalType, string> = {
  fi: 'FI',
  gw: 'GW',
}

export const NATURE_LABELS: Record<AccountNature, string> = {
  asset: 'Asset',
  liability: 'Liability',
}

export const ALLOCATION_LABELS: Record<AssetAllocation, string> = {
  cash: 'Cash',
  'us-stock': 'US Stock',
  'intl-stock': 'Intl Stock',
  bonds: 'Bonds',
  'real-estate': 'Real Estate',
  others: 'Others',
  debt: 'Debt',
}

export const getDefaultAllocation = (nature: AccountNature): AssetAllocation =>
  nature === 'liability' ? 'debt' : 'cash'

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

export const formatMonth = (ym: string) => {
  const [y, m] = ym.split('-')
  return `${MONTH_NAMES[parseInt(m, 10) - 1]} ${y}`
}

export const formatCurrency = (n: number) =>
  n.toLocaleString('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 0, maximumFractionDigits: 0 })

/** Returns the latest-month FI and GW totals for the given accounts + balances. */
export const getLatestGoalTotals = (
  accounts: Account[],
  balances: BalanceEntry[],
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
