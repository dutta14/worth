import { describe, it, expect, vi } from 'vitest'
import type { CategoryGroup } from '../../../api/modules/budget'
import { buildBudgetApi } from '../../../test/budgetApi'
import { containsRule } from '../../../test/importHelpers'
import { MemoryFileStore } from '../../../data/storage/adapters/memory'
import { formatContent } from '../../../pages/budget/import/savedFormats'
import { parseFileText } from '../../../pages/budget/import/parseFile'
import { resolveMapping } from '../../../pages/budget/import/mapping'
import f02b from '../../../pages/budget/import/fixtures/F02b-transaction-date.csv?raw'

const RULES = 'budget/category-rules.json'
const FORMATS = 'budget/import-formats.json'
const rules = [containsRule('r_01', 'STARBUCKS', 'Dining'), containsRule('r_02', 'shell', 'Gas')]

const mappingOf = () => {
  const parsed = parseFileText(f02b)
  const draft = {
    amountMode: 'single' as const,
    date: 0,
    description: 1,
    amount: 2,
    debit: null,
    credit: null,
    category: null,
    signConvention: 'negative-is-spending' as const,
    dateFormat: null,
    decimalSeparator: '.' as const,
  }
  const { mapping } = resolveMapping(parsed.detection.dataRecords, draft)
  if (!mapping) throw new Error('no mapping')
  return formatContent('Bank', parsed, mapping)
}

describe('rules', () => {
  it('loads a missing file as an empty list and a saved one as written', async () => {
    const fileStore = new MemoryFileStore()
    const { api } = buildBudgetApi(fileStore)
    const empty = await api.rules.load()
    expect(empty.ok && empty.value.value).toEqual([])
    expect(await api.rules.save(rules)).toEqual({ ok: true, value: undefined })
    expect(await fileStore.readJSON(RULES, null)).toEqual({ schemaVersion: 1, rules })
    const loaded = await api.rules.load()
    expect(loaded.ok && loaded.value.value).toEqual(rules)
  })

  it.each([
    ['corrupt', 'garbage', 'Corrupt'],
    ['an invalid rule', { schemaVersion: 1, rules: [{ id: 'x' }] }, 'Corrupt'],
    ['newer', { schemaVersion: 5, rules: [] }, 'UnsupportedVersion'],
  ])('refuses to load or overwrite a %s file', async (_, content, code) => {
    const fileStore = new MemoryFileStore()
    await fileStore.writeJSON(RULES, content)
    const { api } = buildBudgetApi(fileStore)
    expect(await api.rules.load()).toMatchObject({ ok: false, error: { code } })
    expect(await api.rules.save(rules)).toMatchObject({ ok: false, error: { code } })
    expect(await fileStore.readJSON(RULES, null)).toEqual(content)
  })
})

describe('formats', () => {
  const save = [{ kind: 'save' as const, replaceId: null, content: mappingOf() }]

  it('stamps new formats with the local day from the clock', async () => {
    const fileStore = new MemoryFileStore()
    const { api } = buildBudgetApi(fileStore, { now: new Date(2026, 10, 22, 23, 59) })
    expect((await api.import.saveFormats(save)).ok).toBe(true)
    const loaded = await api.import.loadFormats()
    expect(loaded.ok && loaded.value.value.map(f => [f.name, f.lastUsed])).toEqual([['Bank', '2026-11-22']])
    expect(await fileStore.exists(FORMATS)).toBe(true)
  })

  it('merges into what is on disk now instead of replacing it', async () => {
    const fileStore = new MemoryFileStore()
    const { api } = buildBudgetApi(fileStore)
    await api.import.saveFormats(save)
    await api.import.saveFormats([
      { ...save[0], content: { ...save[0].content, name: 'Other', headerSignature: 'x|y' } },
    ])
    const loaded = await api.import.loadFormats()
    expect(loaded.ok && loaded.value.value.map(f => f.name)).toEqual(['Bank', 'Other'])
  })

  it('never overwrites a corrupt or newer file', async () => {
    const fileStore = new MemoryFileStore()
    const newer = { schemaVersion: 2, mappings: [{ anything: true }] }
    await fileStore.writeJSON(FORMATS, newer)
    const { api } = buildBudgetApi(fileStore)
    const write = vi.spyOn(fileStore, 'writeJSON')
    expect(await api.import.saveFormats(save)).toMatchObject({ ok: false, error: { code: 'UnsupportedVersion' } })
    expect(write).not.toHaveBeenCalled()
    expect(await fileStore.readJSON(FORMATS, null)).toEqual(newer)
  })

  it('reports a failed write', async () => {
    const fileStore = new MemoryFileStore()
    fileStore.writeJSON = async () => {
      throw new Error('disk full')
    }
    const { api } = buildBudgetApi(fileStore)
    const result = await api.import.saveFormats(save)
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.error.message).not.toContain('import-formats')
  })
})

describe('mergeCategories', () => {
  const groups: CategoryGroup[] = [
    { id: 'food', name: 'Food', categories: ['Dining', 'Restaurants', 'Groceries'] },
    { id: 'others', name: 'Others', categories: [] },
    { id: 'removed', name: 'Remove from Budget', categories: [] },
    { id: 'income-others', name: 'Others', categories: [], type: 'income' },
  ]
  const CSV = 'Date,Category,Amount,Description\n2026-10-01,Dining,-4.50,Cafe\n2026-10-02,Groceries,-9.00,Shop'
  const seed = async (fileStore: MemoryFileStore) => {
    await fileStore.writeJSON('budget/categories.json', { version: 1, years: [2026], categoryGroups: groups })
    await fileStore.writeCSV(
      'transactions/2026/2026-10.csv',
      CSV.split('\n').map(line => line.split(',')),
    )
  }

  it('rewrites the rows and the groups, and points the rules at the target', async () => {
    const fileStore = new MemoryFileStore()
    await seed(fileStore)
    await fileStore.writeJSON(RULES, { schemaVersion: 1, rules })
    const { api } = buildBudgetApi(fileStore)

    expect(await api.mergeCategories(['Dining'], 'Restaurants')).toEqual({ ok: true, value: undefined })

    const store = await api.getStore()
    if (!store.ok) throw new Error('store')
    expect(store.value.value.csvs['2026-10'].csv).toContain('Restaurants')
    expect(store.value.value.csvs['2026-10'].csv).not.toContain('Dining')
    expect(store.value.value.categoryGroups?.find(g => g.id === 'food')?.categories).not.toContain('Dining')
    const saved = await api.rules.load()
    expect(saved.ok && saved.value.value.map(r => r.category)).toEqual(['Restaurants', 'Gas'])
  })

  it('does nothing when the only source is the target', async () => {
    const fileStore = new MemoryFileStore()
    const write = vi.spyOn(fileStore, 'writeJSON')
    const { api } = buildBudgetApi(fileStore)
    expect(await api.mergeCategories(['Dining'], 'Dining')).toEqual({ ok: true, value: undefined })
    expect(write).not.toHaveBeenCalled()
  })

  it('writes no rules when none point at a merged category, or when there is no file', async () => {
    const fileStore = new MemoryFileStore()
    await seed(fileStore)
    const { api } = buildBudgetApi(fileStore)
    await api.mergeCategories(['Dining'], 'Restaurants')
    expect(await fileStore.exists(RULES)).toBe(false)

    await fileStore.writeJSON(RULES, { schemaVersion: 1, rules })
    const write = vi.spyOn(fileStore, 'writeJSON')
    await api.mergeCategories(['Travel'], 'Food')
    expect(write.mock.calls.filter(([path]) => path === RULES)).toEqual([])
  })

  it('leaves an unreadable rules file alone and says so', async () => {
    const fileStore = new MemoryFileStore()
    await seed(fileStore)
    await fileStore.writeJSON(RULES, { schemaVersion: 9, rules: [] })
    const { api } = buildBudgetApi(fileStore)
    const result = await api.mergeCategories(['Dining'], 'Restaurants')
    expect(result).toMatchObject({ ok: false, error: { message: expect.stringContaining('unreadable') } })
    expect(await fileStore.readJSON(RULES, null)).toEqual({ schemaVersion: 9, rules: [] })
  })

  it('still follows the rules when the budget files cannot be read', async () => {
    const fileStore = new MemoryFileStore()
    await fileStore.writeJSON(RULES, { schemaVersion: 1, rules })
    const exists = fileStore.exists.bind(fileStore)
    fileStore.exists = async path => {
      if (path === 'budget/categories.json') throw new Error('denied')
      return exists(path)
    }
    const { api } = buildBudgetApi(fileStore)
    const result = await api.mergeCategories(['Dining'], 'Restaurants')
    expect(result.ok).toBe(false)
    const saved = await api.rules.load()
    expect(saved.ok && saved.value.value.map(r => r.category)).toEqual(['Restaurants', 'Gas'])
  })
})
