import { describe, expect, it } from 'vitest'
import type { ChangeEvent } from '../../api/events'
import type { BudgetConfigData, BudgetSummary, BudgetTargetsFile } from '../../api/modules/budget'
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
