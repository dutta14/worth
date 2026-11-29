import { useState, useEffect, useRef } from 'react'
import { GwGoal } from '../../../types'
import { useApi } from '../../../app/ApiContext'
import * as rules from '../../../app/goalRules'

export const useGwGoals = () => {
  const api = useApi()
  const [gwGoals, setGwGoals] = useState<GwGoal[]>([])

  const loadedRef = useRef(false)
  const fromSyncRef = useRef(false)

  useEffect(() => {
    let cancelled = false

    const refresh = () => {
      api.goals.get().then(result => {
        if (cancelled) return
        fromSyncRef.current = true
        if (result.ok) {
          setGwGoals(result.value.value.gwGoals)
        } else {
          console.error('Failed to initialize general wealth goals:', result.error)
          setGwGoals([])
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
    api.goals.replacePart('gw', gwGoals).then(result => {
      if (!result.ok) console.error('Failed to save goals:', result.error)
    })
  }, [gwGoals, api])

  const createGwGoal = (goal: Omit<GwGoal, 'id' | 'createdAt'>): void => {
    const next = api.goals.newGwGoal(goal)
    setGwGoals(prev => rules.createGwGoal(prev, next))
  }

  const deleteGwGoal = (id: number): void => {
    setGwGoals(prev => rules.deleteGwGoal(prev, id))
  }

  const deleteGwGoalsForFiGoal = (fiGoalId: number): void => {
    setGwGoals(prev => rules.deleteGwGoalsForFiGoal(prev, fiGoalId))
  }

  const updateGwGoal = (id: number, updates: rules.GwGoalUpdates): void => {
    setGwGoals(prev => rules.updateGwGoal(prev, id, updates))
  }

  const importGwGoals = (incoming: GwGoal[]): void => {
    setGwGoals(incoming)
  }

  return { gwGoals, createGwGoal, updateGwGoal, deleteGwGoal, deleteGwGoalsForFiGoal, importGwGoals }
}
