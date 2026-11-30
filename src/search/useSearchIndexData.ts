import { useEffect, useState } from 'react'
import { useApi } from '../app/ApiContext'
import type { SearchIndexData } from './searchIndex'

const EMPTY: SearchIndexData = {
  goals: [],
  gwGoals: [],
  accounts: [],
  categoryGroups: [],
  taxYears: {},
  taxTemplates: [],
  allocationRatios: [],
}

/**
 * Collects everything the universal search index can surface. Reads only while `enabled` is true, so opening the
 * palette is cheap, and reads again when one of the modules it indexes changes while the palette is open.
 */
export function useSearchIndexData(enabled: boolean): SearchIndexData {
  const api = useApi()
  const [data, setData] = useState<SearchIndexData>(EMPTY)
  const [changes, setChanges] = useState(0)

  useEffect(() => {
    if (!enabled) return
    return api.subscribe(() => setChanges(n => n + 1), { modules: ['goals', 'accounts', 'budget', 'taxes', 'tools'] })
  }, [enabled, api])

  useEffect(() => {
    if (!enabled) return
    let cancelled = false
    api.search
      .indexData()
      .then(result => {
        if (!cancelled && result.ok) setData(result.value)
      })
      .catch(console.error)
    return () => {
      cancelled = true
    }
  }, [enabled, api, changes])

  return data
}
