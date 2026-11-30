import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { DomainApi } from '../../../api'
import { useApi } from '../../../app/ApiContext'
import { useData } from '../../../contexts/DataContext'
import { useFileStore } from '../../../contexts/FileStoreContext'
import { useGoals } from '../../../contexts/GoalsContext'
import { useGrowthSettings } from '../../../hooks/useGrowthSettings'
import type { CategoryGroup, MonthCSV } from '../../budget/types'
import type { AnnualReview, ManualYearLog } from '../types'
import { getAvailableYears } from '../utils/availableYears'
import { monthKeysOnly, parseReviewMonths } from '../utils/reviewSource'
import { selectAnnualReview } from '../utils/selectAnnualReview'

export type ReviewStatus = 'loading' | 'ready' | 'error'

export interface UseAnnualReviewResult {
  status: ReviewStatus
  /** Null until ready, and when no year is requested. */
  review: AnnualReview | null
  years: number[]
  defaultYear: number
  retry: () => void
}

interface ReviewSource {
  csvs: Record<string, MonthCSV>
  categoryGroups: CategoryGroup[]
  manual: Record<number, ManualYearLog>
}

/** A budget that cannot be read fails the whole review: an unreadable folder is not an empty one. */
const loadBudget = async (api: DomainApi) => {
  const result = await api.budget.getStore()
  if (!result.ok) throw new Error(result.error.message)
  return result.value.value
}

/** A manual log that cannot be read fails the whole review, as before. */
const loadManualLog = async (api: DomainApi): Promise<Record<number, ManualYearLog>> => {
  const result = await api.tools.savingsOverrides.get()
  if (!result.ok) throw new Error(result.error.message)
  return result.value.value
}

const FALLBACK_BIRTHDAY = '1990-01'
const RELOAD_EVENTS = ['budget-changed', 'data-changed'] as const

/**
 * Wires the pure review selectors to app data. Reads are read-only: balances and goals come from context,
 * transactions and the manual log are loaded here and reloaded when they change. Pass null to get only the
 * year list (used before the route names a year).
 */
export function useAnnualReview(year: number | null): UseAnnualReviewResult {
  const { accounts, balances, isLoaded, loadFailed = false, reload } = useData()
  const { goals, gwGoals, profile } = useGoals()
  const { settings: growth } = useGrowthSettings()
  const { fileStore } = useFileStore()
  const api = useApi()
  const [today] = useState(() => new Date())
  const [source, setSource] = useState<ReviewSource | null>(null)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const latestLoad = useRef(0)

  useEffect(() => {
    let cancelled = false
    const load = () => {
      const id = ++latestLoad.current
      Promise.all([loadBudget(api), loadManualLog(api)])
        .then(([store, manual]) => {
          if (cancelled || id !== latestLoad.current) return
          setSource({ csvs: store.csvs, categoryGroups: store.categoryGroups ?? [], manual })
          setFailed(false)
        })
        .catch((error: unknown) => {
          if (cancelled || id !== latestLoad.current) return
          console.error(error)
          setFailed(true)
        })
    }

    load()
    // TODO(M6.D): the review moves to api.budget with its own subscription; until then it listens to the file and the window.
    const unsubscribe = fileStore.subscribe('budget/categories.json', load)
    const unsubscribeTools = api.subscribe(load, { modules: ['tools'] })
    for (const name of RELOAD_EVENTS) window.addEventListener(name, load)
    return () => {
      cancelled = true
      unsubscribe()
      unsubscribeTools()
      for (const name of RELOAD_EVENTS) window.removeEventListener(name, load)
    }
  }, [fileStore, api, attempt])

  const retry = useCallback(() => {
    setFailed(false)
    setAttempt(n => n + 1)
    // The review's own reload is covered by the attempt; accounts and balances come from DataContext.
    if (loadFailed) reload?.()
  }, [loadFailed, reload])

  const status: ReviewStatus = failed || loadFailed ? 'error' : source && isLoaded ? 'ready' : 'loading'

  const { years, defaultYear } = useMemo(
    () =>
      getAvailableYears({
        balances,
        transactionsByMonth: source ? monthKeysOnly(source.csvs) : {},
        manual: source?.manual ?? {},
        today,
      }),
    [balances, source, today],
  )

  const review = useMemo(() => {
    if (status !== 'ready' || !source || year === null) return null
    const { transactionsByMonth, unreadableMonths } = parseReviewMonths(source.csvs, [year - 1, year])
    return selectAnnualReview({
      year,
      today,
      accounts,
      balances,
      transactionsByMonth,
      unreadableMonths,
      categoryGroups: source.categoryGroups,
      manual: source.manual,
      goals,
      gwGoals,
      profileBirthday: profile.birthday || FALLBACK_BIRTHDAY,
      growth,
    })
  }, [status, source, year, today, accounts, balances, goals, gwGoals, profile.birthday, growth])

  return { status, review, years, defaultYear, retry }
}
