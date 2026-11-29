import type { Account, AccountNature, AssetAllocation } from '../../api/modules/accounts'
import type { Balance } from '../../api/modules/balances'
import type {
  AllocationAccountRow,
  AllocationByScope,
  AllocationHistoryPoint,
  AllocationOwnerNames,
} from '../../api/modules/calculations'
import type { RatioGoal, Scope } from '../../api/modules/tools'

const defaultAllocation = (nature: AccountNature): AssetAllocation => (nature === 'liability' ? 'debt' : 'cash')

const latestBalances = (balances: readonly Balance[]): Map<number, number> => {
  const months = [...new Set(balances.map(b => b.month))].sort()
  const latest = months[months.length - 1]
  const byAccount = new Map<number, number>()
  for (const b of balances) if (b.month === latest) byAccount.set(b.accountId, b.balance)
  return byAccount
}

/** The asset class a liability counts against: its linked account's class, else its own. */
const liabilityClass = (account: Account, accounts: readonly Account[]): AssetAllocation => {
  if (account.linkedAccountId != null) {
    const linked = accounts.find(la => la.id === account.linkedAccountId)
    if (linked) return linked.allocation || defaultAllocation(linked.nature || 'asset')
  }
  return account.allocation || defaultAllocation('liability')
}

/** Latest-month value per asset class for the whole portfolio and for each goal type. */
export const buildAllocationByScope = (
  accounts: readonly Account[],
  balances: readonly Balance[],
): AllocationByScope => {
  if (balances.length === 0) return new Map()
  const balMap = latestBalances(balances)

  const build = (goalFilter?: 'fi' | 'gw') => {
    const grouped = new Map<AssetAllocation, number>()
    for (const a of accounts) {
      if (a.status !== 'active' || (a.nature || 'asset') !== 'asset') continue
      if (goalFilter && a.goalType !== goalFilter) continue
      const bal = balMap.get(a.id)
      if (!bal || bal === 0) continue
      const alloc = a.allocation || defaultAllocation('asset')
      grouped.set(alloc, (grouped.get(alloc) ?? 0) + bal)
    }
    for (const a of accounts) {
      if (a.status !== 'active' || (a.nature || 'asset') !== 'liability') continue
      if (goalFilter && a.goalType !== goalFilter) continue
      const bal = balMap.get(a.id)
      if (!bal || bal === 0) continue
      const absBal = Math.abs(bal)
      if (a.linkedAccountId != null) {
        const linked = accounts.find(la => la.id === a.linkedAccountId)
        if (linked) {
          const linkedAlloc = linked.allocation || defaultAllocation(linked.nature || 'asset')
          grouped.set(linkedAlloc, (grouped.get(linkedAlloc) ?? 0) - absBal)
          continue
        }
      }
      const alloc = a.allocation || defaultAllocation('liability')
      grouped.set(alloc, (grouped.get(alloc) ?? 0) + absBal)
    }
    return grouped
  }

  return new Map<Scope, ReadonlyMap<AssetAllocation, number>>([
    ['total', build()],
    ['fi', build('fi')],
    ['gw', build('gw')],
  ])
}

/** The active accounts behind one asset class in the latest month, largest first. */
export const allocationAccountsForClass = (
  accounts: readonly Account[],
  balances: readonly Balance[],
  scope: Scope,
  cls: AssetAllocation,
  names: AllocationOwnerNames,
): AllocationAccountRow[] => {
  if (balances.length === 0) return []
  const balMap = latestBalances(balances)
  const goalFilter = scope === 'total' ? undefined : scope
  const result: AllocationAccountRow[] = []

  for (const a of accounts) {
    if (a.status !== 'active') continue
    if (goalFilter && a.goalType !== goalFilter) continue
    const bal = balMap.get(a.id)
    if (!bal || bal === 0) continue
    const ownerName = a.owner === 'primary' ? names.primary : a.owner === 'partner' ? names.partner : 'Joint'

    if ((a.nature || 'asset') === 'asset') {
      if ((a.allocation || defaultAllocation('asset')) !== cls) continue
      result.push({ id: a.id, name: a.name, value: Math.abs(bal), isDebt: false, owner: a.owner, ownerName })
    } else {
      if (liabilityClass(a, accounts) !== cls) continue
      result.push({ id: a.id, name: a.name, value: Math.abs(bal), isDebt: true, owner: a.owner, ownerName })
    }
  }

  return result.sort((a, b) => b.value - a.value)
}

/** One asset class's value in every month; liabilities subtract. */
export const allocationClassHistory = (
  accounts: readonly Account[],
  balances: readonly Balance[],
  scope: Scope,
  cls: AssetAllocation,
): AllocationHistoryPoint[] => {
  if (balances.length === 0) return []
  const months = [...new Set(balances.map(b => b.month))].sort()
  const goalFilter = scope === 'total' ? undefined : scope

  return months.map(month => {
    const balMap = new Map<number, number>()
    for (const b of balances) if (b.month === month) balMap.set(b.accountId, b.balance)

    let total = 0
    for (const a of accounts) {
      if (goalFilter && a.goalType !== goalFilter) continue
      const bal = balMap.get(a.id)
      if (!bal || bal === 0) continue
      if ((a.nature || 'asset') === 'asset') {
        if ((a.allocation || defaultAllocation('asset')) === cls) total += bal
      } else if (liabilityClass(a, accounts) === cls) {
        total -= Math.abs(bal)
      }
    }
    return { month, value: total }
  })
}

/** Whole years old on `now`; null for a missing or unparseable birthday. */
export const ageOn = (birthday: string | undefined, now: Date): number | null => {
  if (!birthday) return null
  const bd = new Date(birthday)
  if (isNaN(bd.getTime())) return null
  let age = now.getFullYear() - bd.getFullYear()
  if (now.getMonth() < bd.getMonth() || (now.getMonth() === bd.getMonth() && now.getDate() < bd.getDate())) age--
  return age
}

/**
 * The target percentage per group. A constant goal is returned as is. A gradual goal holds its start
 * percentages up to `startAge`, its end percentages from `endAge`, and moves in a straight line between,
 * each rounded to a whole number. Null when the goal does not fit the groups or a gradual goal has no age.
 */
export const goalPercentages = (goal: RatioGoal, numGroups: number, age: number | null): number[] | null => {
  if (goal.type === 'constant') return goal.pcts.length === numGroups ? goal.pcts : null
  if (age === null) return null
  if (goal.startPcts.length !== numGroups || goal.endPcts.length !== numGroups) return null
  if (age <= goal.startAge) return goal.startPcts
  if (age >= goal.endAge) return goal.endPcts
  const progress = (age - goal.startAge) / (goal.endAge - goal.startAge)
  return goal.startPcts.map((sp, i) => Math.round(sp + (goal.endPcts[i] - sp) * progress))
}
