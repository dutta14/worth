import { useCallback, useEffect, useState } from 'react'
import { useApi } from '../../../app/ApiContext'
import type { Result } from '../../../api/result'
import type { AnnualReview } from '../types'

export type ReviewStatus = 'loading' | 'ready' | 'error'

export interface UseAnnualReviewResult {
  status: ReviewStatus
  /** Null until ready, and when no year is requested. */
  review: AnnualReview | null
  years: number[]
  defaultYear: number
  retry: () => void
}

interface YearList {
  years: number[]
  defaultYear: number
}

const NO_YEARS: YearList = { years: [], defaultYear: new Date().getFullYear() }

/**
 * Shows what `calculations.annualReview` and `annualReviewYears` answer, and asks again when the data they read
 * changes. Pass null to get only the year list (used before the route names a year).
 */
export function useAnnualReview(year: number | null): UseAnnualReviewResult {
  const { calculations, subscribe } = useApi()
  const [yearList, setYearList] = useState<YearList | null>(null)
  const [review, setReview] = useState<AnnualReview | null>(null)
  const [yearsFailed, setYearsFailed] = useState(false)
  const [reviewFailed, setReviewFailed] = useState(false)
  const [tick, setTick] = useState(0)

  useEffect(() => {
    const reload = () => setTick(n => n + 1)
    const unsubscribeData = subscribe(reload, {
      modules: ['budget', 'transactions', 'tools', 'accounts', 'balances', 'goals', 'profile'],
    })
    // Growth settings are device-local: their changes come as preference events, which a module filter never sees.
    const unsubscribeGrowth = subscribe(event => {
      if (event.module === 'preferences' && event.scope === 'goal-growth-settings') reload()
    })
    return () => {
      unsubscribeData()
      unsubscribeGrowth()
    }
  }, [subscribe])

  useEffect(() => {
    let cancelled = false
    const settle = <T>(result: Result<T>, onValue: (value: T) => void, setFailed: (failed: boolean) => void) => {
      if (cancelled) return
      if (result.ok) {
        onValue(result.value)
        setFailed(false)
      } else {
        console.error(result.error.message)
        setFailed(true)
      }
    }
    void calculations.annualReviewYears().then(result => settle(result, setYearList, setYearsFailed))
    if (year !== null) void calculations.annualReview(year).then(result => settle(result, setReview, setReviewFailed))
    return () => {
      cancelled = true
    }
  }, [calculations, year, tick])

  const retry = useCallback(() => {
    setYearsFailed(false)
    setReviewFailed(false)
    setTick(n => n + 1)
  }, [])

  const current = year !== null && review?.year === year ? review : null
  const failed = yearsFailed || (year !== null && reviewFailed)
  const waiting = yearList === null || (year !== null && current === null)
  const status: ReviewStatus = failed ? 'error' : waiting ? 'loading' : 'ready'
  const { years, defaultYear } = yearList ?? NO_YEARS

  return { status, review: status === 'ready' ? current : null, years, defaultYear, retry }
}
