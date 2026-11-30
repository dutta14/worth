import { useEffect, useMemo, useState } from 'react'
import { useApi } from '../../app/ApiContext'
import { currentMonthKey } from '../../app/calculations'
import type { SpendingTargetsLine } from '../../api/modules/calculations'
import type { BudgetStore } from '../budget/types'
import { parseCSV } from '../budget/utils/csvParser'
import type { BudgetTargetsFile } from '../budget/utils/budgetTargets'

export type { SpendingTargetsLine }

/**
 * Loads budget/targets.json once (Home has no subscription either) and derives the line for the newest
 * month with data. An unreadable file or any failure yields no line.
 */
export function useSpendingTargetsLine(store: BudgetStore | null): SpendingTargetsLine | null {
  const api = useApi()
  const [targets, setTargets] = useState<BudgetTargetsFile | null>(null)

  useEffect(() => {
    let active = true
    api.budget
      .getTargets()
      .then(result => {
        if (active) setTargets(result.ok ? result.value.value : null)
      })
      .catch(() => {
        if (active) setTargets(null)
      })
    return () => {
      active = false
    }
  }, [api])

  return useMemo(() => {
    if (!targets || !store) return null
    const [anchorMonth] = Object.keys(store.csvs ?? {}).sort((a, b) => b.localeCompare(a))
    if (!anchorMonth) return null
    const year = anchorMonth.slice(0, 4)
    const transactionsByMonth = Object.fromEntries(
      Object.entries(store.csvs)
        .filter(([month]) => month.startsWith(`${year}-`))
        .map(([month, { csv }]) => [month, parseCSV(csv)]),
    )
    return api.calculations.spendingTargetsLine({
      groups: store.categoryGroups ?? [],
      targets,
      anchorMonth,
      transactionsByMonth,
      nowMonth: currentMonthKey(new Date()),
    })
  }, [api, targets, store])
}
