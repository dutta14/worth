import { useState, useCallback, useEffect, useMemo, useRef } from 'react'
import type { DomainApi } from '../../api'
import { ok } from '../../api/result'
import type { Result } from '../../api/result'
import type { Snapshot } from '../../api/types'
import { useApi } from '../../app/ApiContext'
import { useModuleSnapshot } from '../../app/useModuleSnapshot'
import {
  addFile,
  addItem as addItemTo,
  addTemplate,
  newItem,
  removeFile,
  removeItem as removeItemFrom,
  removeTemplate,
  replaceTemplateItems,
  updateItem as updateItemIn,
  yearFromSpecs,
  yearFromTemplate,
} from '../../app/taxRules'
import type { ItemSpec, ItemUpdates } from '../../app/taxRules'
import type {
  TaxStore,
  TaxYear,
  TaxChecklistItem,
  TaxDocFile,
  TaxDocOwner,
  ChecklistCategory,
  TaxTemplate,
} from './types'
import { EMPTY_STORE, getEmptyYear } from './types'

/** Every year file, read one by one; a year that cannot be read shows as an empty year. */
const selectTaxStore = async (api: DomainApi): Promise<Result<Snapshot<TaxStore>>> => {
  const listed = await api.taxes.listYears()
  if (!listed.ok) return listed
  const years: Record<number, TaxYear> = {}
  const revisions: string[] = []
  for (const year of listed.value) {
    const loaded = await api.taxes.getYear(year)
    if (loaded.ok) {
      years[year] = loaded.value.value
      revisions.push(loaded.value.revision)
    } else {
      console.error(`Failed to read the ${year} tax year:`, loaded.error.message)
      years[year] = getEmptyYear()
    }
  }
  return ok({ value: { years }, revision: revisions.join('|') })
}

const selectTemplates = (api: DomainApi) => api.taxes.getTemplates()

/**
 * The tax years and templates. Edits show immediately and are saved one after another in the background, so a
 * document upload never reads a year file before the edits made ahead of it are written.
 */
export function useTaxStore() {
  const api = useApi()
  const storeSnapshot = useModuleSnapshot('taxes', selectTaxStore)
  const templateSnapshot = useModuleSnapshot('taxes', selectTemplates)
  const [store, setStore] = useState<TaxStore>(EMPTY_STORE)
  const [templates, setTemplates] = useState<TaxTemplate[]>([])
  const pending = useRef(0)
  const queue = useRef<Promise<unknown>>(Promise.resolve())
  const reloadStore = storeSnapshot.reload
  const reloadTemplates = templateSnapshot.reload
  const loadedStore = storeSnapshot.status === 'ready' ? storeSnapshot.value : null
  const loadedTemplates = templateSnapshot.status === 'ready' ? templateSnapshot.value : null

  useEffect(() => {
    if (loadedStore && pending.current === 0) setStore(loadedStore)
  }, [loadedStore])

  useEffect(() => {
    if (loadedTemplates && pending.current === 0) setTemplates([...loadedTemplates])
  }, [loadedTemplates])

  /** Runs a write after every write queued before it; a failed write is logged and the state read again. */
  const enqueue = useCallback(
    <R>(what: string, task: () => Promise<Result<R>>): Promise<Result<R>> => {
      pending.current++
      const run = queue.current.then(task)
      queue.current = run.then(
        result => {
          pending.current--
          if (!result.ok) {
            console.error(`Failed to ${what}:`, result.error.message)
            reloadStore()
            reloadTemplates()
          }
        },
        (cause: unknown) => {
          pending.current--
          console.error(`Failed to ${what}:`, cause)
        },
      )
      return run
    },
    [reloadStore, reloadTemplates],
  )

  /** Writes a single year file and mirrors it into local state. */
  const persistYear = useCallback(
    (year: number, yearData: TaxYear) => {
      setStore(prev => ({ ...prev, years: { ...prev.years, [year]: yearData } }))
      void enqueue('save the tax year', () => api.taxes.saveYear(year, yearData))
    },
    [api, enqueue],
  )

  const getYear = useCallback((year: number): TaxYear => store.years[year] ?? getEmptyYear(), [store])

  const yearExists = useCallback((year: number): boolean => !!store.years[year], [store])

  const ensureYear = useCallback(
    (year: number) => {
      if (store.years[year]) return
      persistYear(year, getEmptyYear())
    },
    [store, persistYear],
  )

  const createYearWithDefaults = useCallback(
    (year: number, defaultItems: ItemSpec[]) => {
      if (store.years[year]) return
      persistYear(year, yearFromSpecs(api.taxes.nextId, defaultItems))
    },
    [api, store, persistYear],
  )

  const addItem = useCallback(
    (year: number, label: string, owner: TaxDocOwner, category: ChecklistCategory, accountIds: number[] = []) => {
      const yr = store.years[year] ?? getEmptyYear()
      const item: TaxChecklistItem = newItem(api.taxes.nextId, { label, owner, category }, accountIds)
      persistYear(year, addItemTo(yr, item))
      return item
    },
    [api, store, persistYear],
  )

  const removeItem = useCallback(
    (year: number, itemId: string) => {
      const yr = store.years[year]
      if (!yr) return
      persistYear(year, removeItemFrom(yr, itemId))
    },
    [store, persistYear],
  )

  const updateItem = useCallback(
    (year: number, itemId: string, updates: ItemUpdates) => {
      const yr = store.years[year]
      if (!yr) return
      persistYear(year, updateItemIn(yr, itemId, updates))
    },
    [store, persistYear],
  )

  /** Writes the document bytes into the year's files folder and records the metadata; throws when either fails. */
  const addFileToItemAsync = useCallback(
    async (year: number, itemId: string, file: TaxDocFile, content?: ArrayBuffer) => {
      const yr = store.years[year]
      if (!yr) return
      if (!content) {
        persistYear(year, addFile(yr, itemId, { ...file, content: undefined }))
        return
      }
      const item = yr.items.find(i => i.id === itemId)
      const result = await enqueue('save the document', () =>
        api.taxes.putDocument({
          year,
          itemId,
          owner: item?.owner ?? 'primary',
          label: item?.label ?? '',
          file: { name: file.name, bytes: content },
          id: file.id,
        }),
      )
      if (!result.ok) throw new Error(result.error.message)
      const document = result.value
      setStore(prev => ({
        ...prev,
        years: { ...prev.years, [year]: addFile(prev.years[year] ?? yr, itemId, document) },
      }))
    },
    [api, store, persistYear, enqueue],
  )

  /** Reads a stored document back as raw bytes. */
  const getFileContent = useCallback(
    async (year: number, file: TaxDocFile): Promise<ArrayBuffer | null> => {
      const result = await api.taxes.readDocument(year, file)
      if (!result.ok) throw new Error(result.error.message)
      return result.value
    },
    [api],
  )

  const removeFileFromItem = useCallback(
    (year: number, itemId: string, fileId: string) => {
      const yr = store.years[year]
      if (!yr) return
      const listed = yr.items.find(i => i.id === itemId)?.files.some(f => f.id === fileId)
      if (!listed) {
        persistYear(year, yr)
        return
      }
      setStore(prev => ({ ...prev, years: { ...prev.years, [year]: removeFile(yr, itemId, fileId) } }))
      void enqueue('remove the document', () => api.taxes.removeDocument(year, itemId, fileId))
    },
    [api, store, persistYear, enqueue],
  )

  const allYears = useMemo(
    () =>
      Object.keys(store.years)
        .map(Number)
        .sort((a, b) => b - a),
    [store],
  )

  /* ── Template operations ──────────────────────────────────── */

  const persistTemplates = useCallback(
    (next: TaxTemplate[]) => {
      setTemplates(next)
      void enqueue('save the templates', () => api.taxes.saveTemplates(next))
    },
    [api, enqueue],
  )

  const saveAsTemplate = useCallback(
    (name: string, year: number) => {
      const yr = store.years[year]
      if (!yr) return
      const added = addTemplate(templates, api.taxes.nextId, name, yr)
      persistTemplates(added.templates)
      return added.template
    },
    [api, store, templates, persistTemplates],
  )

  const updateTemplate = useCallback(
    (templateId: string, year: number) => {
      const yr = store.years[year]
      if (!yr) return
      persistTemplates(replaceTemplateItems(templates, templateId, yr))
    },
    [store, templates, persistTemplates],
  )

  const deleteTemplate = useCallback(
    (templateId: string) => {
      persistTemplates(removeTemplate(templates, templateId))
    },
    [templates, persistTemplates],
  )

  const createYearFromTemplate = useCallback(
    (year: number, template: TaxTemplate) => {
      if (store.years[year]) return
      persistYear(year, yearFromTemplate(api.taxes.nextId, template))
    },
    [api, store, persistYear],
  )

  const deleteYear = useCallback(
    (year: number) => {
      setStore(prev => {
        const { [year]: _removed, ...rest } = prev.years
        return { ...prev, years: rest }
      })
      void enqueue('delete the tax year', () => api.taxes.deleteYear(year))
    },
    [api, enqueue],
  )

  return {
    store,
    allYears,
    getYear,
    yearExists,
    ensureYear,
    createYearWithDefaults,
    addItem,
    removeItem,
    updateItem,
    addFileToItemAsync,
    getFileContent,
    removeFileFromItem,
    templates,
    saveAsTemplate,
    updateTemplate,
    deleteTemplate,
    createYearFromTemplate,
    deleteYear,
  }
}
