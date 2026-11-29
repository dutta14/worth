import { useMemo } from 'react'
import { AssetAllocation, ALLOCATION_LABELS } from '../../data/types'
import { useData } from '../../../contexts/DataContext'
import { useApi } from '../../../app/ApiContext'
import { useProfile } from '../../../hooks/useProfile'
import { Scope } from '../types'
import { ALLOC_COLORS, GROUP_COLORS } from '../constants'

export function useAllocationData() {
  const { calculations } = useApi()
  const { accounts, balances, allMonths } = useData()
  const { profile } = useProfile()
  const primaryName = profile.name || 'Primary'
  const partnerName = profile.partner?.name || 'Partner'

  const allocMap = useMemo(() => calculations.allocationByScope(accounts, balances), [calculations, accounts, balances])

  const getSlices = (s: Scope) => {
    const m = allocMap.get(s)
    if (!m) return []
    return [...m.entries()]
      .filter(([, v]) => v > 0)
      .map(([k, v]) => ({ key: k, name: ALLOCATION_LABELS[k], value: v, color: ALLOC_COLORS[k] }))
      .sort((a, b) => b.value - a.value)
  }

  const computeRatio = (groups: { label: string; classes: AssetAllocation[] }[], s: Scope) => {
    const m = allocMap.get(s)
    if (!m) return []
    return groups
      .map((g, i) => {
        const val = g.classes.reduce((sum, cls) => sum + (m.get(cls) ?? 0), 0)
        return { name: g.label, value: Math.max(0, val), color: GROUP_COLORS[i % GROUP_COLORS.length] }
      })
      .filter(d => d.value > 0)
  }

  const getAccountsForClass = (s: Scope, cls: AssetAllocation) =>
    calculations.allocationAccountsForClass(accounts, balances, s, cls, { primary: primaryName, partner: partnerName })

  const getClassHistory = (s: Scope, cls: AssetAllocation) =>
    calculations.allocationClassHistory(accounts, balances, s, cls)

  const getAccountHistory = (accountId: number): { month: string; value: number }[] => {
    if (balances.length === 0) return []
    const months = [...new Set(balances.map(b => b.month))].sort()
    return months
      .map(month => {
        const bal = balances.find(b => b.month === month && b.accountId === accountId)
        return { month, value: bal ? bal.balance : 0 }
      })
      .filter(d => d.value !== 0)
  }

  return { allocMap, getSlices, computeRatio, getAccountsForClass, getClassHistory, getAccountHistory, allMonths }
}
