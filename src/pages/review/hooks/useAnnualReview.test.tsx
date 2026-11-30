import { act, waitFor } from '@testing-library/react'
import { renderHook } from '../../../test/apiTestUtils'
import type { ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FileStoreTestProvider } from '../../../test/fileStoreTestUtils'
import { balancesFor, GROUPS, makeAccounts } from '../../../test/reviewFixtures'
import { seedReviewVault } from '../../../test/reviewVault'
import { MemoryFileStore } from '../../../data/storage/adapters/memory'
import { PATHS } from '../../../data/format/paths'
import { useAnnualReview } from './useAnnualReview'

const accounts = makeAccounts({ goalType: 'fi' })
const balances = balancesFor(1, { '2024-12': 400000, '2025-12': 460000 })
const HEADER = ['Date', 'Category', 'Amount']

const OVERRIDES_PATH = PATHS.savingsOverrides

let store: MemoryFileStore

const wrapper = ({ children }: { children: ReactNode }) => (
  <FileStoreTestProvider store={store}>{children}</FileStoreTestProvider>
)

const seedBudget = async () => {
  await store.writeJSON('budget/categories.json', { version: 1, years: [2025], categoryGroups: GROUPS })
  for (let m = 1; m <= 12; m++) {
    const key = `2025-${String(m).padStart(2, '0')}`
    await store.writeCSV(
      `transactions/2025/${key}.csv`,
      m === 1
        ? [HEADER, ['2025-01-15', 'Paycheck', '120000'], ['2025-01-16', 'Rent', '-30000']]
        : [HEADER, [`${key}-15`, 'Groceries', '-1']],
    )
  }
}

beforeEach(async () => {
  localStorage.clear()
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 10, 8))
  store = new MemoryFileStore()
  await seedReviewVault(store, { accounts, balances })
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('useAnnualReview', () => {
  it('stays loading until the files have been read', async () => {
    const { result } = renderHook(() => useAnnualReview(2025), { wrapper })

    expect(result.current.status).toBe('loading')
    expect(result.current.review).toBeNull()
    await waitFor(() => expect(result.current.status).toBe('ready'))
  })

  it('stays loading while the balances have not been read, so empty balances are not mistaken for no data', async () => {
    const listFiles = store.listFiles.bind(store)
    let stalled = true
    const releases: Array<() => void> = []
    vi.spyOn(store, 'listFiles').mockImplementation(async (dir, ...rest) => {
      if (stalled && dir === 'balances') await new Promise<void>(resolve => releases.push(resolve))
      return listFiles(dir, ...rest)
    })
    const { result } = renderHook(() => useAnnualReview(2025), { wrapper })

    await act(async () => {
      await Promise.resolve()
    })
    expect(result.current.status).toBe('loading')
    expect(result.current.review).toBeNull()

    stalled = false
    await act(async () => {
      releases.forEach(release => release())
    })
    await waitFor(() => expect(result.current.status).toBe('ready'))
    expect(result.current.review?.netWorth.change).toBe(60000)
  })

  it('builds the review for the requested year from the API data and the budget files', async () => {
    await seedBudget()
    await store.writeJSON(OVERRIDES_PATH, { '2025': { netIncome: 118000, savings: 40000 } })

    const { result } = renderHook(() => useAnnualReview(2025), { wrapper })
    await waitFor(() => expect(result.current.status).toBe('ready'))

    const review = result.current.review!
    expect(review.year).toBe(2025)
    expect(review.status).toBe('complete')
    expect(review.netWorth.change).toBe(60000)
    expect(review.cashflow.source).toBe('budget')
    expect(review.cashflow.income).toBe(120000)
    expect(review.notes.map(n => n.code)).toContain('mismatch')
  })

  it('shows the review of the new year, not the previous one, after the year changes', async () => {
    const { result, rerender } = renderHook(({ year }) => useAnnualReview(year), {
      wrapper,
      initialProps: { year: 2025 as number | null },
    })
    await waitFor(() => expect(result.current.review?.year).toBe(2025))

    rerender({ year: 2024 })

    expect(result.current.review).toBeNull()
    expect(result.current.status).toBe('loading')
    await waitFor(() => expect(result.current.review?.year).toBe(2024))
  })

  it('lists the years that have data, newest first, and the default year', async () => {
    await seedBudget()
    const { result } = renderHook(() => useAnnualReview(2025), { wrapper })
    await waitFor(() => expect(result.current.status).toBe('ready'))

    expect(result.current.years).toEqual([2026, 2025, 2024])
    expect(result.current.defaultYear).toBe(2025)
  })

  it('returns only the year list when no year is requested', async () => {
    const { result } = renderHook(() => useAnnualReview(null), { wrapper })
    await waitFor(() => expect(result.current.status).toBe('ready'))

    expect(result.current.review).toBeNull()
    expect(result.current.defaultYear).toBe(2025)
  })

  it('lists an unreadable transaction month in a note and still builds the review', async () => {
    await seedBudget()
    await store.writeCSV('transactions/2025/2025-03.csv', [
      ['not', 'a', 'budget'],
      ['1', '2', '3'],
    ])

    const { result } = renderHook(() => useAnnualReview(2025), { wrapper })
    await waitFor(() => expect(result.current.status).toBe('ready'))

    expect(result.current.review?.cashflow.unreadableMonths).toEqual(['2025-03'])
    expect(result.current.review?.notes).toContainEqual({ code: 'unreadable', months: ['2025-03'] })
  })

  describe('read errors', () => {
    it('reports an error instead of throwing when the manual log cannot be read, then recovers on retry', async () => {
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
      const readJSON = store.readJSON.bind(store)
      let failing = true
      vi.spyOn(store, 'readJSON').mockImplementation(async (path, fallback) => {
        if (path === OVERRIDES_PATH && failing) throw new Error('permission denied')
        return readJSON(path, fallback)
      })

      const { result } = renderHook(() => useAnnualReview(2025), { wrapper })
      await waitFor(() => expect(result.current.status).toBe('error'))
      expect(result.current.review).toBeNull()
      expect(errorSpy).toHaveBeenCalled()

      failing = false
      act(() => result.current.retry())
      await waitFor(() => expect(result.current.status).toBe('ready'))
    })

    it.each(['listFiles', 'readCSV'] as const)(
      'reports an error, not an empty review, when %s rejects, then recovers on retry',
      async method => {
        vi.spyOn(console, 'error').mockImplementation(() => {})
        await seedBudget()
        const original = store[method].bind(store) as (...args: unknown[]) => Promise<unknown>
        let failing = true
        vi.spyOn(store, method).mockImplementation(((...args: unknown[]) =>
          failing ? Promise.reject(new Error('disk gone')) : original(...args)) as never)

        const { result } = renderHook(() => useAnnualReview(2025), { wrapper })
        await waitFor(() => expect(result.current.status).toBe('error'))
        expect(result.current.review).toBeNull()

        failing = false
        act(() => result.current.retry())
        await waitFor(() => expect(result.current.status).toBe('ready'))
        expect(result.current.review?.cashflow.income).toBe(120000)
      },
    )

    it('keeps the last good years when a reload fails and restores the review once a reload succeeds', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {})
      await seedBudget()
      const { result } = renderHook(() => useAnnualReview(2025), { wrapper })
      await waitFor(() => expect(result.current.status).toBe('ready'))
      expect(result.current.years).toContain(2025)

      const readCSV = store.readCSV.bind(store)
      let failing = true
      vi.spyOn(store, 'readCSV').mockImplementation(async path => {
        if (failing) throw new Error('transient')
        return readCSV(path)
      })
      await act(async () => {
        await store.writeJSON(
          'accounts.json',
          accounts.map(account => ({ ...account, name: `${account.name} a` })),
        )
      })
      await waitFor(() => expect(result.current.status).toBe('error'))
      expect(result.current.years).toContain(2025)
      expect(result.current.defaultYear).toBe(2025)

      failing = false
      await act(async () => {
        await store.writeJSON(
          'accounts.json',
          accounts.map(account => ({ ...account, name: `${account.name} b` })),
        )
      })
      await waitFor(() => expect(result.current.status).toBe('ready'))
      expect(result.current.review?.cashflow.income).toBe(120000)
    })
  })

  describe('reloading', () => {
    it('reads the files again when the budget config is rewritten outside the app', async () => {
      const { result } = renderHook(() => useAnnualReview(2025), { wrapper })
      await waitFor(() => expect(result.current.review?.cashflow.source).toBe('none'))

      await store.writeJSON(OVERRIDES_PATH, { '2025': { netIncome: 90000, savings: 18000 } })
      act(() => {
        store.announce('budget/categories.json')
      })

      await waitFor(() => expect(result.current.review?.cashflow.source).toBe('manual'))
    })

    it('reads the files again when the savings overrides file changes', async () => {
      const { result } = renderHook(() => useAnnualReview(2025), { wrapper })
      await waitFor(() => expect(result.current.review?.cashflow.source).toBe('none'))

      await act(async () => {
        await store.writeJSON(OVERRIDES_PATH, { '2025': { netIncome: 90000, savings: 18000 } })
      })

      await waitFor(() => expect(result.current.review?.cashflow.source).toBe('manual'))
    })

    it('reads the files again when the budget categories file changes', async () => {
      const { result } = renderHook(() => useAnnualReview(2025), { wrapper })
      await waitFor(() => expect(result.current.status).toBe('ready'))

      await store.writeJSON(OVERRIDES_PATH, { '2025': { netIncome: 90000, savings: 18000 } })
      await act(async () => {
        await store.writeJSON('budget/categories.json', { version: 1, years: [], categoryGroups: GROUPS })
      })

      await waitFor(() => expect(result.current.review?.cashflow.source).toBe('manual'))
    })

    it('reads the data again when the growth settings change', async () => {
      const { result } = renderHook(() => useAnnualReview(2025), { wrapper })
      await waitFor(() => expect(result.current.status).toBe('ready'))
      const readJSON = vi.spyOn(store, 'readJSON')

      await act(async () => {
        localStorage.setItem('goal-growth-settings', JSON.stringify({ preBoundaryGrowth: 5 }))
        window.dispatchEvent(new StorageEvent('storage', { key: 'goal-growth-settings' }))
      })

      await waitFor(() => expect(readJSON).toHaveBeenCalled())
    })

    it('ignores a slow read that was overtaken by a newer one', async () => {
      const { result } = renderHook(() => useAnnualReview(2025), { wrapper })
      await waitFor(() => expect(result.current.status).toBe('ready'))

      const readJSON = store.readJSON.bind(store)
      let slow = true
      const stale: Array<() => void> = []
      vi.spyOn(store, 'readJSON').mockImplementation(async (path, fallback) => {
        if (path !== OVERRIDES_PATH) return readJSON(path, fallback)
        if (!slow) return readJSON(path, fallback)
        await new Promise<void>(resolve => stale.push(resolve))
        return { '2025': { netIncome: 1, savings: 1 } } as typeof fallback
      })

      await act(async () => {
        await store.writeJSON(OVERRIDES_PATH, { '2025': { netIncome: 1, savings: 1 } })
      })
      await waitFor(() => expect(stale.length).toBeGreaterThan(0))
      slow = false
      await act(async () => {
        await store.writeJSON(OVERRIDES_PATH, { '2025': { netIncome: 90000, savings: 18000 } })
      })
      await waitFor(() => expect(result.current.review?.cashflow.income).toBe(90000))
      await act(async () => {
        stale.forEach(release => release())
        await Promise.resolve()
      })

      expect(result.current.review?.cashflow.income).toBe(90000)
    })

    it('stops listening after unmount', async () => {
      const { result, unmount } = renderHook(() => useAnnualReview(2025), { wrapper })
      await waitFor(() => expect(result.current.status).toBe('ready'))
      const readSpy = vi.spyOn(store, 'readJSON')

      unmount()
      store.announce('budget/categories.json')

      expect(readSpy).not.toHaveBeenCalled()
    })
  })
})
