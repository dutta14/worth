import type { BudgetConfigData, BudgetStore, CategoryGroup } from '../../../api/modules/budget'

/*
 * The category-group rules. The ids 'others', 'removed' and 'income-others' are reserved: they always exist, and
 * income membership is a group's type or the income fallback id, never the sign of an amount.
 */

export const DEFAULT_GROUPS: CategoryGroup[] = [
  { id: 'others', name: 'Others', categories: [] },
  { id: 'removed', name: 'Remove from Budget', categories: [] },
  { id: 'income-others', name: 'Others', categories: [], type: 'income' },
]

export const EMPTY_STORE: BudgetStore = {
  csvs: {},
  configs: {},
  years: [],
  categoryGroups: DEFAULT_GROUPS,
}

export const cloneGroup = (group: CategoryGroup): CategoryGroup => {
  const base = {
    id: group.id,
    name: group.name,
    categories: [...group.categories],
  }

  return group.type === 'income' || group.id === 'income-others' ? { ...base, type: 'income' } : base
}

const cloneGroups = (groups: CategoryGroup[]): CategoryGroup[] => groups.map(cloneGroup)

/** A fresh empty store with the default groups, for screens that show something while nothing could be read. */
export const emptyBudgetStore = (): BudgetStore => ({ ...EMPTY_STORE, categoryGroups: cloneGroups(DEFAULT_GROUPS) })

const ensureGroup = (groups: CategoryGroup[], group: CategoryGroup): CategoryGroup[] =>
  groups.some(current => current.id === group.id) ? groups : [...groups, cloneGroup(group)]

const deduplicateFallbackGroup = (groups: CategoryGroup[], fallbackGroupId: string): CategoryGroup[] => {
  const customCats = new Set<string>()
  groups.forEach(group => {
    if (group.id !== fallbackGroupId) group.categories.forEach(category => customCats.add(category))
  })

  return groups.map(group =>
    group.id === fallbackGroupId
      ? { ...group, categories: group.categories.filter(category => !customCats.has(category)) }
      : group,
  )
}

export function getExpenseGroups(groups: CategoryGroup[]): CategoryGroup[] {
  const expenseGroups = cloneGroups(groups.filter(group => group.type !== 'income'))
  return ensureGroup(ensureGroup(expenseGroups, DEFAULT_GROUPS[0]), DEFAULT_GROUPS[1])
}

export function getIncomeGroups(groups: CategoryGroup[]): CategoryGroup[] {
  const incomeGroups = cloneGroups(groups.filter(group => group.type === 'income' || group.id === 'income-others'))
  return ensureGroup(incomeGroups, DEFAULT_GROUPS[2])
}

/** Dedupes categories within groups, ensures the fallback groups and keeps income and expense fallbacks apart. */
export const normalizeGroups = (groups: CategoryGroup[]): CategoryGroup[] => {
  const normalized = cloneGroups(groups)
    .filter(group => group.id && group.name)
    .map(group => ({ ...group, categories: [...new Set(group.categories)] }))

  const withDefaults = ensureGroup(
    ensureGroup(ensureGroup(normalized, DEFAULT_GROUPS[0]), DEFAULT_GROUPS[1]),
    DEFAULT_GROUPS[2],
  )
  const incomeGroups = deduplicateFallbackGroup(getIncomeGroups(withDefaults), 'income-others')

  // Remove income categories from the expense "others" fallback
  const incomeCats = new Set(incomeGroups.flatMap(g => g.categories))
  const expenseGroups = deduplicateFallbackGroup(getExpenseGroups(withDefaults), 'others').map(g =>
    g.id === 'others' ? { ...g, categories: g.categories.filter(c => !incomeCats.has(c)) } : g,
  )

  return [...expenseGroups, ...incomeGroups]
}

/** Gives a store that has no global groups the ones its legacy per-year configs held, or the defaults. */
export function migrateToGlobalGroups(store: BudgetStore): BudgetStore {
  if (store.categoryGroups && store.categoryGroups.length > 0) return store

  const groupMap = new Map<string, CategoryGroup>()
  Object.values(store.configs).forEach(config => {
    config.categoryGroups.forEach(group => {
      const normalized = cloneGroup(group)
      const existing = groupMap.get(normalized.id)
      if (existing) {
        groupMap.set(normalized.id, {
          ...existing,
          categories: [...new Set([...existing.categories, ...normalized.categories])],
        })
        return
      }
      groupMap.set(normalized.id, normalized)
    })
  })

  if (groupMap.size === 0) return { ...store, categoryGroups: cloneGroups(DEFAULT_GROUPS) }

  if (!groupMap.has('others')) groupMap.set('others', { id: 'others', name: 'Others', categories: [] })
  if (!groupMap.has('removed')) groupMap.set('removed', { id: 'removed', name: 'Remove from Budget', categories: [] })

  const others = groupMap.get('others')!
  const removed = groupMap.get('removed')!
  groupMap.delete('others')
  groupMap.delete('removed')

  const customCats = new Set<string>()
  groupMap.forEach(group => group.categories.forEach(category => customCats.add(category)))
  others.categories = others.categories.filter(category => !customCats.has(category))

  const removedCats = new Set(removed.categories)
  others.categories = others.categories.filter(category => !removedCats.has(category))

  return { ...store, categoryGroups: [...groupMap.values(), others, removed, DEFAULT_GROUPS[2]] }
}

export function getBudgetConfigData(store: BudgetStore): BudgetConfigData {
  return {
    version: 1,
    years: store.years,
    categoryGroups: normalizeGroups(store.categoryGroups || []),
  }
}

export function getGlobalCategoryGroups(store: BudgetStore): CategoryGroup[] {
  const groups = store.categoryGroups
  if (groups && groups.length > 0) return getExpenseGroups(groups)
  return getExpenseGroups(DEFAULT_GROUPS)
}

export function updateGlobalCategoryGroups(store: BudgetStore, groups: CategoryGroup[]): BudgetStore {
  return { ...store, categoryGroups: groups }
}

export function renameBudgetMonth(store: BudgetStore, oldKey: string, newKey: string): BudgetStore {
  if (oldKey === newKey) return store
  const csv = store.csvs[oldKey]
  if (!csv) return store
  const updated = { ...store, csvs: { ...store.csvs } }
  delete updated.csvs[oldKey]
  updated.csvs[newKey] = { ...csv, month: newKey }
  const newYear = parseInt(newKey.split('-')[0], 10)
  if (!updated.years.includes(newYear)) {
    updated.years = [...updated.years, newYear].sort()
  }
  return updated
}

export function createYear(store: BudgetStore, year: number): BudgetStore {
  if (store.years.includes(year)) return store
  return {
    ...store,
    years: [...store.years, year].sort(),
  }
}
