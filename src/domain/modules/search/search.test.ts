import { describe, expect, it } from 'vitest'
import { err, ok } from '../../../api/result'
import { createSearchApi, type SearchDeps } from './search'

const snapshot = <T>(value: T) => ok({ value, revision: 'r' })

const deps = (overrides: Partial<SearchDeps> = {}): SearchDeps => ({
  accounts: { list: async () => snapshot([]) },
  goals: { get: async () => snapshot({ financialGoals: [], gwGoals: [] }) },
  budget: { getConfig: async () => snapshot({ version: 1, years: [], categoryGroups: [] }) },
  taxes: {
    listYears: async () => ok([2025, 2024]),
    getYear: async year => snapshot({ items: [{ id: `i${year}`, label: `Item ${year}` }] }) as never,
    getTemplates: async () => snapshot([]),
  },
  tools: { allocationRatios: { get: async () => snapshot([]) } },
  ...overrides,
})

describe('search.indexData', () => {
  it('keys the tax items by year', async () => {
    const result = await createSearchApi(deps()).indexData()

    expect(result.ok && Object.keys(result.value.taxYears ?? {})).toEqual(['2024', '2025'])
  })

  it('leaves out a tax year that cannot be read and keeps the others', async () => {
    const base = deps().taxes
    const api = createSearchApi(
      deps({
        taxes: { ...base, getYear: async year => (year === 2024 ? err('Corrupt', 'bad') : base.getYear(year)) },
      }),
    )

    const result = await api.indexData()

    expect(result.ok && Object.keys(result.value.taxYears ?? {})).toEqual(['2025'])
  })

  it('answers with empty slices when the files cannot be read', async () => {
    const api = createSearchApi(
      deps({
        accounts: { list: async () => err('Corrupt', 'bad') },
        goals: { get: async () => err('Corrupt', 'bad') },
        taxes: {
          listYears: async () => err('Unavailable', 'gone'),
          getYear: async () => err('Unavailable', 'gone'),
          getTemplates: async () => err('Unavailable', 'gone'),
        },
      }),
    )

    const result = await api.indexData()

    expect(result).toEqual(
      ok({
        accounts: [],
        goals: [],
        gwGoals: [],
        categoryGroups: [],
        taxYears: {},
        taxTemplates: [],
        allocationRatios: [],
      }),
    )
  })
})
