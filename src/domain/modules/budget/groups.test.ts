import { describe, it, expect } from 'vitest'
import {
  getBudgetConfigData,
  getGlobalCategoryGroups,
  updateGlobalCategoryGroups,
  createYear,
  renameBudgetMonth,
  getExpenseGroups,
  getIncomeGroups,
} from './groups'
import type { BudgetStore, CategoryGroup } from '../../../api/modules/budget'

const DEFAULT_EXPENSE_GROUPS: CategoryGroup[] = [
  { id: 'others', name: 'Others', categories: [] },
  { id: 'removed', name: 'Remove from Budget', categories: [] },
]

const DEFAULT_INCOME_GROUPS: CategoryGroup[] = [{ id: 'income-others', name: 'Others', categories: [], type: 'income' }]

const DEFAULT_GROUPS: CategoryGroup[] = [...DEFAULT_EXPENSE_GROUPS, ...DEFAULT_INCOME_GROUPS]

describe('getBudgetConfigData', () => {
  it('extracts config data from a store', () => {
    const store: BudgetStore = {
      csvs: {},
      configs: {},
      years: [2024],
      categoryGroups: [
        { id: 'others', name: 'Others', categories: ['Misc'] },
        { id: 'income-others', name: 'Others', categories: ['Salary'], type: 'income' },
      ],
    }
    const config = getBudgetConfigData(store)
    expect(config.version).toBe(1)
    expect(config.years).toEqual([2024])
    expect(config.categoryGroups[0].categories).toEqual(['Misc'])
    expect(config.categoryGroups.find(g => g.id === 'income-others')?.categories).toEqual(['Salary'])
  })

  it('normalizes duplicate categories and removes income categories from expense fallback groups', () => {
    const store: BudgetStore = {
      csvs: {},
      configs: {},
      years: [2024],
      categoryGroups: [
        { id: 'food', name: 'Food', categories: ['Groceries', 'Groceries'] },
        { id: 'others', name: 'Others', categories: ['Groceries', 'Bonus'] },
        { id: 'income-others', name: 'Others', categories: ['Bonus', 'Bonus'], type: 'income' },
      ],
    }

    const config = getBudgetConfigData(store)

    expect(config.categoryGroups.find(g => g.id === 'food')?.categories).toEqual(['Groceries'])
    expect(config.categoryGroups.find(g => g.id === 'others')?.categories).toEqual([])
    expect(config.categoryGroups.find(g => g.id === 'income-others')?.categories).toEqual(['Bonus'])
  })

  it('falls back to DEFAULT_GROUPS when store has no categoryGroups', () => {
    const store: BudgetStore = {
      csvs: {},
      configs: {},
      years: [2025],
      categoryGroups: undefined as unknown as CategoryGroup[],
    }
    const config = getBudgetConfigData(store)
    expect(config.categoryGroups).toHaveLength(3)
    expect(config.years).toEqual([2025])
  })
})

describe('getGlobalCategoryGroups', () => {
  it('returns groups from store when present', () => {
    const store: BudgetStore = {
      csvs: {},
      configs: {},
      years: [],
      categoryGroups: [
        { id: 'food', name: 'Food', categories: [] },
        { id: 'removed', name: 'Remove from Budget', categories: [] },
      ],
    }
    const groups = getGlobalCategoryGroups(store)
    expect(groups.find(g => g.id === 'food')).toBeTruthy()
    expect(groups.find(g => g.id === 'removed')).toBeTruthy()
  })

  it('ensures removed group exists', () => {
    const store: BudgetStore = {
      csvs: {},
      configs: {},
      years: [],
      categoryGroups: [{ id: 'food', name: 'Food', categories: [] }],
    }
    const groups = getGlobalCategoryGroups(store)
    expect(groups.find(g => g.id === 'removed')).toBeTruthy()
  })

  it('returns default groups when store has no groups', () => {
    const store: BudgetStore = { csvs: {}, configs: {}, years: [] }
    const groups = getGlobalCategoryGroups(store)
    expect(groups).toEqual(DEFAULT_EXPENSE_GROUPS)
  })

  it('appends removed group when missing from store groups', () => {
    const store: BudgetStore = {
      csvs: {},
      configs: {},
      years: [],
      categoryGroups: [{ id: 'others', name: 'Others', categories: [] }],
    }
    const groups = getGlobalCategoryGroups(store)
    expect(groups.find(g => g.id === 'removed')).toBeDefined()
  })
})

describe('group helpers', () => {
  it('returns expense groups without income entries and restores missing defaults', () => {
    const groups = getExpenseGroups([
      { id: 'food', name: 'Food', categories: ['Groceries'] },
      { id: 'paychecks', name: 'Paychecks', categories: ['Salary'], type: 'income' },
    ])

    expect(groups).toEqual([
      { id: 'food', name: 'Food', categories: ['Groceries'] },
      { id: 'others', name: 'Others', categories: [] },
      { id: 'removed', name: 'Remove from Budget', categories: [] },
    ])
  })

  it('returns income groups for explicit income entries and the income fallback id', () => {
    const groups = getIncomeGroups([
      { id: 'paychecks', name: 'Paychecks', categories: ['Salary'], type: 'income' },
      { id: 'income-others', name: 'Others', categories: ['Bonus'] },
      { id: 'food', name: 'Food', categories: ['Groceries'] },
    ])

    expect(groups).toEqual([
      { id: 'paychecks', name: 'Paychecks', categories: ['Salary'], type: 'income' },
      { id: 'income-others', name: 'Others', categories: ['Bonus'], type: 'income' },
    ])
  })
})

describe('updateGlobalCategoryGroups', () => {
  it('returns updated store with new groups', () => {
    const store: BudgetStore = { csvs: {}, configs: {}, years: [], categoryGroups: DEFAULT_GROUPS }
    const newGroups = [{ id: 'rent', name: 'Rent', categories: ['Housing'] }]
    const updated = updateGlobalCategoryGroups(store, newGroups)
    expect(updated.categoryGroups).toBe(newGroups)
    expect(updated.csvs).toBe(store.csvs)
  })
})

describe('renameBudgetMonth', () => {
  it('moves CSV from old key to new key', () => {
    const store: BudgetStore = {
      csvs: { '2025-05': { month: '2025-05', csv: 'data', uploadedAt: '' } },
      configs: {},
      years: [2025],
      categoryGroups: DEFAULT_GROUPS,
    }
    const result = renameBudgetMonth(store, '2025-05', '2025-04')
    expect(result.csvs['2025-04']).toBeTruthy()
    expect(result.csvs['2025-04'].month).toBe('2025-04')
    expect(result.csvs['2025-04'].csv).toBe('data')
    expect(result.csvs['2025-05']).toBeUndefined()
  })

  it('returns same store when oldKey === newKey', () => {
    const store: BudgetStore = {
      csvs: { '2025-05': { month: '2025-05', csv: 'data', uploadedAt: '' } },
      configs: {},
      years: [2025],
      categoryGroups: DEFAULT_GROUPS,
    }
    const result = renameBudgetMonth(store, '2025-05', '2025-05')
    expect(result).toBe(store)
  })

  it('returns same store when oldKey does not exist', () => {
    const store: BudgetStore = { csvs: {}, configs: {}, years: [], categoryGroups: DEFAULT_GROUPS }
    const result = renameBudgetMonth(store, '2025-05', '2025-04')
    expect(result).toBe(store)
  })

  it('adds new year when moving to a different year', () => {
    const store: BudgetStore = {
      csvs: { '2025-05': { month: '2025-05', csv: 'data', uploadedAt: '' } },
      configs: {},
      years: [2025],
      categoryGroups: DEFAULT_GROUPS,
    }
    const result = renameBudgetMonth(store, '2025-05', '2024-12')
    expect(result.years).toContain(2024)
    expect(result.years).toContain(2025)
    expect(result.years).toEqual([2024, 2025])
  })
})

describe('createYear', () => {
  it('adds a new year', () => {
    const store: BudgetStore = { csvs: {}, configs: {}, years: [2024], categoryGroups: DEFAULT_GROUPS }
    const result = createYear(store, 2025)
    expect(result.years).toContain(2025)
  })

  it('returns same store if year already exists', () => {
    const store: BudgetStore = { csvs: {}, configs: {}, years: [2024], categoryGroups: DEFAULT_GROUPS }
    const result = createYear(store, 2024)
    expect(result).toBe(store)
  })
})
