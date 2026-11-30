import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ChangeEvent } from '../../../api/events'
import type { BudgetStore, BudgetTargetsFile, CategoryGroup } from '../../../api/modules/budget'
import { createBudgetRepository } from '../../../data/repositories/budget'
import { createTransactionsRepository } from '../../../data/repositories/transactions'
import { FileStoreAdapter } from '../../../data/storage/adapters/fileStoreAdapter'
import { openVault, snapshotFiles } from '../../../test/golden/vault'
import { parseCSV as parseCSVRows, serializeCSV } from '../../../utils/csvUtils'
import { MemoryFileStore } from '../../../data/storage/adapters/memory'
import { createBudgetApi } from './budget'

const DEFAULT_INCOME_GROUPS: CategoryGroup[] = [{ id: 'income-others', name: 'Others', categories: [], type: 'income' }]

const DEFAULT_GROUPS: CategoryGroup[] = [
  { id: 'others', name: 'Others', categories: [] },
  { id: 'removed', name: 'Remove from Budget', categories: [] },
  ...DEFAULT_INCOME_GROUPS,
]

const CSV_TEXT = 'Date,Category,Amount\n2025-01-01,Groceries,-100\n2025-01-02,Salary,5000'

let ms: MemoryFileStore
let events: ChangeEvent[]

const setup = (store: MemoryFileStore = ms) => {
  const storage = new FileStoreAdapter(store)
  const emit = (e: ChangeEvent) => events.push(e)
  const budget = createBudgetRepository({ storage, emit })
  const transactions = createTransactionsRepository({
    storage,
    emit,
    extraYears: async () => {
      const config = await budget.loadConfig()
      return config.ok ? config.value.value.years : []
    },
  })
  return createBudgetApi({ budget, transactions, clock: { now: () => new Date(2026, 10, 22, 9) } })
}

beforeEach(() => {
  ms = new MemoryFileStore()
  events = []
})

async function seedCategories(data: { version?: number; years: number[]; categoryGroups: CategoryGroup[] }) {
  await ms.writeJSON('budget/categories.json', { version: 1, ...data })
}

async function seedCSV(monthKey: string, csvText: string) {
  const year = parseInt(monthKey.split('-')[0], 10)
  await ms.writeCSV(`transactions/${year}/${monthKey}.csv`, parseCSVRows(csvText))
}

const storeOf = async (api: ReturnType<typeof setup>): Promise<BudgetStore> => {
  const result = await api.getStore()
  if (!result.ok) throw new Error(result.error.message)
  return result.value.value
}

describe('getStore', () => {
  it('returns an empty store with default groups when nothing is stored', async () => {
    const store = await storeOf(setup())
    expect(store.csvs).toEqual({})
    expect(store.years).toEqual([])
    expect(store.categoryGroups?.filter(g => g.type === 'income')).toEqual(DEFAULT_INCOME_GROUPS)
  })

  it('loads CSVs from the months and categories from categories.json', async () => {
    await seedCategories({
      years: [2025],
      categoryGroups: [{ id: 'food', name: 'Food', categories: ['Groceries'] }, ...DEFAULT_GROUPS],
    })
    await seedCSV('2025-01', CSV_TEXT)

    const store = await storeOf(setup())
    expect(store.csvs['2025-01'].csv).toBe(serializeCSV(parseCSVRows(CSV_TEXT)))
    expect(store.years).toEqual([2025])
    expect(store.categoryGroups!.find(g => g.id === 'food')).toBeTruthy()
    expect(store.categoryGroups?.filter(g => g.type === 'income')).toEqual(DEFAULT_INCOME_GROUPS)
  })

  it('sets uploadedAt to empty string for all loaded months', async () => {
    await seedCategories({ years: [2025], categoryGroups: DEFAULT_GROUPS })
    await seedCSV('2025-03', CSV_TEXT)

    const store = await storeOf(setup())
    expect(store.csvs['2025-03'].uploadedAt).toBe('')
  })

  it('skips empty CSV files', async () => {
    await seedCategories({ years: [2025], categoryGroups: DEFAULT_GROUPS })
    await ms.writeCSV('transactions/2025/2025-01.csv', [])

    const store = await storeOf(setup())
    expect(store.csvs['2025-01']).toBeUndefined()
  })

  it('configs is always empty object', async () => {
    expect((await storeOf(setup())).configs).toEqual({})
  })

  it('answers a Result error instead of an empty store when the categories file is unparseable', async () => {
    const result = await setup(openVault('corrupt-budget')).getStore()
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.error.code).toBe('Corrupt')
  })

  it('answers a Result error when a month cannot be read', async () => {
    await seedCategories({ years: [2025], categoryGroups: DEFAULT_GROUPS })
    await seedCSV('2025-01', CSV_TEXT)
    vi.spyOn(ms, 'readCSV').mockRejectedValue(new Error('disk gone'))

    const result = await setup().getStore()
    expect(result.ok).toBe(false)
  })

  it('changes its revision when a month changes', async () => {
    await seedCategories({ years: [2025], categoryGroups: DEFAULT_GROUPS })
    await seedCSV('2025-01', CSV_TEXT)
    const api = setup()
    const first = await api.getStore()
    await seedCSV('2025-01', `${CSV_TEXT}\n2025-01-03,Coffee,-4`)
    const second = await api.getStore()
    expect(first.ok && second.ok && first.value.revision !== second.value.revision).toBe(true)
  })
})

describe('saveStore', () => {
  it('writes CSVs to transactions/{year}/{month}.csv and categories.json', async () => {
    const store: BudgetStore = {
      csvs: { '2025-03': { month: '2025-03', csv: CSV_TEXT, uploadedAt: '' } },
      configs: {},
      years: [2025],
      categoryGroups: DEFAULT_GROUPS,
    }
    expect((await setup().saveStore(store)).ok).toBe(true)

    const config = await ms.readJSON<{ years: number[] }>('budget/categories.json', { years: [] })
    expect(config.years).toEqual([2025])
    expect(await ms.exists('transactions/2025/2025-03.csv')).toBe(true)
  })

  it('derives years from store.csvs keys as well as store.years', async () => {
    const store: BudgetStore = {
      csvs: { '2024-06': { month: '2024-06', csv: CSV_TEXT, uploadedAt: '' } },
      configs: {},
      years: [2025],
      categoryGroups: DEFAULT_GROUPS,
    }
    await setup().saveStore(store)
    const config = await ms.readJSON<{ years: number[] }>('budget/categories.json', { years: [] })
    expect(config.years).toContain(2024)
    expect(config.years).toContain(2025)
  })

  it('preserves existing CSV files not in store.csvs', async () => {
    await seedCSV('2025-01', CSV_TEXT)
    await seedCategories({ years: [2025], categoryGroups: DEFAULT_GROUPS })

    const store: BudgetStore = {
      csvs: { '2025-02': { month: '2025-02', csv: CSV_TEXT, uploadedAt: '' } },
      configs: {},
      years: [2025],
      categoryGroups: DEFAULT_GROUPS,
    }
    await setup().saveStore(store)

    expect(await ms.exists('transactions/2025/2025-01.csv')).toBe(true)
    expect(await ms.exists('transactions/2025/2025-02.csv')).toBe(true)
  })

  it('round-trips: a saved store can be read back', async () => {
    const original: BudgetStore = {
      csvs: { '2025-05': { month: '2025-05', csv: CSV_TEXT, uploadedAt: '' } },
      configs: {},
      years: [2025],
      categoryGroups: [{ id: 'food', name: 'Food', categories: ['Groceries'] }, ...DEFAULT_GROUPS],
    }
    const api = setup()
    await api.saveStore(original)
    const loaded = await storeOf(api)
    expect(loaded.years).toEqual([2025])
    expect(loaded.csvs['2025-05']).toBeTruthy()
    expect(loaded.categoryGroups!.find(g => g.id === 'food')).toBeTruthy()
  })

  it('announces the category config to the change feed', async () => {
    await setup().saveStore({ csvs: {}, configs: {}, years: [], categoryGroups: DEFAULT_GROUPS })
    expect(events.some(e => e.module === 'budget' && e.scope === 'categories' && e.cause === 'local')).toBe(true)
  })

  it('answers Stale and writes nothing when the expected revision is out of date', async () => {
    await seedCategories({ years: [2025], categoryGroups: DEFAULT_GROUPS })
    const api = setup()
    const read = await api.getStore()
    await seedCSV('2025-01', CSV_TEXT)
    const before = snapshotFiles(ms)

    const result = await api.saveStore(await storeOf(api), {
      expectedRevision: read.ok ? read.value.revision : '',
    })

    expect(result.ok === false && result.error.code).toBe('Stale')
    expect([...snapshotFiles(ms).keys()]).toEqual([...before.keys()])
  })

  it('refuses to overwrite an unreadable categories file and leaves it alone', async () => {
    const store = openVault('corrupt-budget')
    const before = snapshotFiles(store)
    const result = await setup(store).saveStore({ csvs: {}, configs: {}, years: [], categoryGroups: DEFAULT_GROUPS })
    expect(result.ok).toBe(false)
    expect(snapshotFiles(store).get('budget/categories.json')).toBe(before.get('budget/categories.json'))
  })
})

describe('saveMonths', () => {
  it('writes only the named months and still rewrites the category config', async () => {
    await seedCSV('2025-01', CSV_TEXT)
    const api = setup()
    const store = await storeOf(api)
    const next: BudgetStore = {
      ...store,
      csvs: {
        ...store.csvs,
        '2025-01': { month: '2025-01', csv: 'Date,Category,Amount\n2025-01-09,Rent,-1', uploadedAt: '' },
        '2025-02': { month: '2025-02', csv: CSV_TEXT, uploadedAt: '' },
      },
    }

    expect((await api.saveMonths(next, ['2025-01'])).ok).toBe(true)

    expect(await ms.exists('transactions/2025/2025-02.csv')).toBe(false)
    expect((await storeOf(api)).csvs['2025-01'].csv).toContain('Rent')
    expect(await ms.exists('budget/categories.json')).toBe(true)
  })

  it('does not write the category config when a month fails to save', async () => {
    await seedCategories({ years: [2025], categoryGroups: DEFAULT_GROUPS })
    const api = setup()
    const store = await storeOf(api)
    vi.spyOn(ms, 'writeCSV').mockRejectedValue(new Error('disk full'))
    const before = snapshotFiles(ms).get('budget/categories.json')

    const result = await api.saveMonths(
      { ...store, csvs: { '2025-01': { month: '2025-01', csv: CSV_TEXT, uploadedAt: '' } } },
      ['2025-01'],
    )

    expect(result.ok).toBe(false)
    expect(snapshotFiles(ms).get('budget/categories.json')).toBe(before)
  })
})

describe('getConfig', () => {
  it('returns an empty config with the default groups when nothing is stored', async () => {
    const result = await setup().getConfig()
    expect(result.ok && result.value.value.version).toBe(1)
    expect(result.ok && result.value.value.years).toEqual([])
    expect(result.ok && result.value.value.categoryGroups.map(g => g.id)).toEqual([
      'others',
      'removed',
      'income-others',
    ])
  })

  it('loads a saved config', async () => {
    const api = setup()
    await api.saveConfig({ version: 1, years: [2024, 2025], categoryGroups: [] })
    const config = await api.getConfig()
    expect(config.ok && config.value.value.years).toEqual([2024, 2025])
  })

  it('merges legacy income groups from incomeCategoryGroups', async () => {
    await ms.writeJSON('budget/categories.json', {
      version: 1,
      years: [2025],
      categoryGroups: [{ id: 'salary', name: 'Salary', categories: ['Paycheck'], type: 'income' }],
      incomeCategoryGroups: [
        { id: 'salary', name: '', categories: ['Bonus'] },
        { id: 'commissions', name: 'Commissions', categories: ['Commission'] },
      ],
    })

    const config = await setup().getConfig()
    expect(config.ok && config.value.value.version).toBe(1)
    expect(config.ok && config.value.value.categoryGroups).toEqual(
      expect.arrayContaining([
        { id: 'salary', name: 'Salary', categories: ['Paycheck', 'Bonus'], type: 'income' },
        { id: 'commissions', name: 'Commissions', categories: ['Commission'], type: 'income' },
      ]),
    )
  })

  it('falls back a missing version and years', async () => {
    await ms.writeJSON('budget/categories.json', {
      categoryGroups: [{ id: 'food', name: 'Food', categories: ['Groceries'] }],
    })

    const config = await setup().getConfig()
    expect(config.ok && config.value.value.version).toBe(1)
    expect(config.ok && config.value.value.years).toEqual([])
  })

  it('migrates per-month configs onto the global groups on read', async () => {
    await ms.writeJSON('budget/categories.json', {
      version: 1,
      years: [2025],
      categoryGroups: [{ id: 'food', name: 'Food', categories: ['Groceries'] }],
    })
    const config = await setup().getConfig()
    expect(config.ok && config.value.value.categoryGroups.map(g => g.id)).toEqual([
      'food',
      'others',
      'removed',
      'income-others',
    ])
  })
})

describe('saveConfig', () => {
  it('writes normalized config to budget/categories.json', async () => {
    await setup().saveConfig({ version: 1, years: [2024], categoryGroups: DEFAULT_GROUPS })
    const raw = await ms.readJSON<{ years: number[]; categoryGroups: CategoryGroup[] }>('budget/categories.json', {
      years: [],
      categoryGroups: [],
    })
    expect(raw.years).toEqual([2024])
    expect(raw.categoryGroups.find(g => g.id === 'others')).toBeTruthy()
  })

  it('normalizes the legacy shape on write: no incomeCategoryGroups key is kept', async () => {
    await ms.writeJSON('budget/categories.json', {
      version: 1,
      years: [2025],
      categoryGroups: [],
      incomeCategoryGroups: [{ id: 'salary', name: 'Salary', categories: ['Bonus'] }],
    })
    const api = setup()
    const config = await api.getConfig()
    if (!config.ok) throw new Error('unreadable')
    await api.saveConfig(config.value.value)

    const raw = await ms.readJSON<Record<string, unknown>>('budget/categories.json', {})
    expect(raw).not.toHaveProperty('incomeCategoryGroups')
    expect((raw.categoryGroups as CategoryGroup[]).find(g => g.id === 'salary')).toEqual({
      id: 'salary',
      name: 'Salary',
      categories: ['Bonus'],
      type: 'income',
    })
  })
})

describe('targets', () => {
  const SAMPLE: BudgetTargetsFile = {
    version: 1,
    groups: { dining: { label: 'Dining', history: [{ from: null, monthly: 500 }] } },
  }

  it('reads an empty file when budget/targets.json does not exist, writing nothing', async () => {
    const write = vi.spyOn(ms, 'writeJSON')
    const result = await setup().getTargets()
    expect(result.ok && result.value.value).toEqual({ version: 1, groups: {} })
    expect(write).not.toHaveBeenCalled()
  })

  it('loads an existing file', async () => {
    await ms.writeJSON('budget/targets.json', SAMPLE)
    const result = await setup().getTargets()
    expect(result.ok && result.value.value).toEqual(SAMPLE)
  })

  it('normalizes entries on load', async () => {
    await ms.writeJSON('budget/targets.json', {
      version: 1,
      groups: {
        dining: {
          history: [
            { from: '2026-11', monthly: 600 },
            { from: null, monthly: 500 },
            { from: 'bad', monthly: 1 },
          ],
        },
        broken: 'nope',
      },
    })
    const result = await setup().getTargets()
    expect(result.ok && result.value.value).toEqual({
      version: 1,
      groups: {
        dining: {
          history: [
            { from: null, monthly: 500 },
            { from: '2026-11', monthly: 600 },
          ],
        },
      },
    })
  })

  it('answers Corrupt for a file that is not JSON', async () => {
    const result = await setup(openVault('corrupt-targets')).getTargets()
    expect(result.ok === false && result.error.code).toBe('Corrupt')
  })

  it('answers Corrupt for a newer version', async () => {
    await ms.writeJSON('budget/targets.json', { version: 2, groups: {} })
    const result = await setup().getTargets()
    expect(result.ok === false && result.error.code).toBe('Corrupt')
  })

  it.each([[[]], ['text'], [{ version: 1 }]])('answers Corrupt for the wrong shape %j', async content => {
    await ms.writeJSON('budget/targets.json', content)
    const result = await setup().getTargets()
    expect(result.ok === false && result.error.code).toBe('Corrupt')
  })

  it('writes the file to budget/targets.json and announces it', async () => {
    expect((await setup().saveTargets(SAMPLE)).ok).toBe(true)
    expect(await ms.readJSON('budget/targets.json', null)).toEqual(SAMPLE)
    expect(events).toEqual([expect.objectContaining({ module: 'budget', scope: 'targets', cause: 'local' })])
  })

  it('overwrites a readable file', async () => {
    await ms.writeJSON('budget/targets.json', SAMPLE)
    const next = { version: 1, groups: {} } satisfies BudgetTargetsFile
    expect((await setup().saveTargets(next)).ok).toBe(true)
    expect(await ms.readJSON('budget/targets.json', null)).toEqual(next)
  })

  it('normalizes on save', async () => {
    await setup().saveTargets({
      version: 1,
      groups: { g: { history: [{ from: null, monthly: 10.004 }] } },
    })
    expect(await ms.readJSON('budget/targets.json', null)).toEqual({
      version: 1,
      groups: { g: { history: [{ from: null, monthly: 10 }] } },
    })
  })

  it('answers Validation for targets that cannot be normalized and writes nothing', async () => {
    const write = vi.spyOn(ms, 'writeJSON')
    const result = await setup().saveTargets({ version: 2, groups: {} } as never)
    expect(result.ok === false && result.error.code).toBe('Validation')
    expect(write).not.toHaveBeenCalled()
  })

  it('refuses to overwrite a file from a newer version', async () => {
    const newer = { version: 2, groups: { dining: { history: [{ from: null, monthly: 1 }], extra: true } } }
    await ms.writeJSON('budget/targets.json', newer)
    const result = await setup().saveTargets(SAMPLE)
    expect(result.ok === false && result.error.code).toBe('Corrupt')
    expect(await ms.readJSON('budget/targets.json', null)).toEqual(newer)
  })

  it('refuses to overwrite a corrupt file and leaves its bytes alone', async () => {
    const store = openVault('corrupt-targets')
    const before = snapshotFiles(store).get('budget/targets.json')
    const result = await setup(store).saveTargets(SAMPLE)
    expect(result.ok === false && result.error.code).toBe('Corrupt')
    expect(snapshotFiles(store).get('budget/targets.json')).toBe(before)
  })

  it('answers a failed write as an error so callers can roll back', async () => {
    vi.spyOn(ms, 'writeJSON').mockRejectedValue(new Error('disk full'))
    const result = await setup().saveTargets(SAMPLE)
    expect(result.ok).toBe(false)
  })
})

describe('summary', () => {
  const SUMMARY = { annualSavings: 1200, saveRate: 12.5, monthsOfData: 2, totalIncome: 9600, totalExpense: 8400 }

  it('is no summary until one is saved', async () => {
    const result = await setup().getSummary()
    expect(result).toEqual({ ok: true, value: null })
  })

  it('round-trips a saved summary and announces nothing', async () => {
    const api = setup()
    expect((await api.saveSummary(SUMMARY)).ok).toBe(true)
    const result = await api.getSummary()
    expect(result.ok && result.value).toEqual(SUMMARY)
    expect(events).toEqual([])
  })
})
