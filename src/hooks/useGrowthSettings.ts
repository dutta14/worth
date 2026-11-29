import { useState, useCallback, useMemo, useEffect } from 'react'
import type { FiGrowthOverride, GrowthSettings } from '../api/modules/tools'
import { useApi } from '../app/ApiContext'

export type { GrowthSettings, FiGrowthOverride }

export function useGrowthSettings() {
  const { tools, subscribe } = useApi()
  const growth = tools.growthSettings
  const [settings, setSettings] = useState<GrowthSettings>(() => growth.get())

  // Sync across hook instances, and across tabs, through the API's preference events.
  useEffect(() => {
    return subscribe(event => {
      if (event.module === 'preferences' && event.scope === 'goal-growth-settings') setSettings(growth.get())
    })
  }, [growth, subscribe])

  const updateSettings = useCallback(
    (partial: Partial<GrowthSettings>) => {
      setSettings(growth.update(partial))
    },
    [growth],
  )

  const getFiOverride = useCallback((goalId: number) => growth.getOverride('fi', goalId), [growth])
  const setFiOverride = useCallback(
    (goalId: number, override: FiGrowthOverride | null) => growth.setOverride('fi', goalId, override),
    [growth],
  )
  const getGwOverride = useCallback((gwGoalId: number) => growth.getOverride('gw', gwGoalId), [growth])
  const setGwOverride = useCallback(
    (gwGoalId: number, rate: number | null) => growth.setOverride('gw', gwGoalId, rate),
    [growth],
  )

  const getEffectiveFiRates = useCallback(
    (goalId: number) => {
      const override = growth.getOverride('fi', goalId)
      return {
        pre: override?.preBoundaryGrowth ?? settings.preBoundaryGrowth,
        post: override?.postBoundaryGrowth ?? settings.postBoundaryGrowth,
        hasOverride: override != null,
      }
    },
    [growth, settings.preBoundaryGrowth, settings.postBoundaryGrowth],
  )

  const getEffectiveGwRate = useCallback(
    (gwGoalId: number) => {
      const override = growth.getOverride('gw', gwGoalId)
      return {
        rate: override ?? settings.gwGrowth,
        hasOverride: override != null,
      }
    },
    [growth, settings.gwGrowth],
  )

  return useMemo(
    () => ({
      settings,
      updateSettings,
      getFiOverride,
      setFiOverride,
      getGwOverride,
      setGwOverride,
      getEffectiveFiRates,
      getEffectiveGwRate,
    }),
    [
      settings,
      updateSettings,
      getFiOverride,
      setFiOverride,
      getGwOverride,
      setGwOverride,
      getEffectiveFiRates,
      getEffectiveGwRate,
    ],
  )
}
