import { useMemo, useState, useEffect } from 'react'
import { FinancialGoal, GwGoal } from '../../../types'
import { useData } from '../../../contexts/DataContext'
import { useApi } from '../../../app/ApiContext'
import type { BudgetSummary } from '../../../api/modules/budget'
import type { GoalMetrics } from '../../../api/modules/calculations'
import { useGrowthSettings } from '../../../hooks/useGrowthSettings'

export type { GoalMetrics }

/**
 * Computes goal display metrics for all goals.
 * Single source of truth — used by GoalsPeek, GoalMiniCard, GoalDetail.
 * Uses the same growth settings, budget data, and projection logic as GoalDetailedCard.
 */
export function useGoalMetrics(
  goals: FinancialGoal[],
  gwGoals: GwGoal[],
  profileBirthday: string,
): Map<number, GoalMetrics> {
  const { accounts, balances } = useData()
  const api = useApi()
  const { settings } = useGrowthSettings()
  const [budget, setBudget] = useState<BudgetSummary | null>(null)

  useEffect(() => {
    let cancelled = false
    api.budget
      .getSummary()
      .then(result => {
        if (!cancelled) setBudget(result.ok ? result.value : null)
      })
      .catch(console.error)
    return () => {
      cancelled = true
    }
  }, [api])

  return useMemo(() => {
    const ctx = { accounts, balances, gwGoals, growth: settings, now: new Date(), profileBirthday, budget }
    return new Map(goals.map(goal => [goal.id, api.calculations.goalMetrics(goal, ctx)]))
  }, [api, goals, gwGoals, profileBirthday, accounts, balances, budget, settings])
}
