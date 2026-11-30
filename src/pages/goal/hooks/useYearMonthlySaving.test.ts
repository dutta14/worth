import { waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useYearMonthlySaving } from './useYearMonthlySaving'
import { getGlobalCategoryGroups } from '../../../app/budgetRules'
import { parseCSV } from '../../budget/utils/csvParser'
import type { BudgetStore } from '../../../api/modules/budget'
import { createFakeBudget } from '../../../test/fakeBudget'
import { budgetWrapper, renderHook as renderHookWithApi } from '../../../test/apiTestUtils'

const { stableFileStore } = vi.hoisted(() => {
  const r = vi.fn((_p: unknown, fb: unknown) => Promise.resolve(fb))
  const w = vi.fn(() => Promise.resolve())
  return { stableFileStore: { readJSON: r, writeJSON: w, subscribe: vi.fn(() => () => {}) } }
})

vi.mock('../../../app/budgetRules', async importOriginal => ({
  ...(await importOriginal<typeof import('../../../app/budgetRules')>()),
  getGlobalCategoryGroups: vi.fn(),
}))

vi.mock('../../budget/utils/csvParser', () => ({
  parseCSV: vi.fn(),
  buildMonthKey: vi.fn((year: number, month: number) => `${year}-${String(month + 1).padStart(2, '0')}`),
}))

vi.mock('../../../app/VaultContext', () => ({
  useVault: vi.fn(() => ({
    fileStore: stableFileStore,
    isReady: true,
    folderName: 'test',
    disconnect: vi.fn(),
    pickFolder: vi.fn(),
    enterDemo: vi.fn(),
    exitDemo: vi.fn(),
  })),
}))

// The budget now arrives through the Domain API; this stands in for the whole-store read the hook used to make.
const loadBudgetStore = vi.fn<() => Promise<BudgetStore>>()
const renderHook = <T>(callback: () => T) =>
  renderHookWithApi(callback, { wrapper: budgetWrapper(createFakeBudget({ loadStore: () => loadBudgetStore() })) })

describe('useYearMonthlySaving', () => {
  const mockedLoadBudgetStore = vi.mocked(loadBudgetStore)
  const mockedGetGlobalCategoryGroups = vi.mocked(getGlobalCategoryGroups)
  const mockedParseCSV = vi.mocked(parseCSV)

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 5, 1))

    mockedLoadBudgetStore.mockReset()
    mockedGetGlobalCategoryGroups.mockReset()
    mockedParseCSV.mockReset()

    mockedGetGlobalCategoryGroups.mockReturnValue([])
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('returns null when no months have csv data', async () => {
    mockedLoadBudgetStore.mockResolvedValue({
      years: [2023, 2024, 2026],
      csvs: {},
      configs: {},
      categoryGroups: [],
    })

    const { result } = renderHook(() => useYearMonthlySaving())

    await waitFor(() => {
      expect(result.current.availableYears).toEqual([2026, 2024])
    })
    expect(result.current.summaryYear).toBe(2026)
    expect(result.current.yearMonthlySaving).toBeNull()
    expect(mockedParseCSV).not.toHaveBeenCalled()
  })

  it('computes positive monthly savings when income exceeds expenses', async () => {
    mockedLoadBudgetStore.mockResolvedValue({
      years: [2026],
      csvs: {
        '2026-01': { month: '2026-01', csv: 'jan', uploadedAt: '2026-01-01T00:00:00.000Z' },
        '2026-02': { month: '2026-02', csv: 'feb', uploadedAt: '2026-02-01T00:00:00.000Z' },
      },
      configs: {},
      categoryGroups: [],
    })
    mockedParseCSV.mockImplementation(csv => {
      if (csv === 'jan') {
        return [
          { date: '2026-01-01', category: 'Salary', amount: 5000 },
          { date: '2026-01-02', category: 'Rent', amount: -2000 },
          { date: '2026-01-03', category: 'Groceries', amount: -500 },
        ]
      }

      return [
        { date: '2026-02-01', category: 'Salary', amount: 5000 },
        { date: '2026-02-02', category: 'Rent', amount: -2000 },
        { date: '2026-02-03', category: 'Groceries', amount: -500 },
      ]
    })

    const { result } = renderHook(() => useYearMonthlySaving())

    await waitFor(() => {
      expect(result.current.yearMonthlySaving).toBe(2500)
    })
  })

  it('categorizes positive totals as income and negative totals as expenses', async () => {
    mockedLoadBudgetStore.mockResolvedValue({
      years: [2026],
      csvs: {
        '2026-01': { month: '2026-01', csv: 'mixed', uploadedAt: '2026-01-01T00:00:00.000Z' },
      },
      configs: {},
      categoryGroups: [],
    })
    mockedParseCSV.mockReturnValue([
      { date: '2026-01-01', category: 'Salary', amount: 100 },
      { date: '2026-01-02', category: 'Bank Fee', amount: -40 },
    ])

    const { result } = renderHook(() => useYearMonthlySaving())

    await waitFor(() => {
      expect(result.current.yearMonthlySaving).toBe(60)
    })
  })

  it('excludes categories in the removed group', async () => {
    mockedLoadBudgetStore.mockResolvedValue({
      years: [2026],
      csvs: {
        '2026-01': { month: '2026-01', csv: 'removed', uploadedAt: '2026-01-01T00:00:00.000Z' },
      },
      configs: {},
      categoryGroups: [],
    })
    mockedGetGlobalCategoryGroups.mockReturnValue([{ id: 'removed', name: 'Removed', categories: ['Ignore me'] }])
    mockedParseCSV.mockReturnValue([
      { date: '2026-01-01', category: 'Salary', amount: 3000 },
      { date: '2026-01-02', category: 'Rent', amount: -1000 },
      { date: '2026-01-03', category: 'Ignore me', amount: 10000 },
    ])

    const { result } = renderHook(() => useYearMonthlySaving())

    await waitFor(() => {
      expect(result.current.yearMonthlySaving).toBe(2000)
    })
  })

  it('handles a parseCSV throw gracefully and skips the bad month', async () => {
    mockedLoadBudgetStore.mockResolvedValue({
      years: [2026],
      csvs: {
        '2026-01': { month: '2026-01', csv: 'good', uploadedAt: '2026-01-01T00:00:00.000Z' },
        '2026-02': { month: '2026-02', csv: 'bad', uploadedAt: '2026-02-01T00:00:00.000Z' },
      },
      configs: {},
      categoryGroups: [],
    })
    mockedParseCSV.mockImplementation(csv => {
      if (csv === 'bad') {
        throw new Error('bad csv')
      }

      return [
        { date: '2026-01-01', category: 'Salary', amount: 3000 },
        { date: '2026-01-02', category: 'Rent', amount: -1500 },
      ]
    })

    const { result } = renderHook(() => useYearMonthlySaving())

    await waitFor(() => {
      expect(result.current.yearMonthlySaving).toBe(750)
    })
    expect(mockedParseCSV).toHaveBeenCalledTimes(2)
  })

  it('ignores categories whose totals net to zero', async () => {
    mockedLoadBudgetStore.mockResolvedValue({
      years: [2026],
      csvs: {
        '2026-01': { month: '2026-01', csv: 'zeroed', uploadedAt: '2026-01-01T00:00:00.000Z' },
      },
      configs: {},
      categoryGroups: [],
    })
    mockedParseCSV.mockReturnValue([
      { date: '2026-01-01', category: 'Transfer', amount: 100 },
      { date: '2026-01-02', category: 'Transfer', amount: -100 },
    ])

    const { result } = renderHook(() => useYearMonthlySaving())

    await waitFor(() => {
      expect(result.current.yearMonthlySaving).toBe(0)
    })
  })
})
