import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { compose } from '../../app/compose'
import { systemClock } from '../../platform/clock'
import { createIdGenerator } from '../../platform/idGenerator'
import { createPreferenceStore } from '../../platform/preferenceStore'
import { balancesFor, makeAccounts } from '../../test/reviewFixtures'
import { seedReviewVault } from '../../test/reviewVault'
import { MemoryFileStore } from '../../data/storage/adapters/memory'

const accounts = makeAccounts({ goalType: 'fi' })
const balances = balancesFor(1, { '2024-12': 400000, '2025-12': 460000 })

let store: MemoryFileStore

const api = () =>
  compose({ fileStore: store, clock: systemClock, ids: createIdGenerator(systemClock), prefs: createPreferenceStore() })

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 10, 8))
  store = new MemoryFileStore()
  await seedReviewVault(store, { accounts, balances })
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('calculations.annualReview', () => {
  it('builds the review from the stored balances', async () => {
    const result = await api().calculations.annualReview(2025)

    expect(result.ok && result.value.netWorth.change).toBe(60000)
  })

  it('reviews goals and the profile leniently: an unreadable goals file still gives a review', async () => {
    const readJSON = store.readJSON.bind(store)
    vi.spyOn(store, 'readJSON').mockImplementation(async (path, fallback) => {
      if (path === 'goals.json') throw new Error('denied')
      return readJSON(path, fallback)
    })

    const result = await api().calculations.annualReview(2025)

    expect(result.ok && result.value.goals).toBeDefined()
  })

  it('fails, rather than reviewing an empty folder, when the balances cannot be listed', async () => {
    vi.spyOn(store, 'listFiles').mockRejectedValue(new Error('disk gone'))

    const result = await api().calculations.annualReview(2025)

    expect(result.ok).toBe(false)
  })

  it('fails when the manual log cannot be read', async () => {
    const readJSON = store.readJSON.bind(store)
    vi.spyOn(store, 'readJSON').mockImplementation(async (path, fallback) => {
      if (path.endsWith('savings-tracker-overrides.json')) {
        throw new Error('denied')
      }
      return readJSON(path, fallback)
    })

    const result = await api().calculations.annualReview(2025)

    expect(result.ok).toBe(false)
  })
})

describe('calculations.annualReviewYears', () => {
  it('lists the years with data and the current year, newest first, with the latest December year as default', async () => {
    const result = await api().calculations.annualReviewYears()

    expect(result.ok && result.value).toEqual({ years: [2026, 2025, 2024], defaultYear: 2025 })
  })

  it('still lists the years when the manual log cannot be read', async () => {
    const readJSON = store.readJSON.bind(store)
    vi.spyOn(store, 'readJSON').mockImplementation(async (path, fallback) => {
      if (path.endsWith('savings-tracker-overrides.json')) throw new Error('denied')
      return readJSON(path, fallback)
    })

    const result = await api().calculations.annualReviewYears()

    expect(result.ok && result.value.years).toContain(2025)
  })
})
