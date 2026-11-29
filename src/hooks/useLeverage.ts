import { useCallback, useEffect, useMemo, useRef, useState, SetStateAction } from 'react'
import type { DomainApi } from '../api'
import { useApi } from '../app/ApiContext'
import { useModuleSnapshot } from '../app/useModuleSnapshot'
import { useData } from '../contexts/DataContext'
import type { AssetAllocation } from '../pages/data/types'
import type { AcquisitionResult } from '../api/modules/calculations'
import type { LeverageAllocation, LeverageScenario, LeverageSettings } from '../api/modules/tools'

export type { AcquisitionResult }

export type AssetBreakdown = Record<AssetAllocation, number>

export interface LeverageData {
  totalAssets: number
  totalLiabilities: number
  netWorth: number
  currentRatio: number | null
}

export interface RatioDataPoint {
  month: string
  label: string
  ratio: number | null
  assets: number
  liabilities: number
}

interface MonthlyTotals {
  assets: number
  liabilities: number
}

const EMPTY_TOTALS: MonthlyTotals = { assets: 0, liabilities: 0 }

const formatMonthLabel = (month: string) => {
  const [year, mon] = month.split('-').map(Number)
  return new Date(year, mon - 1).toLocaleDateString('en-US', { month: 'short', year: 'numeric' })
}

export function useLeverage() {
  const { calculations } = useApi()
  const { accounts, balances, allMonths } = useData()

  const natureById = useMemo(() => {
    const map = new Map<number, 'asset' | 'liability'>()
    for (const account of accounts) {
      map.set(account.id, account.nature || 'asset')
    }
    return map
  }, [accounts])

  const totalsByMonth = useMemo(() => {
    const map = new Map<string, MonthlyTotals>()

    for (const month of allMonths) {
      map.set(month, { assets: 0, liabilities: 0 })
    }

    for (const entry of balances) {
      const nature = natureById.get(entry.accountId)
      if (!nature) continue

      const totals = map.get(entry.month) ?? { assets: 0, liabilities: 0 }
      if (!map.has(entry.month)) map.set(entry.month, totals)

      if (nature === 'asset') totals.assets += entry.balance
      else totals.liabilities += Math.abs(entry.balance)
    }

    return map
  }, [natureById, allMonths, balances])

  const leverageData = useMemo<LeverageData>(() => {
    const latestMonth = allMonths[allMonths.length - 1]
    const latestTotals = (latestMonth && totalsByMonth.get(latestMonth)) || EMPTY_TOTALS
    const totalAssets = latestTotals.assets
    const totalLiabilities = latestTotals.liabilities

    return {
      totalAssets,
      totalLiabilities,
      netWorth: totalAssets - totalLiabilities,
      currentRatio: calculations.leverageRatio(totalAssets, totalLiabilities),
    }
  }, [allMonths, totalsByMonth, calculations])

  const assetBreakdown = useMemo<AssetBreakdown>(() => {
    const breakdown: AssetBreakdown = {
      cash: 0,
      'us-stock': 0,
      'intl-stock': 0,
      bonds: 0,
      'real-estate': 0,
      others: 0,
      debt: 0,
    }
    const latestMonth = allMonths[allMonths.length - 1]
    if (!latestMonth) return breakdown

    for (const entry of balances) {
      if (entry.month !== latestMonth) continue
      const account = accounts.find(a => a.id === entry.accountId)
      if (!account || account.nature !== 'asset') continue
      const category = account.allocation || 'others'
      breakdown[category] = (breakdown[category] || 0) + entry.balance
    }
    return breakdown
  }, [accounts, allMonths, balances])

  const liabilityBreakdown = useMemo<AssetBreakdown>(() => {
    const breakdown: AssetBreakdown = {
      cash: 0,
      'us-stock': 0,
      'intl-stock': 0,
      bonds: 0,
      'real-estate': 0,
      others: 0,
      debt: 0,
    }
    const latestMonth = allMonths[allMonths.length - 1]
    if (!latestMonth) return breakdown

    // Build a set of real-estate asset IDs for linkedAccountId lookup
    const reAssetIds = new Set(
      accounts.filter(a => a.nature === 'asset' && a.allocation === 'real-estate').map(a => a.id),
    )

    for (const entry of balances) {
      if (entry.month !== latestMonth) continue
      const account = accounts.find(a => a.id === entry.accountId)
      if (!account || account.nature !== 'liability') continue

      // Categorize: if explicitly tagged RE, use that; if linked to a RE asset, count as RE;
      // also check name for mortgage-related keywords
      let category = account.allocation || 'debt'
      if (category === 'debt') {
        if (account.linkedAccountId && reAssetIds.has(account.linkedAccountId)) {
          category = 'real-estate'
        } else if (/mortgage|home\s*loan/i.test(account.name)) {
          category = 'real-estate'
        }
      }
      breakdown[category] = (breakdown[category] || 0) + Math.abs(entry.balance)
    }
    return breakdown
  }, [accounts, allMonths, balances])

  // Individual real-estate properties with equity for upgrade scenarios
  const realEstateProperties = useMemo(() => {
    const latestMonth = allMonths[allMonths.length - 1]
    if (!latestMonth) return []

    const reAssets = accounts.filter(a => a.nature === 'asset' && a.allocation === 'real-estate')
    return reAssets.map(asset => {
      const assetBalance = balances.find(b => b.accountId === asset.id && b.month === latestMonth)?.balance ?? 0
      // Find linked mortgage(s)
      const linkedLiabilities = accounts.filter(a => a.nature === 'liability' && a.linkedAccountId === asset.id)
      const mortgageBalance = linkedLiabilities.reduce((sum, lia) => {
        const bal = balances.find(b => b.accountId === lia.id && b.month === latestMonth)?.balance ?? 0
        return sum + Math.abs(bal)
      }, 0)
      return {
        accountId: asset.id,
        name: asset.name,
        value: assetBalance,
        mortgage: mortgageBalance,
        equity: assetBalance - mortgageBalance,
      }
    })
  }, [accounts, allMonths, balances])

  const computeAcquisition = useCallback(
    (targetRatio: number, downPaymentPct: number): AcquisitionResult | null =>
      calculations.leverageAcquisition(leverageData, targetRatio, downPaymentPct),
    [calculations, leverageData],
  )

  const getRatioHistory = useCallback(
    (startMonth?: string): RatioDataPoint[] => {
      const months = startMonth ? allMonths.filter(m => m >= startMonth) : allMonths
      return months.map(month => {
        const totals = totalsByMonth.get(month) || EMPTY_TOTALS
        return {
          month,
          label: formatMonthLabel(month),
          ratio: calculations.leverageRatio(totals.assets, totals.liabilities),
          assets: totals.assets,
          liabilities: totals.liabilities,
        }
      })
    },
    [allMonths, totalsByMonth, calculations],
  )

  return {
    ...leverageData,
    assetBreakdown,
    liabilityBreakdown,
    realEstateProperties,
    computeAcquisition,
    getRatioHistory,
  }
}

export default useLeverage

/* ── Leverage planner persistence ──────────────────────────── */

export type LeverageAllocationType = 'loan' | 'mortgage'

export type { LeverageAllocation, LeverageScenario, LeverageSettings }

export const EMPTY_LEVERAGE_SETTINGS: LeverageSettings = {
  target: '',
  scenarios: [],
  mainAllocations: [],
  currentScenarioName: 'Current plan',
  chartStart: '',
}

const selectLeverage = (api: DomainApi) => api.tools.leverage.get()

/**
 * Reads and writes the whole leverage planner state. Edits show immediately and are saved in the background;
 * a file that cannot be read shows the defaults and refuses to be overwritten.
 */
export function useLeverageSettings() {
  const api = useApi()
  const snapshot = useModuleSnapshot('tools', selectLeverage)
  const [settings, setSettingsState] = useState<LeverageSettings>(EMPTY_LEVERAGE_SETTINGS)
  const [loaded, setLoaded] = useState(false)
  const latest = useRef(settings)
  const pending = useRef(0)
  const { reload } = snapshot
  const value = snapshot.status === 'ready' ? snapshot.value : null

  useEffect(() => {
    if (value && pending.current === 0) {
      latest.current = value
      setSettingsState(value)
    }
  }, [value])

  useEffect(() => {
    if (snapshot.status === 'loading') return
    if (snapshot.status === 'error') console.error('Failed to load leverage settings:', snapshot.error.message)
    setLoaded(true)
  }, [snapshot.status, snapshot.error])

  const setSettings = useCallback(
    (update: SetStateAction<LeverageSettings>) => {
      const next = typeof update === 'function' ? update(latest.current) : update
      latest.current = next
      setSettingsState(next)
      pending.current++
      api.tools.leverage
        .replace(next)
        .then(result => {
          if (!result.ok) {
            console.error('Failed to save leverage settings:', result.error.message)
            reload()
          }
        })
        .catch(console.error)
        .finally(() => {
          pending.current--
        })
    },
    [api, reload],
  )

  return { settings, setSettings, loaded }
}
