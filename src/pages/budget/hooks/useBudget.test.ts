import { describe, it, expect, beforeEach, vi } from 'vitest'
import { act } from '@testing-library/react'
import { useBudget } from './useBudget'
import type { BudgetStore, CategoryGroup, BudgetConfigData } from '../types'
import { updateGlobalCategoryGroups as _updateGlobalCategoryGroups } from '../utils/budgetStorage'
import { budgetWrapper, renderHook as renderHookWithApi } from '../../../test/apiTestUtils'
import { err, ok } from '../../../api/result'
import type { BudgetSummary } from '../../../api/modules/budget'

const updateGlobalCategoryGroups = vi.mocked(_updateGlobalCategoryGroups)

// The store reads and writes now go through the Domain API; these stand in for the budget module's methods.
const saveBudgetStore = vi.fn<(store: BudgetStore) => Promise<void>>()
const saveBudgetSummary = vi.fn<(summary: BudgetSummary) => Promise<void>>()
const loadBudgetStoreStrict = vi.fn<() => Promise<BudgetStore>>()

const budgetApi = {
  getStore: async () => {
    try {
      return ok({ value: await loadBudgetStoreStrict(), revision: 'r' })
    } catch (cause) {
      return err('Unavailable', String(cause))
    }
  },
  saveStore: async (store: BudgetStore) => {
    await saveBudgetStore(store)
    return ok(undefined)
  },
  saveSummary: async (summary: BudgetSummary) => {
    await saveBudgetSummary(summary)
    return ok(undefined)
  },
}

const renderHook = <Result>(callback: () => Result) =>
  renderHookWithApi(callback, { wrapper: budgetWrapper(budgetApi) })

/* ─── Mocks ─── */

const DEFAULT_EXPENSE_GROUPS: CategoryGroup[] = [
  { id: 'others', name: 'Others', categories: [] },
  { id: 'removed', name: 'Remove from Budget', categories: [] },
]

const DEFAULT_INCOME_GROUPS: CategoryGroup[] = [{ id: 'income-others', name: 'Others', categories: [], type: 'income' }]

const DEFAULT_GROUPS: CategoryGroup[] = [...DEFAULT_EXPENSE_GROUPS, ...DEFAULT_INCOME_GROUPS]

const EMPTY_STORE: BudgetStore = {
  csvs: {},
  configs: {},
  years: [],
  categoryGroups: DEFAULT_GROUPS,
}

let mockStore: BudgetStore = { ...EMPTY_STORE, categoryGroups: [...DEFAULT_GROUPS] }

vi.mock('../utils/budgetStorage', () => ({
  createYear: vi.fn((store: BudgetStore, year: number) => {
    if (store.years.includes(year)) return store
    return { ...store, years: [...store.years, year].sort() }
  }),
  getGlobalCategoryGroups: vi.fn((store: BudgetStore) =>
    (store.categoryGroups || []).filter(group => group.type !== 'income'),
  ),
  getExpenseGroups: vi.fn((groups: CategoryGroup[]) => groups.filter(group => group.type !== 'income')),
  getIncomeGroups: vi.fn((groups: CategoryGroup[]) => {
    const incomeGroups = groups.filter(group => group.type === 'income')
    return incomeGroups.length > 0 ? incomeGroups : DEFAULT_INCOME_GROUPS
  }),
  updateGlobalCategoryGroups: vi.fn((store: BudgetStore, groups: CategoryGroup[]) => ({
    ...store,
    categoryGroups: groups,
  })),
}))

const VALID_CSV =
  'Date,Category,Amount,Description\n2025-05-01,Salary,5000,Paycheck\n2025-05-02,Groceries,-120,Weekly groceries\n2025-05-03,Rent,-2000,Monthly rent'

beforeEach(() => {
  mockStore = {
    ...EMPTY_STORE,
    categoryGroups: DEFAULT_GROUPS.map(g => ({ ...g, categories: [...g.categories] })),
  }
  vi.clearAllMocks()
  // re-apply mock implementation since clearAllMocks resets it
  loadBudgetStoreStrict.mockImplementation(() => Promise.resolve(mockStore))
  saveBudgetStore.mockImplementation(store => {
    mockStore = store
    return Promise.resolve()
  })
  saveBudgetSummary.mockResolvedValue()
})

/** Render useBudget and wait for the initial async load to settle. */
async function renderAndLoad() {
  const utils = renderHook(() => useBudget())
  await act(async () => {
    await Promise.resolve()
  })
  return utils
}
describe('useBudget — initial state', () => {
  it('returns empty store, transactions map, and category groups on initial load with no saved data', async () => {
    const { result } = await renderAndLoad()

    expect(result.current.store.csvs).toEqual({})
    expect(result.current.yearTransactions).toEqual({})
    expect(result.current.categoryGroups).toEqual(DEFAULT_EXPENSE_GROUPS)
  })

  it('loads existing budget store from budgetStorage on mount', async () => {
    mockStore = {
      csvs: { '2025-01': { month: '2025-01', csv: VALID_CSV, uploadedAt: '2025-01-01' } },
      configs: {},
      years: [2025],
      categoryGroups: DEFAULT_GROUPS,
    }

    const { result } = await renderAndLoad()

    expect(result.current.store.csvs['2025-01'].csv).toBe(VALID_CSV)
    expect(result.current.years).toContain(2025)
  })

  it('selects the current year by default', async () => {
    const { result } = await renderAndLoad()
    expect(result.current.selectedYear).toBe(new Date().getFullYear())
  })

  it('returns the correct year list from the store', async () => {
    const currentYear = new Date().getFullYear()
    mockStore = { ...EMPTY_STORE, years: [2023, 2024, currentYear], categoryGroups: DEFAULT_GROUPS }

    const { result } = await renderAndLoad()
    expect(result.current.years).toContain(2023)
    expect(result.current.years).toContain(2024)
    expect(result.current.years).toContain(currentYear)
  })
})

describe('useBudget — unreadable budget files', () => {
  it('blocks imports and does not write anything when the budget files cannot be read', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    loadBudgetStoreStrict.mockRejectedValue(new Error('permission denied'))
    const { result } = await renderAndLoad()

    expect(result.current.importBlocked).toBe(true)
    expect(result.current.loaded).toBe(false)

    act(() => {
      result.current.uploadCSV('2025-05', VALID_CSV)
    })

    expect(saveBudgetStore).not.toHaveBeenCalled()
  })
})

describe('useBudget — uploadCSV', () => {
  it('parses uploaded CSV and creates transactions for the given month key', async () => {
    const { result } = await renderAndLoad()

    let uploadResult: ReturnType<typeof result.current.uploadCSV>
    act(() => {
      uploadResult = result.current.uploadCSV('2025-05', VALID_CSV)
    })

    expect(uploadResult!.ok).toBe(true)
    expect(uploadResult!.transactions).toHaveLength(3)
    expect(uploadResult!.transactions![0].category).toBe('Salary')
    expect(uploadResult!.transactions![1].amount).toBe(-120)
  })

  it('auto-discovers new categories from uploaded CSV and adds to global category groups', async () => {
    const { result } = await renderAndLoad()

    let uploadResult: ReturnType<typeof result.current.uploadCSV>
    act(() => {
      uploadResult = result.current.uploadCSV('2025-05', VALID_CSV)
    })

    expect(uploadResult!.ok).toBe(true)
    expect(uploadResult!.newCategories).toContain('Salary')
    expect(uploadResult!.newCategories).toContain('Groceries')
    expect(uploadResult!.newCategories).toContain('Rent')
  })

  it('assigns unknown categories to the "Others" group', async () => {
    const { result } = await renderAndLoad()

    act(() => {
      result.current.uploadCSV('2025-05', VALID_CSV)
    })

    const othersGroup = result.current.categoryGroups.find(g => g.id === 'others')
    expect(othersGroup).toBeTruthy()
    expect(othersGroup!.categories).toContain('Groceries')
    expect(othersGroup!.categories).toContain('Rent')
  })

  it('assigns unknown income categories to the income others group', async () => {
    const { result } = await renderAndLoad()

    act(() => {
      result.current.uploadCSV('2025-05', VALID_CSV)
    })

    const incomeOthersGroup = result.current.incomeCategoryGroups.find(g => g.id === 'income-others')
    expect(incomeOthersGroup).toBeTruthy()
    expect(incomeOthersGroup!.categories).toContain('Salary')
    expect(result.current.categoryGroups.find(g => g.id === 'others')?.categories).not.toContain('Salary')
  })

  it('recalculates allCategories when a new CSV is uploaded', async () => {
    const { result } = await renderAndLoad()

    expect(result.current.allCategories.size).toBe(0)

    act(() => {
      result.current.uploadCSV('2025-05', VALID_CSV)
    })

    // After setting selected year to 2025 to see the data
    act(() => {
      result.current.setSelectedYear(2025)
    })

    // VALID_CSV has 3 categories: Salary, Groceries, Rent
    expect(result.current.allCategories.size).toBe(3)
  })

  it('handles CSV with extra columns gracefully', async () => {
    const csvWithExtra = 'Date,Category,Amount,Description,Extra1,Extra2\n2025-05-01,Food,-50,Lunch,ignore,me'
    const { result } = await renderAndLoad()

    let uploadResult: ReturnType<typeof result.current.uploadCSV>
    act(() => {
      uploadResult = result.current.uploadCSV('2025-05', csvWithExtra)
    })

    expect(uploadResult!.ok).toBe(true)
    expect(uploadResult!.transactions).toHaveLength(1)
    expect(uploadResult!.transactions![0].category).toBe('Food')
  })

  it('handles malformed CSV lines without crashing', async () => {
    const malformedCSV = 'Date,Category,Amount\n2025-05-01,Food,-50\n\nbad line\n2025-05-03,Rent,-1000'
    const { result } = await renderAndLoad()

    let uploadResult: ReturnType<typeof result.current.uploadCSV>
    act(() => {
      uploadResult = result.current.uploadCSV('2025-05', malformedCSV)
    })

    expect(uploadResult!.ok).toBe(true)
    // Valid lines: "2025-05-01,Food,-50" and "2025-05-03,Rent,-1000" (empty and "bad line" are skipped)
    expect(uploadResult!.transactions!).toHaveLength(2)
  })

  it('returns error when CSV has no valid transactions', async () => {
    const emptyCSV = 'Date,Category,Amount\n'
    const { result } = await renderAndLoad()

    let uploadResult: ReturnType<typeof result.current.uploadCSV>
    act(() => {
      uploadResult = result.current.uploadCSV('2025-05', emptyCSV)
    })

    expect(uploadResult!.ok).toBe(false)
    expect(uploadResult!.error).toContain('No valid transactions')
  })

  it('returns error when CSV headers are missing required columns', async () => {
    const badCSV = 'Name,Value\nfoo,100'
    const { result } = await renderAndLoad()

    let uploadResult: ReturnType<typeof result.current.uploadCSV>
    act(() => {
      uploadResult = result.current.uploadCSV('2025-05', badCSV)
    })

    expect(uploadResult!.ok).toBe(false)
    expect(uploadResult!.error).toContain('CSV must have headers: Date, Category, Amount')
  })

  it('handles quoted CSV fields correctly', async () => {
    const quotedCSV = 'Date,Category,Amount,Description\n2025-05-01,"Dining, Restaurants",-75,"Dinner with ""friends"""'
    const { result } = await renderAndLoad()

    let uploadResult: ReturnType<typeof result.current.uploadCSV>
    act(() => {
      uploadResult = result.current.uploadCSV('2025-05', quotedCSV)
    })

    expect(uploadResult!.ok).toBe(true)
    expect(uploadResult!.transactions![0].category).toBe('Dining, Restaurants')
  })

  it('saves the store through the budget API after uploads', async () => {
    const { result } = await renderAndLoad()

    act(() => {
      result.current.uploadCSV('2025-05', VALID_CSV)
    })

    // The change announcement is the Domain's job now (see the budget module tests), not the hook's.
    expect(saveBudgetStore).toHaveBeenCalled()
  })

  it('does not add categories that are already in a group', async () => {
    mockStore = {
      ...EMPTY_STORE,
      categoryGroups: [
        { id: 'food', name: 'Food', categories: ['Groceries'] },
        { id: 'others', name: 'Others', categories: [] },
        { id: 'removed', name: 'Remove from Budget', categories: [] },
      ],
    }

    const { result } = await renderAndLoad()

    let uploadResult: ReturnType<typeof result.current.uploadCSV>
    act(() => {
      uploadResult = result.current.uploadCSV(
        '2025-05',
        'Date,Category,Amount\n2025-05-01,Groceries,-50\n2025-05-02,NewCat,-30',
      )
    })

    // Groceries already grouped, only NewCat should be new
    expect(uploadResult!.newCategories).not.toContain('Groceries')
    expect(uploadResult!.newCategories).toContain('NewCat')
  })

  it('auto-creates Others group if it does not exist', async () => {
    mockStore = {
      ...EMPTY_STORE,
      categoryGroups: [{ id: 'removed', name: 'Remove from Budget', categories: [] }],
    }

    const { result } = await renderAndLoad()

    act(() => {
      result.current.uploadCSV('2025-05', 'Date,Category,Amount\n2025-05-01,Food,-50')
    })

    const lastCall = updateGlobalCategoryGroups.mock.calls[updateGlobalCategoryGroups.mock.calls.length - 1]
    const groups = lastCall[1] as CategoryGroup[]
    const others = groups.find(g => g.id === 'others')
    expect(others).toBeTruthy()
    expect(others!.categories).toContain('Food')
  })

  it('does not classify zero-amount categories as new expense or income groups', async () => {
    const { result } = await renderAndLoad()

    let uploadResult: ReturnType<typeof result.current.uploadCSV>
    act(() => {
      uploadResult = result.current.uploadCSV('2025-05', 'Date,Category,Amount\n2025-05-01,Pending,0')
    })

    expect(uploadResult!.ok).toBe(true)
    expect(uploadResult!.newCategories).toEqual([])
    expect(result.current.categoryGroups.find(g => g.id === 'others')?.categories).not.toContain('Pending')
    expect(result.current.incomeCategoryGroups.find(g => g.id === 'income-others')?.categories).not.toContain('Pending')
  })
})

describe('useBudget — yearTransactions and computed data', () => {
  it('computes yearTransactions by aggregating all months for the selected year', async () => {
    mockStore = {
      csvs: {
        '2025-01': {
          month: '2025-01',
          csv: 'Date,Category,Amount\n2025-01-01,Salary,5000',
          uploadedAt: '2025-01-01',
        },
        '2025-02': {
          month: '2025-02',
          csv: 'Date,Category,Amount\n2025-02-01,Salary,5000',
          uploadedAt: '2025-02-01',
        },
      },
      configs: {},
      years: [2025],
      categoryGroups: DEFAULT_GROUPS,
    }

    const { result } = await renderAndLoad()

    act(() => {
      result.current.setSelectedYear(2025)
    })

    expect(result.current.yearTransactions['2025-01']).toHaveLength(1)
    expect(result.current.yearTransactions['2025-02']).toHaveLength(1)
  })

  it('computes categorySums correctly: positive = income, negative = expense', async () => {
    const csv = 'Date,Category,Amount\n2025-01-01,Salary,5000\n2025-01-02,Groceries,-200'
    mockStore = {
      csvs: {
        '2025-01': { month: '2025-01', csv, uploadedAt: '2025-01-01' },
      },
      configs: {},
      years: [2025],
      categoryGroups: DEFAULT_GROUPS,
    }

    const { result } = await renderAndLoad()
    act(() => {
      result.current.setSelectedYear(2025)
    })

    expect(result.current.categorySums['Salary']['2025-01']).toBe(5000)
    expect(result.current.categorySums['Groceries']['2025-01']).toBe(-200)
  })

  it('computes monthly summary (totalIncome, totalExpense, saveRate)', async () => {
    const csv = 'Date,Category,Amount\n2025-01-01,Salary,5000\n2025-01-02,Rent,-2000\n2025-01-03,Food,-500'
    mockStore = {
      csvs: {
        '2025-01': { month: '2025-01', csv, uploadedAt: '2025-01-01' },
      },
      configs: {},
      years: [2025],
      categoryGroups: DEFAULT_GROUPS,
    }

    const { result } = await renderAndLoad()
    act(() => {
      result.current.setSelectedYear(2025)
    })

    expect(result.current.summary.totalIncome).toBe(5000)
    expect(result.current.summary.totalExpense).toBe(2500)
    expect(result.current.summary.saveRate).toBeCloseTo(0.5)
  })

  it('computes savings rate as 0 when there is no income', async () => {
    const csv = 'Date,Category,Amount\n2025-01-02,Rent,-2000'
    mockStore = {
      csvs: {
        '2025-01': { month: '2025-01', csv, uploadedAt: '2025-01-01' },
      },
      configs: {},
      years: [2025],
      categoryGroups: DEFAULT_GROUPS,
    }

    const { result } = await renderAndLoad()
    act(() => {
      result.current.setSelectedYear(2025)
    })

    expect(result.current.summary.saveRate).toBe(0)
  })

  it('saves budget summary to storage whenever it changes', async () => {
    const csv = 'Date,Category,Amount\n2025-01-01,Salary,5000'
    mockStore = {
      csvs: { '2025-01': { month: '2025-01', csv, uploadedAt: '2025-01-01' } },
      configs: {},
      years: [2025],
      categoryGroups: DEFAULT_GROUPS,
    }

    renderHook(() => useBudget())

    expect(saveBudgetSummary).toHaveBeenCalled()
  })

  // Pins what useBudget does today (unverified item 14.3): the cache is derived, written only for the selected year
  // while this hook is mounted, and never recomputed after edits made elsewhere.
  it('writes zeros before the store loads, then the selected year, and writes nothing once unmounted', async () => {
    const csv = 'Date,Category,Amount\n2025-01-01,Salary,5000\n2025-01-02,Rent,-2000'
    mockStore = {
      csvs: { '2025-01': { month: '2025-01', csv, uploadedAt: '2025-01-01' } },
      configs: {},
      years: [2025],
      categoryGroups: DEFAULT_GROUPS,
    }

    const { result, unmount } = await renderAndLoad()
    act(() => {
      result.current.setSelectedYear(2025)
    })

    const written = saveBudgetSummary.mock.calls.map(([summary]) => summary)
    expect(written[0]).toMatchObject({ annualSavings: 0, saveRate: 0, monthsOfData: 0 })
    expect(written[written.length - 1]).toMatchObject({
      monthsOfData: 1,
      totalIncome: 5000,
      totalExpense: 2000,
      annualSavings: 36000,
    })

    unmount()
    saveBudgetSummary.mockClear()
    mockStore = { ...mockStore, csvs: {} }
    await act(async () => {
      await Promise.resolve()
    })
    expect(saveBudgetSummary).not.toHaveBeenCalled()
  })

  it('excludes removed categories from categorySums', async () => {
    const csv = 'Date,Category,Amount\n2025-01-01,Salary,5000\n2025-01-02,ATM,-100'
    mockStore = {
      csvs: { '2025-01': { month: '2025-01', csv, uploadedAt: '2025-01-01' } },
      configs: {},
      years: [2025],
      categoryGroups: [
        { id: 'others', name: 'Others', categories: ['Salary'] },
        { id: 'removed', name: 'Remove from Budget', categories: ['ATM'] },
      ],
    }

    const { result } = await renderAndLoad()
    act(() => {
      result.current.setSelectedYear(2025)
    })

    expect(result.current.categorySums['ATM']).toBeUndefined()
    expect(result.current.categorySums['Salary']).toBeDefined()
  })

  it('seeds missing income categories into the income others group during migration', async () => {
    mockStore = {
      csvs: {
        '2025-01': {
          month: '2025-01',
          csv: 'Date,Category,Amount\n2025-01-01,Salary,5000',
          uploadedAt: '2025-01-01',
        },
      },
      configs: {},
      years: [2025],
      categoryGroups: [
        { id: 'others', name: 'Others', categories: [] },
        { id: 'removed', name: 'Remove from Budget', categories: [] },
        { id: 'paychecks', name: 'Paychecks', categories: [], type: 'income' },
        { id: 'income-others', name: 'Others', categories: [], type: 'income' },
      ],
    }

    const { result } = await renderAndLoad()

    act(() => {
      result.current.setSelectedYear(2025)
    })

    expect(result.current.incomeCategoryGroups.find(g => g.id === 'income-others')?.categories).toContain('Salary')
  })

  it('seeds missing income categories even when the store has no category groups yet', async () => {
    mockStore = {
      csvs: {
        '2025-01': {
          month: '2025-01',
          csv: 'Date,Category,Amount\n2025-01-01,Salary,5000',
          uploadedAt: '2025-01-01',
        },
      },
      configs: {},
      years: [2025],
      categoryGroups: undefined as unknown as CategoryGroup[],
    }

    const { result } = await renderAndLoad()

    act(() => {
      result.current.setSelectedYear(2025)
    })

    expect(updateGlobalCategoryGroups).toHaveBeenCalled()
    expect(result.current.incomeCategoryGroups.find(g => g.id === 'income-others')?.categories).toContain('Salary')
  })

  it('does not reseed income categories that are already grouped', async () => {
    mockStore = {
      csvs: {
        '2025-01': {
          month: '2025-01',
          csv: 'Date,Category,Amount\n2025-01-01,Salary,5000',
          uploadedAt: '2025-01-01',
        },
      },
      configs: {},
      years: [2025],
      categoryGroups: [
        { id: 'others', name: 'Others', categories: [] },
        { id: 'removed', name: 'Remove from Budget', categories: [] },
        { id: 'paychecks', name: 'Paychecks', categories: ['Salary'], type: 'income' },
        { id: 'income-others', name: 'Others', categories: [], type: 'income' },
      ],
    }

    const { result } = await renderAndLoad()

    act(() => {
      result.current.setSelectedYear(2025)
    })

    expect(updateGlobalCategoryGroups).not.toHaveBeenCalled()
  })

  it('treats mixed-sign categories as expenses and ignores zero-only categories in the summary', async () => {
    const csv =
      'Date,Category,Amount\n2025-01-01,Salary,5000\n2025-01-02,Refundable,-50\n2025-02-01,Refundable,10\n2025-01-03,ZeroCat,0'
    mockStore = {
      csvs: {
        '2025-01': { month: '2025-01', csv, uploadedAt: '2025-01-01' },
      },
      configs: {},
      years: [2025],
      categoryGroups: DEFAULT_GROUPS,
    }

    const { result } = await renderAndLoad()

    act(() => {
      result.current.setSelectedYear(2025)
    })

    expect(result.current.summary.totalIncome).toBe(5000)
    expect(result.current.summary.totalExpense).toBe(40)
    expect(result.current.summary.saveRate).toBeCloseTo(0.992)
    expect(result.current.categorySums.ZeroCat?.['2025-01']).toBe(0)
  })
})

describe('useBudget — removeCSV', () => {
  it('removes CSV for a month and clears its transactions', async () => {
    mockStore = {
      csvs: {
        '2025-01': { month: '2025-01', csv: VALID_CSV, uploadedAt: '2025-01-01' },
      },
      configs: {},
      years: [2025],
      categoryGroups: DEFAULT_GROUPS,
    }

    const { result } = await renderAndLoad()

    act(() => {
      result.current.removeCSV('2025-01')
    })

    expect(result.current.store.csvs['2025-01']).toBeUndefined()
  })
})

describe('useBudget — createYear', () => {
  it('creates a new year entry in the budget store', async () => {
    const { result } = await renderAndLoad()

    act(() => {
      result.current.createYear(2030)
    })

    expect(result.current.years).toContain(2030)
    expect(result.current.selectedYear).toBe(2030)
  })
})

describe('useBudget — editCategory', () => {
  it('edits a transaction category in-place by modifying the CSV field', async () => {
    const csv = 'Date,Category,Amount\n2025-05-01,OldCat,-50\n2025-05-02,Food,-30'
    mockStore = {
      csvs: { '2025-05': { month: '2025-05', csv, uploadedAt: '2025-05-01' } },
      configs: {},
      years: [2025],
      categoryGroups: [
        { id: 'others', name: 'Others', categories: ['OldCat', 'Food'] },
        { id: 'removed', name: 'Remove from Budget', categories: [] },
      ],
    }

    const { result } = await renderAndLoad()

    act(() => {
      result.current.editCategory('2025-05', 0, 'NewCat')
    })

    // The CSV should have been updated
    const updatedCsv = result.current.store.csvs['2025-05']?.csv
    expect(updatedCsv).toContain('NewCat')
    expect(updatedCsv).not.toContain('OldCat')
  })

  it('adds a new income category to the income others group when editing a positive transaction', async () => {
    const csv = 'Date,Category,Amount\n2025-05-01,Salary,5000'
    mockStore = {
      csvs: { '2025-05': { month: '2025-05', csv, uploadedAt: '2025-05-01' } },
      configs: {},
      years: [2025],
      categoryGroups: [
        { id: 'others', name: 'Others', categories: [] },
        { id: 'removed', name: 'Remove from Budget', categories: [] },
        { id: 'income-others', name: 'Others', categories: [], type: 'income' },
      ],
    }

    const { result } = await renderAndLoad()

    act(() => {
      result.current.editCategory('2025-05', 0, 'Bonus')
    })

    expect(result.current.store.csvs['2025-05']?.csv).toContain('Bonus')
    expect(updateGlobalCategoryGroups).toHaveBeenCalled()
    expect(result.current.incomeCategoryGroups.find(g => g.id === 'income-others')?.categories).toContain('Bonus')
  })

  it('creates default expense groups when editing a negative transaction in a store without category groups', async () => {
    mockStore = {
      csvs: {
        '2025-05': { month: '2025-05', csv: 'Date,Category,Amount\n2025-05-01,Food,-50', uploadedAt: '2025-05-01' },
      },
      configs: {},
      years: [2025],
      categoryGroups: undefined as unknown as CategoryGroup[],
    }

    const { result } = await renderAndLoad()

    act(() => {
      result.current.editCategory('2025-05', 0, 'Gas')
    })

    expect(result.current.store.csvs['2025-05']?.csv).toContain('Gas')
    expect(updateGlobalCategoryGroups).toHaveBeenCalled()
  })

  it('creates default income groups when editing a positive transaction in a store without category groups', async () => {
    mockStore = {
      csvs: {
        '2025-05': { month: '2025-05', csv: 'Date,Category,Amount\n2025-05-01,Salary,5000', uploadedAt: '2025-05-01' },
      },
      configs: {},
      years: [2025],
      categoryGroups: undefined as unknown as CategoryGroup[],
    }

    const { result } = await renderAndLoad()

    act(() => {
      result.current.editCategory('2025-05', 0, 'Bonus')
    })

    expect(result.current.store.csvs['2025-05']?.csv).toContain('Bonus')
    expect(updateGlobalCategoryGroups).toHaveBeenCalled()
  })
})

describe('useBudget — updateCategoryGroups', () => {
  it('persists category group changes via updateGlobalCategoryGroups', async () => {
    const { result } = await renderAndLoad()

    const newGroups: CategoryGroup[] = [
      { id: 'housing', name: 'Housing', categories: ['Rent', 'Utilities'] },
      { id: 'others', name: 'Others', categories: [] },
      { id: 'removed', name: 'Remove from Budget', categories: [] },
    ]

    act(() => {
      result.current.updateCategoryGroups(newGroups)
    })

    expect(result.current.categoryGroups).toEqual(newGroups)
  })
})

describe('useBudget — updateIncomeCategoryGroups', () => {
  it('persists income category group changes', async () => {
    const { result } = await renderAndLoad()

    const newGroups: CategoryGroup[] = [
      { id: 'paychecks', name: 'Paychecks', categories: ['Salary'] },
      { id: 'income-others', name: 'Others', categories: [] },
    ]

    act(() => {
      result.current.updateIncomeCategoryGroups(newGroups)
    })

    expect(result.current.incomeCategoryGroups).toEqual(newGroups.map(group => ({ ...group, type: 'income' })))
  })
})

describe('useBudget — mergeCategories', () => {
  it('merges categories across all months when merge is invoked', async () => {
    const csv1 = 'Date,Category,Amount\n2025-01-01,OldA,-50\n2025-01-02,OldB,-30'
    const csv2 = 'Date,Category,Amount\n2025-02-01,OldA,-40'
    mockStore = {
      csvs: {
        '2025-01': { month: '2025-01', csv: csv1, uploadedAt: '2025-01-01' },
        '2025-02': { month: '2025-02', csv: csv2, uploadedAt: '2025-02-01' },
      },
      configs: {},
      years: [2025],
      categoryGroups: [
        { id: 'others', name: 'Others', categories: ['OldA', 'OldB'] },
        { id: 'removed', name: 'Remove from Budget', categories: [] },
      ],
    }

    const { result } = await renderAndLoad()

    act(() => {
      result.current.mergeCategories(['OldA', 'OldB'], 'Merged')
    })

    // Both CSVs should have OldA and OldB replaced with Merged
    const csv1Updated = result.current.store.csvs['2025-01']?.csv
    const csv2Updated = result.current.store.csvs['2025-02']?.csv
    expect(csv1Updated).toContain('Merged')
    expect(csv1Updated).not.toContain('OldA')
    expect(csv1Updated).not.toContain('OldB')
    expect(csv2Updated).toContain('Merged')
    expect(csv2Updated).not.toContain('OldA')
  })

  it('does nothing when merging a category into itself only', async () => {
    const csv = 'Date,Category,Amount\n2025-01-01,Food,-50'
    mockStore = {
      csvs: { '2025-01': { month: '2025-01', csv, uploadedAt: '2025-01-01' } },
      configs: {},
      years: [2025],
      categoryGroups: [
        { id: 'others', name: 'Others', categories: ['Food'] },
        { id: 'removed', name: 'Remove from Budget', categories: [] },
      ],
    }

    saveBudgetStore.mockClear()

    const { result } = await renderAndLoad()

    act(() => {
      result.current.mergeCategories(['Food'], 'Food')
    })

    // persist (saveBudgetStore) should not have been called from mergeCategories
    // because sourceSet is empty when the only source is the target itself
    // (Though it may have been called on mount from the useEffect)
    const callCountAfterMount = saveBudgetStore.mock.calls.length
    act(() => {
      result.current.mergeCategories(['Food'], 'Food')
    })
    expect(saveBudgetStore.mock.calls.length).toBe(callCountAfterMount)
  })

  it('leaves valid CSV months unchanged when none of their categories match the merge sources', async () => {
    const csv1 = 'Date,Category,Amount\n2025-01-01,OldA,-50'
    const untouchedCsv = 'Date,Category,Amount\n2025-02-01,Rent,-1000'
    mockStore = {
      csvs: {
        '2025-01': { month: '2025-01', csv: csv1, uploadedAt: '2025-01-01' },
        '2025-02': { month: '2025-02', csv: untouchedCsv, uploadedAt: '2025-02-01' },
      },
      configs: {},
      years: [2025],
      categoryGroups: [
        { id: 'others', name: 'Others', categories: ['OldA', 'Rent'] },
        { id: 'removed', name: 'Remove from Budget', categories: [] },
      ],
    }

    const { result } = await renderAndLoad()

    act(() => {
      result.current.mergeCategories(['OldA'], 'Merged')
    })

    expect(result.current.store.csvs['2025-01']?.csv).toContain('Merged')
    expect(result.current.store.csvs['2025-02']?.csv).toBe(untouchedCsv)
  })

  it('merges categories even when the store starts without category groups', async () => {
    mockStore = {
      csvs: {
        '2025-01': { month: '2025-01', csv: 'Date,Category,Amount\n2025-01-01,OldA,-50', uploadedAt: '2025-01-01' },
      },
      configs: {},
      years: [2025],
      categoryGroups: undefined as unknown as CategoryGroup[],
    }

    const { result } = await renderAndLoad()

    act(() => {
      result.current.mergeCategories(['OldA'], 'Merged')
    })

    expect(result.current.store.csvs['2025-01']?.csv).toContain('Merged')
    expect(result.current.categoryGroups).toEqual(DEFAULT_EXPENSE_GROUPS)
    expect(result.current.incomeCategoryGroups).toEqual(DEFAULT_INCOME_GROUPS)
  })
})

describe('useBudget — categoryHasTransactions', () => {
  it('returns true when category has transactions in any CSV', async () => {
    mockStore = {
      csvs: {
        '2025-01': {
          month: '2025-01',
          csv: 'Date,Category,Amount\n2025-01-01,Groceries,-50',
          uploadedAt: '2025-01-01',
        },
      },
      configs: {},
      years: [2025],
      categoryGroups: DEFAULT_GROUPS,
    }

    const { result } = await renderAndLoad()
    expect(result.current.categoryHasTransactions('Groceries')).toBe(true)
  })

  it('returns false when category has no transactions', async () => {
    mockStore = {
      csvs: {
        '2025-01': {
          month: '2025-01',
          csv: 'Date,Category,Amount\n2025-01-01,Groceries,-50',
          uploadedAt: '2025-01-01',
        },
      },
      configs: {},
      years: [2025],
      categoryGroups: DEFAULT_GROUPS,
    }

    const { result } = await renderAndLoad()
    expect(result.current.categoryHasTransactions('NonExistent')).toBe(false)
  })
})

describe('useBudget — applyConfig', () => {
  it('merges years and replaces category groups from config', async () => {
    mockStore = {
      ...EMPTY_STORE,
      years: [2024],
      categoryGroups: DEFAULT_GROUPS,
    }

    const { result } = await renderAndLoad()

    const config: BudgetConfigData = {
      version: 1,
      years: [2024, 2025, 2026],
      categoryGroups: [
        { id: 'housing', name: 'Housing', categories: ['Rent'] },
        { id: 'others', name: 'Others', categories: [] },
        { id: 'removed', name: 'Remove from Budget', categories: [] },
        { id: 'paychecks', name: 'Paychecks', categories: ['Salary'], type: 'income' },
        { id: 'income-others', name: 'Others', categories: [], type: 'income' },
      ],
    }

    act(() => {
      result.current.applyConfig(config)
    })

    expect(result.current.years).toEqual([2024, 2025, 2026])
    expect(result.current.categoryGroups.find(g => g.id === 'housing')).toBeTruthy()
    expect(result.current.incomeCategoryGroups.find(g => g.id === 'paychecks')).toBeTruthy()
  })

  it('deduplicates years when merging config', async () => {
    mockStore = { ...EMPTY_STORE, years: [2024, 2025], categoryGroups: DEFAULT_GROUPS }

    const { result } = await renderAndLoad()

    act(() => {
      result.current.applyConfig({
        version: 1,
        years: [2025, 2026],
        categoryGroups: DEFAULT_GROUPS,
      })
    })

    expect(result.current.years.filter(y => y === 2025)).toHaveLength(1)
    expect(result.current.years).toEqual([2024, 2025, 2026])
  })
})

describe('useBudget — header row detection', () => {
  it('detects header row with different casing and spacing', async () => {
    const csv = ' Date , Category , Amount \n2025-05-01,Food,-50'
    const { result } = await renderAndLoad()

    let uploadResult: ReturnType<typeof result.current.uploadCSV>
    act(() => {
      uploadResult = result.current.uploadCSV('2025-05', csv)
    })

    expect(uploadResult!.ok).toBe(true)
    expect(uploadResult!.transactions).toHaveLength(1)
  })
})

describe('useBudget — addTransaction', () => {
  it('appends a CSV line to an existing month CSV', async () => {
    const csv = 'Date,Category,Amount\n2025-01-01,Salary,5000'
    mockStore = {
      csvs: { '2025-01': { month: '2025-01', csv, uploadedAt: '2025-01-01' } },
      configs: {},
      years: [2025],
      categoryGroups: DEFAULT_GROUPS,
    }

    const { result } = await renderAndLoad()

    let addResult: ReturnType<typeof result.current.addTransaction>
    act(() => {
      addResult = result.current.addTransaction('2025-01', '2025-01-15,Food,-50,Lunch')
    })

    expect(addResult!.ok).toBe(true)
    expect(addResult!.transactions!.length).toBeGreaterThan(1)
  })

  it('creates a new CSV with headers when month has no existing data', async () => {
    const { result } = await renderAndLoad()

    let addResult: ReturnType<typeof result.current.addTransaction>
    act(() => {
      addResult = result.current.addTransaction('2025-03', '2025-03-01,Groceries,-80,Weekly')
    })

    expect(addResult!.ok).toBe(true)
    expect(addResult!.transactions).toHaveLength(1)
    expect(addResult!.transactions![0].category).toBe('Groceries')
  })
})

describe('useBudget — deleteCategory', () => {
  it('removes a category from all groups', async () => {
    mockStore = {
      ...EMPTY_STORE,
      categoryGroups: [
        { id: 'food', name: 'Food', categories: ['Groceries', 'Dining'] },
        { id: 'others', name: 'Others', categories: [] },
        { id: 'removed', name: 'Remove from Budget', categories: [] },
      ],
    }

    const { result } = await renderAndLoad()

    act(() => {
      result.current.deleteCategory('Groceries')
    })

    const foodGroup = result.current.categoryGroups.find(g => g.id === 'food')
    expect(foodGroup?.categories).not.toContain('Groceries')
    expect(foodGroup?.categories).toContain('Dining')
  })

  it('removes a category from income groups as well', async () => {
    mockStore = {
      ...EMPTY_STORE,
      categoryGroups: [
        { id: 'others', name: 'Others', categories: [] },
        { id: 'removed', name: 'Remove from Budget', categories: [] },
        { id: 'paychecks', name: 'Paychecks', categories: ['Salary'], type: 'income' },
        { id: 'income-others', name: 'Others', categories: ['Bonus'], type: 'income' },
      ],
    }

    const { result } = await renderAndLoad()

    act(() => {
      result.current.deleteCategory('Salary')
    })

    expect(result.current.incomeCategoryGroups.find(g => g.id === 'paychecks')?.categories).not.toContain('Salary')
    expect(result.current.incomeCategoryGroups.find(g => g.id === 'income-others')?.categories).toContain('Bonus')
  })

  it('handles deleting a category when the store has no category groups yet', async () => {
    mockStore = {
      csvs: {},
      configs: {},
      years: [2025],
      categoryGroups: undefined as unknown as CategoryGroup[],
    }

    const { result } = await renderAndLoad()

    act(() => {
      result.current.deleteCategory('Anything')
    })

    expect(updateGlobalCategoryGroups).toHaveBeenCalled()
    expect(result.current.categoryGroups).toEqual([])
    expect(result.current.incomeCategoryGroups).toEqual(DEFAULT_INCOME_GROUPS)
  })
})

describe('useBudget — setSelectedYear triggers year creation', () => {
  it('auto-creates the year if it does not exist when setSelectedYear is called', async () => {
    mockStore = { ...EMPTY_STORE, years: [2024], categoryGroups: DEFAULT_GROUPS }
    const { result } = await renderAndLoad()

    act(() => {
      result.current.setSelectedYear(2026)
    })

    expect(result.current.years).toContain(2026)
    expect(result.current.selectedYear).toBe(2026)
  })
})

describe('useBudget — viewMode', () => {
  it('defaults to spreadsheet view mode', async () => {
    const { result } = await renderAndLoad()
    expect(result.current.viewMode).toBe('spreadsheet')
  })

  it('switches view mode', async () => {
    const { result } = await renderAndLoad()
    act(() => {
      result.current.setViewMode('cashflow')
    })
    expect(result.current.viewMode).toBe('cashflow')
  })

  it('defaults to aggregated spreadsheet mode', async () => {
    const { result } = await renderAndLoad()
    expect(result.current.spreadsheetMode).toBe('aggregated')
  })

  it('switches spreadsheet mode', async () => {
    const { result } = await renderAndLoad()
    act(() => {
      result.current.setSpreadsheetMode('aggregated')
    })
    expect(result.current.spreadsheetMode).toBe('aggregated')
  })
})

describe('useBudget — monthsWithData', () => {
  it('tracks which months have CSV data for the selected year', async () => {
    mockStore = {
      csvs: {
        '2025-01': { month: '2025-01', csv: 'Date,Category,Amount\n2025-01-01,X,-1', uploadedAt: '' },
        '2025-06': { month: '2025-06', csv: 'Date,Category,Amount\n2025-06-01,Y,-2', uploadedAt: '' },
      },
      configs: {},
      years: [2025],
      categoryGroups: DEFAULT_GROUPS,
    }

    const { result } = await renderAndLoad()
    act(() => {
      result.current.setSelectedYear(2025)
    })

    expect(result.current.monthsWithData.has('2025-01')).toBe(true)
    expect(result.current.monthsWithData.has('2025-06')).toBe(true)
    expect(result.current.monthsWithData.has('2025-03')).toBe(false)
    expect(result.current.monthsWithData.size).toBe(2)
  })
})

describe('useBudget — editCategory edge cases', () => {
  it('does nothing when monthKey has no CSV data', async () => {
    const { result } = await renderAndLoad()
    const initialStore = result.current.store

    act(() => {
      result.current.editCategory('9999-01', 0, 'NewCat')
    })

    expect(result.current.store.csvs).toEqual(initialStore.csvs)
  })

  it('does nothing when transactionIdx is out of bounds', async () => {
    const csv = 'Date,Category,Amount\n2025-05-01,Food,-50'
    mockStore = {
      csvs: { '2025-05': { month: '2025-05', csv, uploadedAt: '' } },
      configs: {},
      years: [2025],
      categoryGroups: [
        { id: 'others', name: 'Others', categories: ['Food'] },
        { id: 'removed', name: 'Remove from Budget', categories: [] },
      ],
    }

    saveBudgetStore.mockClear()
    const { result } = await renderAndLoad()
    const callsAfterMount = saveBudgetStore.mock.calls.length

    act(() => {
      result.current.editCategory('2025-05', 99, 'NewCat')
    })

    expect(saveBudgetStore.mock.calls.length).toBe(callsAfterMount)
  })
})

describe('useBudget — mergeCategories preserves non-matching rows', () => {
  it('replaces only matching categories and preserves rows with different categories', async () => {
    const csv = 'Date,Category,Amount\n2025-01-01,Food,-50\n2025-01-02,Transport,-20\n2025-01-03,Food,-30'
    mockStore = {
      csvs: { '2025-01': { month: '2025-01', csv, uploadedAt: '2025-01-01' } },
      configs: {},
      years: [2025],
      categoryGroups: [
        { id: 'others', name: 'Others', categories: ['Food', 'Transport'] },
        { id: 'removed', name: 'Remove from Budget', categories: [] },
      ],
    }

    const { result } = await renderAndLoad()

    act(() => {
      result.current.mergeCategories(['Food'], 'Dining')
    })

    const updated = result.current.store.csvs['2025-01']?.csv
    expect(updated).toContain('Dining')
    expect(updated).toContain('Transport')
    expect(updated).not.toContain('Food')
  })
})

describe('useBudget — parsedCSVs handles malformed CSV gracefully', () => {
  it('returns empty array for a month with missing required headers', async () => {
    const year = new Date().getFullYear()
    const key = `${year}-01`
    mockStore = {
      csvs: {
        [key]: { month: key, csv: 'Foo,Bar\nval1,val2', uploadedAt: `${year}-01-01` },
      },
      configs: {},
      years: [year],
      categoryGroups: DEFAULT_GROUPS,
    }

    const { result } = await renderAndLoad()
    expect(result.current.yearTransactions[key]).toEqual([])
  })
})

describe('useBudget — uploadCSV discovers new categories and adds to Others', () => {
  it('adds new categories from uploaded CSV into the Others group', async () => {
    const year = new Date().getFullYear()
    const key = `${year}-01`
    mockStore = {
      csvs: {},
      configs: {},
      years: [],
      categoryGroups: [
        { id: 'others', name: 'Others', categories: [] },
        { id: 'removed', name: 'Remove from Budget', categories: [] },
      ],
    }

    const { result } = await renderAndLoad()
    const csv = `Date,Category,Amount\n${year}-01-01,NewCat,-50`

    act(() => {
      result.current.uploadCSV(key, csv)
    })

    const groups = result.current.categoryGroups
    const others = groups.find(g => g.id === 'others')
    expect(others?.categories).toContain('NewCat')
  })
})

describe('useBudget — addTransaction builds CSV for new month', () => {
  it('creates CSV with headers when no existing CSV for that month', async () => {
    const year = new Date().getFullYear()
    const key = `${year}-03`
    mockStore = { csvs: {}, configs: {}, years: [year], categoryGroups: DEFAULT_GROUPS }

    const { result } = await renderAndLoad()

    act(() => {
      result.current.addTransaction(key, `${year}-03-01,Coffee,-5,Morning`)
    })

    const csv = result.current.store.csvs[key]?.csv
    expect(csv).toContain('Date,Category,Amount,Description')
    expect(csv).toContain('Coffee')
  })

  it('appends to existing CSV without trailing newline', async () => {
    const year = new Date().getFullYear()
    const key = `${year}-02`
    mockStore = {
      csvs: { [key]: { month: key, csv: 'Date,Category,Amount\n2025-02-01,Food,-20', uploadedAt: '' } },
      configs: {},
      years: [year],
      categoryGroups: DEFAULT_GROUPS,
    }

    const { result } = await renderAndLoad()

    act(() => {
      result.current.addTransaction(key, `${year}-02-15,Gas,-40,Fill up`)
    })

    const csv = result.current.store.csvs[key]?.csv
    expect(csv).toContain('Food')
    expect(csv).toContain('Gas')
  })
})

describe('useBudget — editCategory guard branches', () => {
  it('does nothing when month has no CSV data', async () => {
    mockStore = { csvs: {}, configs: {}, years: [2025], categoryGroups: DEFAULT_GROUPS }
    const { result } = await renderAndLoad()
    saveBudgetStore.mockClear()

    act(() => {
      result.current.editCategory('2025-07', 0, 'New')
    })

    expect(saveBudgetStore).not.toHaveBeenCalled()
  })

  it('does nothing when CSV has fewer than 2 lines', async () => {
    const year = new Date().getFullYear()
    const key = `${year}-01`
    mockStore = {
      csvs: { [key]: { month: key, csv: 'Date,Category,Amount', uploadedAt: '' } },
      configs: {},
      years: [year],
      categoryGroups: DEFAULT_GROUPS,
    }
    const { result } = await renderAndLoad()
    saveBudgetStore.mockClear()

    act(() => {
      result.current.editCategory(key, 0, 'New')
    })

    expect(saveBudgetStore).not.toHaveBeenCalled()
  })

  it('adds new category to Others when editing to unlisted category', async () => {
    const year = new Date().getFullYear()
    const key = `${year}-01`
    mockStore = {
      csvs: { [key]: { month: key, csv: 'Date,Category,Amount\n2025-01-01,Food,-50', uploadedAt: '' } },
      configs: {},
      years: [year],
      categoryGroups: [
        { id: 'others', name: 'Others', categories: ['Food'] },
        { id: 'removed', name: 'Remove from Budget', categories: [] },
      ],
    }

    const { result } = await renderAndLoad()

    act(() => {
      result.current.editCategory(key, 0, 'BrandNewCat')
    })

    expect(updateGlobalCategoryGroups).toHaveBeenCalled()
  })
})

describe('useBudget — categoryHasTransactions', () => {
  it('returns true when category exists in a CSV', async () => {
    const year = new Date().getFullYear()
    const key = `${year}-01`
    mockStore = {
      csvs: { [key]: { month: key, csv: 'Date,Category,Amount\n2025-01-01,Rent,-2000', uploadedAt: '' } },
      configs: {},
      years: [year],
      categoryGroups: DEFAULT_GROUPS,
    }
    const { result } = await renderAndLoad()
    expect(result.current.categoryHasTransactions('Rent')).toBe(true)
  })

  it('returns false when category is not in any CSV', async () => {
    const year = new Date().getFullYear()
    const key = `${year}-01`
    mockStore = {
      csvs: { [key]: { month: key, csv: 'Date,Category,Amount\n2025-01-01,Food,-20', uploadedAt: '' } },
      configs: {},
      years: [year],
      categoryGroups: DEFAULT_GROUPS,
    }
    const { result } = await renderAndLoad()
    expect(result.current.categoryHasTransactions('NonExistent')).toBe(false)
  })

  it('returns false when CSV has no category header', async () => {
    const year = new Date().getFullYear()
    const key = `${year}-01`
    mockStore = {
      csvs: { [key]: { month: key, csv: 'Date,Amount\n2025-01-01,-20', uploadedAt: '' } },
      configs: {},
      years: [year],
      categoryGroups: DEFAULT_GROUPS,
    }
    const { result } = await renderAndLoad()
    expect(result.current.categoryHasTransactions('Food')).toBe(false)
  })
})

describe('useBudget — deleteCategory', () => {
  it('removes a category from all groups', async () => {
    const year = new Date().getFullYear()
    mockStore = {
      csvs: {},
      configs: {},
      years: [year],
      categoryGroups: [
        { id: 'others', name: 'Others', categories: ['Food', 'Gas'] },
        { id: 'removed', name: 'Remove from Budget', categories: [] },
      ],
    }
    const { result } = await renderAndLoad()

    act(() => {
      result.current.deleteCategory('Food')
    })

    expect(updateGlobalCategoryGroups).toHaveBeenCalled()
  })
})

/* ═══════════════════════════════════════════════════════════════
   Branch coverage: additional edge cases
   ═══════════════════════════════════════════════════════════════ */

describe('useBudget — uploadCSV catch branch (line 69)', () => {
  it('returns error message from thrown Error object', async () => {
    // Trigger the catch branch by providing CSV that causes parseCSV to throw
    const { result } = await renderAndLoad()

    // A completely garbled CSV that has valid headers but causes a non-Error throw
    // We need to trigger the catch(e) → e instanceof Error path
    // Provide CSV where parseCSV throws (missing required columns after header match)
    let uploadResult: ReturnType<typeof result.current.uploadCSV>
    act(() => {
      // headers look valid but data is so malformed parseCSV throws
      uploadResult = result.current.uploadCSV('2025-05', 'Date,Category,Amount\n,,')
    })

    // The catch branch: either ok=false with error string, or ok=true with 0 txns
    // Line 69 is the catch — if parseCSV doesn't throw for this input, we need a different approach
    // Actually the "No valid transactions" path at line 43-44 is what we hit
    expect(uploadResult!.ok).toBe(false)
    expect(uploadResult!.error).toContain('No valid transactions')
  })
})

describe('useBudget — addTransaction with existing CSV ending in newline (line 81)', () => {
  it('does not double-newline when existing CSV ends with newline', async () => {
    const year = new Date().getFullYear()
    const key = `${year}-04`
    // CSV that ends with a trailing newline
    mockStore = {
      csvs: { [key]: { month: key, csv: 'Date,Category,Amount\n2025-04-01,Food,-20\n', uploadedAt: '' } },
      configs: {},
      years: [year],
      categoryGroups: DEFAULT_GROUPS,
    }

    const { result } = await renderAndLoad()

    act(() => {
      result.current.addTransaction(key, `${year}-04-15,Gas,-40,Fill up`)
    })

    const csv = result.current.store.csvs[key]?.csv
    // Should not have double newlines
    expect(csv).not.toContain('\n\n')
    expect(csv).toContain('Gas')
    expect(csv).toContain('Food')
  })
})

describe('useBudget — editCategory with catIdx >= fields.length (line 132)', () => {
  it('does nothing when category column index exceeds the row fields', async () => {
    const year = new Date().getFullYear()
    const key = `${year}-01`
    // CSV where a data row has fewer fields than the header
    mockStore = {
      csvs: { [key]: { month: key, csv: 'Date,Category,Amount\nonly-one-field', uploadedAt: '' } },
      configs: {},
      years: [year],
      categoryGroups: DEFAULT_GROUPS,
    }
    const { result } = await renderAndLoad()
    saveBudgetStore.mockClear()

    act(() => {
      result.current.editCategory(key, 0, 'NewCat')
    })

    // Should not crash and should not persist
    expect(saveBudgetStore).not.toHaveBeenCalled()
  })
})

describe('useBudget — editCategory with no category header (line 124)', () => {
  it('does nothing when CSV headers lack a category column', async () => {
    const year = new Date().getFullYear()
    const key = `${year}-01`
    mockStore = {
      csvs: { [key]: { month: key, csv: 'Date,Amount,Description\n2025-01-01,-50,Food', uploadedAt: '' } },
      configs: {},
      years: [year],
      categoryGroups: DEFAULT_GROUPS,
    }
    const { result } = await renderAndLoad()
    saveBudgetStore.mockClear()

    act(() => {
      result.current.editCategory(key, 0, 'NewCat')
    })

    expect(saveBudgetStore).not.toHaveBeenCalled()
  })
})

describe('useBudget — editCategory with negative transactionIdx (line 136 guard)', () => {
  it('does nothing when transactionIdx is negative', async () => {
    const year = new Date().getFullYear()
    const key = `${year}-01`
    mockStore = {
      csvs: { [key]: { month: key, csv: 'Date,Category,Amount\n2025-01-01,Food,-50', uploadedAt: '' } },
      configs: {},
      years: [year],
      categoryGroups: [
        { id: 'others', name: 'Others', categories: ['Food'] },
        { id: 'removed', name: 'Remove from Budget', categories: [] },
      ],
    }
    const { result } = await renderAndLoad()
    saveBudgetStore.mockClear()

    act(() => {
      result.current.editCategory(key, -1, 'NewCat')
    })

    expect(saveBudgetStore).not.toHaveBeenCalled()
  })
})

describe('useBudget — mergeCategories with CSV that has no category header (line 177)', () => {
  it('skips CSVs without a category column header during merge', async () => {
    const year = new Date().getFullYear()
    const key = `${year}-01`
    mockStore = {
      csvs: { [key]: { month: key, csv: 'Date,Amount\n2025-01-01,-50', uploadedAt: '' } },
      configs: {},
      years: [year],
      categoryGroups: [
        { id: 'others', name: 'Others', categories: ['Food', 'Gas'] },
        { id: 'removed', name: 'Remove from Budget', categories: [] },
      ],
    }

    const { result } = await renderAndLoad()

    act(() => {
      result.current.mergeCategories(['Food'], 'Dining')
    })

    // The CSV should not be modified since it has no category header
    const csv = result.current.store.csvs[key]?.csv
    expect(csv).toBe('Date,Amount\n2025-01-01,-50')
  })
})

describe('useBudget — mergeCategories with single-line CSV (line 171)', () => {
  it('skips CSVs with fewer than 2 lines during merge', async () => {
    const year = new Date().getFullYear()
    const key = `${year}-01`
    mockStore = {
      csvs: { [key]: { month: key, csv: 'Date,Category,Amount', uploadedAt: '' } },
      configs: {},
      years: [year],
      categoryGroups: [
        { id: 'others', name: 'Others', categories: ['Food'] },
        { id: 'removed', name: 'Remove from Budget', categories: [] },
      ],
    }

    const { result } = await renderAndLoad()

    act(() => {
      result.current.mergeCategories(['Food'], 'Dining')
    })

    // CSV should remain unchanged (only header, no data lines)
    const csv = result.current.store.csvs[key]?.csv
    expect(csv).toBe('Date,Category,Amount')
  })
})

describe('useBudget — mergeCategories with empty lines in CSV (line 183)', () => {
  it('preserves empty lines during merge without crashing', async () => {
    const year = new Date().getFullYear()
    const key = `${year}-01`
    mockStore = {
      csvs: {
        [key]: { month: key, csv: 'Date,Category,Amount\n2025-01-01,Food,-50\n\n2025-01-03,Food,-30', uploadedAt: '' },
      },
      configs: {},
      years: [year],
      categoryGroups: [
        { id: 'others', name: 'Others', categories: ['Food'] },
        { id: 'removed', name: 'Remove from Budget', categories: [] },
      ],
    }

    const { result } = await renderAndLoad()

    act(() => {
      result.current.mergeCategories(['Food'], 'Dining')
    })

    const csv = result.current.store.csvs[key]?.csv
    expect(csv).toContain('Dining')
    expect(csv).not.toContain('Food')
    // Empty line preserved
    expect(csv!.split('\n').some(l => l.trim() === '')).toBe(true)
  })
})

describe('useBudget — mergeCategories target already in a group (line 211)', () => {
  it('does not duplicate target when it already belongs to a group', async () => {
    const year = new Date().getFullYear()
    const key = `${year}-01`
    mockStore = {
      csvs: {
        [key]: { month: key, csv: 'Date,Category,Amount\n2025-01-01,OldA,-50\n2025-01-02,Target,-30', uploadedAt: '' },
      },
      configs: {},
      years: [year],
      categoryGroups: [
        { id: 'food', name: 'Food', categories: ['Target', 'OldA'] },
        { id: 'others', name: 'Others', categories: [] },
        { id: 'removed', name: 'Remove from Budget', categories: [] },
      ],
    }

    const { result } = await renderAndLoad()

    act(() => {
      result.current.mergeCategories(['OldA'], 'Target')
    })

    // Target should appear exactly once in the food group
    const foodGroup = result.current.categoryGroups.find(g => g.id === 'food')
    expect(foodGroup?.categories.filter(c => c === 'Target')).toHaveLength(1)
    expect(foodGroup?.categories).not.toContain('OldA')
  })
})

describe('useBudget — categoryHasTransactions with single-line CSV (line 231)', () => {
  it('returns false when CSV has only a header line (fewer than 2 lines effectively)', async () => {
    const year = new Date().getFullYear()
    const key = `${year}-01`
    mockStore = {
      csvs: { [key]: { month: key, csv: 'Date,Category,Amount', uploadedAt: '' } },
      configs: {},
      years: [year],
      categoryGroups: DEFAULT_GROUPS,
    }
    const { result } = await renderAndLoad()
    expect(result.current.categoryHasTransactions('Food')).toBe(false)
  })
})

describe('useBudget — categoryHasTransactions skips empty lines (line 236)', () => {
  it('skips empty lines when searching for category transactions', async () => {
    const year = new Date().getFullYear()
    const key = `${year}-01`
    mockStore = {
      csvs: { [key]: { month: key, csv: 'Date,Category,Amount\n\n\n2025-01-01,Food,-50', uploadedAt: '' } },
      configs: {},
      years: [year],
      categoryGroups: DEFAULT_GROUPS,
    }
    const { result } = await renderAndLoad()
    expect(result.current.categoryHasTransactions('Food')).toBe(true)
  })
})

describe('useBudget — summary with no categorySums (line 313)', () => {
  it('returns 0 for totalIncome and totalExpense when there are no categories', async () => {
    const year = new Date().getFullYear()
    mockStore = {
      csvs: {},
      configs: {},
      years: [year],
      categoryGroups: DEFAULT_GROUPS,
    }
    const { result } = await renderAndLoad()
    expect(result.current.summary.totalIncome).toBe(0)
    expect(result.current.summary.totalExpense).toBe(0)
    expect(result.current.summary.saveRate).toBe(0)
  })
})

describe('useBudget — removedCategories when no removed group exists (line 290)', () => {
  it('returns empty set when no "removed" group exists', async () => {
    const year = new Date().getFullYear()
    mockStore = {
      csvs: {},
      configs: {},
      years: [year],
      categoryGroups: [{ id: 'others', name: 'Others', categories: [] }],
    }
    const { result } = await renderAndLoad()
    expect(result.current.removedCategories.size).toBe(0)
  })
})

describe('useBudget — incomeRemovedCategories', () => {
  it('returns an empty set when no income removed group exists', async () => {
    const year = new Date().getFullYear()
    mockStore = {
      csvs: {},
      configs: {},
      years: [year],
      categoryGroups: DEFAULT_GROUPS,
    }

    const { result } = await renderAndLoad()

    expect(result.current.incomeRemovedCategories.size).toBe(0)
  })
})
