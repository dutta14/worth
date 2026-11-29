import { useState, useEffect, useRef } from 'react'
import { FinancialGoal } from '../../../types'
import { useApi } from '../../../app/ApiContext'
import * as rules from '../../../app/goalRules'

export const useFinancialGoals = () => {
  const api = useApi()
  const [goals, setGoals] = useState<FinancialGoal[]>([])

  const loadedRef = useRef(false)
  const fromSyncRef = useRef(false)

  useEffect(() => {
    let cancelled = false

    const refresh = () => {
      api.goals.get().then(result => {
        if (cancelled) return
        fromSyncRef.current = true
        if (result.ok) {
          setGoals(result.value.value.financialGoals)
        } else {
          console.error('Failed to initialize goals:', result.error)
          setGoals([])
        }
        loadedRef.current = true
      })
    }

    refresh()
    const unsubscribe = api.subscribe(refresh, { modules: ['goals'] })
    return () => {
      cancelled = true
      unsubscribe()
    }
  }, [api])

  useEffect(() => {
    if (!loadedRef.current) return
    if (fromSyncRef.current) {
      fromSyncRef.current = false
      return
    }
    api.goals.replacePart('financial', goals).then(result => {
      if (!result.ok) console.error('Failed to save goals:', result.error)
    })
  }, [goals, api])

  const createGoal = (goal: FinancialGoal): void => {
    setGoals(prev => rules.createGoal(prev, goal))
  }

  const updateGoal = (goalId: number, updatedGoal: FinancialGoal): void => {
    setGoals(prev => rules.updateGoal(prev, goalId, updatedGoal))
  }

  const deleteGoal = (goalId: number): void => {
    setGoals(prev => rules.deleteGoal(prev, goalId))
  }

  // The repository migrates legacy field names when it saves, and the change it announces reloads the list.
  const importGoals = (incoming: FinancialGoal[]): void => {
    setGoals(incoming)
  }

  const reorderGoals = (orderedIds: number[]): void => {
    setGoals(prev => rules.reorderGoals(prev, orderedIds))
  }

  return {
    goals,
    createGoal,
    updateGoal,
    deleteGoal,
    importGoals,
    reorderGoals,
  }
}
