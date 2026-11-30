import { describe, expect, it, vi } from 'vitest'
import type { ChangeEvent } from '../../api/events'
import type {
  BudgetConfigData,
  BudgetSummary,
  BudgetTargetsFile,
  CategoryRule,
  SavedFormat,
} from '../../api/modules/budget'
import { MemoryFileStore } from '../../utils/memoryFileStore'
import { openVault } from '../../test/golden/vault'
import { FileStoreAdapter } from '../storage/adapters/fileStoreAdapter'
import { createBudgetRepository } from './budget'

const setup = (store: MemoryFileStore = new MemoryFileStore()) => {
  const events: ChangeEvent[] = []
  const repo = createBudgetRepository({ storage: new FileStoreAdapter(store), emit: e => events.push(e) })
  return { store, repo, events }
}

const config: BudgetConfigData = {
  version: 1,
  years: [2025],
  categoryGroups: [{ id: 'food', name: 'Food', categories: ['Groceries'] }],
}

const targets: BudgetTargetsFile = { version: 1, groups: { food: { history: [{ from: null, monthly: 400 }] } } }

const summary: BudgetSummary = { annualSavings: 12000, saveRate: 20, monthsOfData: 6 }

describe('budget repository: category config', () => {
  it('reads a missing file as an empty config and writes it back announcing the categories scope', async () => {
    const { repo, events } = setup()
    const empty = await repo.loadConfig()
    expect(empty.ok && empty.value.value).toEqual({ version: 1, years: [], categoryGroups: [] })

    expect((await repo.saveConfig(config)).ok).toBe(true)
    const loaded = await repo.loadConfig()
    expect(loaded.ok && loaded.value.value).toEqual(config)
    expect(events).toMatchObject([{ module: 'budget', scope: 'categories', cause: 'local' }])
  })

  it('does not overwrite a file it could not read', async () => {
    const store = new MemoryFileStore()
    await store.writeJSON('budget/categories.json', { categoryGroups: 'nope' })
    const { repo, events } = setup(store)

    const saved = await repo.saveConfig(config)

    expect(!saved.ok && saved.error.code).toBe('Unavailable')
    expect(await store.readJSON('budget/categories.json', null)).toEqual({ categoryGroups: 'nope' })
    expect(events).toEqual([])
  })
})

describe('budget repository: targets', () => {
  it('round-trips the targets announcing the targets scope', async () => {
    const { repo, events } = setup()
    expect((await repo.saveTargets(targets)).ok).toBe(true)
    const loaded = await repo.loadTargets()
    expect(loaded.ok && loaded.value.value).toEqual(targets)
    expect(events).toMatchObject([{ module: 'budget', scope: 'targets', cause: 'local' }])
  })

  it('reports a file that is not valid JSON as Corrupt and refuses to overwrite it', async () => {
    const { repo, events } = setup(openVault('corrupt-targets'))

    const loaded = await repo.loadTargets()
    const saved = await repo.saveTargets(targets)

    expect(!loaded.ok && loaded.error.code).toBe('Corrupt')
    expect(!saved.ok && saved.error.code).toBe('Unavailable')
    expect(events).toEqual([])
  })
})

const format: SavedFormat = {
  id: 'f_01',
  name: 'Checking',
  headerSignature: 'date|description|amount',
  delimiter: ',',
  hasHeader: true,
  columns: { date: 'Date', description: 'Description', amount: 'Amount', debit: null, credit: null, category: null },
  amountMode: 'single',
  signConvention: 'negative-is-spending',
  dateFormat: 'MM/DD/YYYY',
  decimalSeparator: '.',
  lastUsed: '2026-11-08',
}

const rule: CategoryRule = {
  id: 'r_01',
  match: { field: 'description', type: 'contains', value: 'STARBUCKS' },
  category: 'Dining',
  enabled: true,
}

describe('budget repository: saved import formats', () => {
  it('reads a missing file as no formats and round-trips a save announcing the formats scope', async () => {
    const { repo, events, store } = setup()
    const empty = await repo.loadFormats()
    expect(empty.ok && empty.value.value).toEqual([])

    expect((await repo.saveFormats([format])).ok).toBe(true)
    const loaded = await repo.loadFormats()
    expect(loaded.ok && loaded.value.value).toEqual([format])
    expect(await store.readJSON('budget/import-formats.json', null)).toEqual({ schemaVersion: 1, mappings: [format] })
    expect(events).toMatchObject([{ module: 'budget', scope: 'formats', cause: 'local' }])
  })

  it('reads a newer file as UnsupportedVersion and refuses to overwrite it', async () => {
    const store = new MemoryFileStore()
    const newer = { schemaVersion: 2, mappings: [{ anything: true }] }
    await store.writeJSON('budget/import-formats.json', newer)
    const { repo, events } = setup(store)

    const loaded = await repo.loadFormats()
    const saved = await repo.saveFormats([format])

    expect(!loaded.ok && loaded.error.code).toBe('UnsupportedVersion')
    expect(!saved.ok && saved.error.code).toBe('UnsupportedVersion')
    expect(await store.readJSON('budget/import-formats.json', null)).toEqual(newer)
    expect(events).toEqual([])
  })

  it('reads a corrupt file as Corrupt and refuses to overwrite it, even on a store that holds failed writes', async () => {
    const store = new MemoryFileStore()
    await store.writeBinary('budget/import-formats.json', new ArrayBuffer(4))
    const storage = new FileStoreAdapter(store)
    Object.assign(storage.capabilities, { holdsFailedWrites: true })
    const write = vi.spyOn(storage, 'write')
    const repo = createBudgetRepository({ storage, emit: () => {} })

    const loaded = await repo.loadFormats()
    const saved = await repo.saveFormats([format])

    expect(!loaded.ok && loaded.error.code).toBe('Corrupt')
    expect(!saved.ok && saved.error.code).toBe('Corrupt')
    expect(write).not.toHaveBeenCalled()
  })
})

describe('budget repository: category rules', () => {
  it('reads a missing file as no rules and round-trips a save announcing the rules scope', async () => {
    const { repo, events, store } = setup()
    const empty = await repo.loadRules()
    expect(empty.ok && empty.value.value).toEqual([])

    expect((await repo.saveRules([rule])).ok).toBe(true)
    const loaded = await repo.loadRules()
    expect(loaded.ok && loaded.value.value).toEqual([rule])
    expect(await store.readJSON('budget/category-rules.json', null)).toEqual({ schemaVersion: 1, rules: [rule] })
    expect(events).toMatchObject([{ module: 'budget', scope: 'rules', cause: 'local' }])
  })

  it('reads a newer file as UnsupportedVersion and refuses to overwrite it', async () => {
    const store = new MemoryFileStore()
    const newer = { schemaVersion: 2, rules: [] }
    await store.writeJSON('budget/category-rules.json', newer)
    const { repo, events } = setup(store)

    const loaded = await repo.loadRules()
    const saved = await repo.saveRules([rule])

    expect(!loaded.ok && loaded.error.code).toBe('UnsupportedVersion')
    expect(!saved.ok && saved.error.code).toBe('UnsupportedVersion')
    expect(await store.readJSON('budget/category-rules.json', null)).toEqual(newer)
    expect(events).toEqual([])
  })

  it('reads a corrupt file as Corrupt and refuses to overwrite it', async () => {
    const store = new MemoryFileStore()
    await store.writeJSON('budget/category-rules.json', { schemaVersion: 1, rules: 'nope' })
    const { repo } = setup(store)

    const loaded = await repo.loadRules()
    const saved = await repo.saveRules([rule])

    expect(!loaded.ok && loaded.error.code).toBe('Corrupt')
    expect(!saved.ok && saved.error.code).toBe('Corrupt')
    expect(await store.readJSON('budget/category-rules.json', null)).toEqual({ schemaVersion: 1, rules: 'nope' })
  })

  it('never puts a file path in an error message', async () => {
    const store = new MemoryFileStore()
    await store.writeJSON('budget/category-rules.json', { schemaVersion: 2, rules: [] })
    const loaded = await setup(store).repo.loadRules()
    expect(!loaded.ok && loaded.error.message).not.toContain('category-rules.json')
  })
})

describe('budget repository: summary cache', () => {
  it('reads a missing cache as no summary', async () => {
    const loaded = await setup().repo.loadSummary()
    expect(loaded.ok && loaded.value).toBeNull()
  })

  it('round-trips the summary without announcing anything', async () => {
    const { repo, events } = setup()
    expect((await repo.saveSummary(summary)).ok).toBe(true)
    const loaded = await repo.loadSummary()
    expect(loaded.ok && loaded.value).toEqual(summary)
    expect(events).toEqual([])
  })

  it('reads a damaged cache as no summary and replaces it on the next save', async () => {
    const store = new MemoryFileStore()
    await store.writeJSON('budget/summary-cache.json', ['not', 'a', 'summary'])
    const { repo } = setup(store)
    const damaged = await repo.loadSummary()
    expect(damaged.ok && damaged.value).toBeNull()

    expect((await repo.saveSummary(summary)).ok).toBe(true)
    expect(await store.readJSON('budget/summary-cache.json', null)).toEqual(summary)
  })
})
