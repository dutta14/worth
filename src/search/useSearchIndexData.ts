import { useEffect, useMemo, useState } from 'react'
import { useGoals } from '../contexts/GoalsContext'
import { useData } from '../contexts/DataContext'
import { useFileStore } from '../contexts/FileStoreContext'
import type { DomainApi } from '../api'
import { useApi } from '../app/ApiContext'
import { ALLOCATION_PATH } from '../pages/allocation/constants'
import type { CategoryGroup } from '../pages/budget/types'
import type { AllocationRatioIndex, SearchIndexData, TaxTemplateIndex, TaxYearIndex } from './searchIndex'

const BUDGET_CATEGORIES_PATH = 'budget/categories.json'

type FileBackedData = Pick<SearchIndexData, 'categoryGroups' | 'taxYears' | 'taxTemplates' | 'allocationRatios'>

const EMPTY: FileBackedData = { categoryGroups: [], taxYears: {}, taxTemplates: [], allocationRatios: [] }

/** Every tax year, keyed by year; a year that cannot be read is left out of the index. */
async function loadTaxYears(api: DomainApi): Promise<TaxYearIndex> {
  const listed = await api.taxes.listYears()
  const years: Record<number, unknown> = {}
  if (!listed.ok) return years as TaxYearIndex
  for (const year of listed.value) {
    const loaded = await api.taxes.getYear(year)
    if (loaded.ok) years[year] = loaded.value.value
  }
  return years as unknown as TaxYearIndex
}

/**
 * Collects everything the universal search index can surface. Only reloads the
 * file-backed slices while `enabled` is true so opening the palette is cheap.
 */
export function useSearchIndexData(enabled: boolean): SearchIndexData {
  const { goals, gwGoals } = useGoals()
  const { accounts } = useData()
  const { fileStore } = useFileStore()
  const api = useApi()
  const [fileData, setFileData] = useState<FileBackedData>(EMPTY)

  useEffect(() => {
    if (!enabled) return
    let cancelled = false

    Promise.all([
      fileStore.readJSON<{ categoryGroups?: CategoryGroup[] }>(BUDGET_CATEGORIES_PATH, {}),
      api.taxes.getTemplates(),
      fileStore.readJSON<AllocationRatioIndex[]>(ALLOCATION_PATH, []),
      loadTaxYears(api),
    ])
      .then(([config, templates, allocationRatios, taxYears]) => {
        if (cancelled) return
        setFileData({
          categoryGroups: config?.categoryGroups ?? [],
          taxTemplates: (templates.ok ? templates.value.value : []) as unknown as TaxTemplateIndex[],
          allocationRatios,
          taxYears,
        })
      })
      .catch(console.error)

    return () => {
      cancelled = true
    }
  }, [enabled, fileStore, api])

  return useMemo(() => ({ goals, gwGoals, accounts, ...fileData }), [goals, gwGoals, accounts, fileData])
}
