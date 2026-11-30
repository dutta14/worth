import { describe, it, expect } from 'vitest'
import { buildBudgetApi } from '../../../test/budgetApi'
import { containsRule, RULES_PATH } from '../../../test/importHelpers'
import { MemoryFileStore } from '../../../data/storage/adapters/memory'
import { loadRules, saveRules as saveRulesTo } from './importStorage'

const rules = [containsRule('r_01', 'STARBUCKS', 'Dining'), containsRule('r_02', 'shell', 'Gas')]

const load = (store: MemoryFileStore) => loadRules(buildBudgetApi(store).api)
const saveRules = (store: MemoryFileStore, next: typeof rules) => saveRulesTo(buildBudgetApi(store).api, next)

describe('loadRules', () => {
  it('treats a missing file as an empty list', async () => {
    const result = await load(new MemoryFileStore())
    expect(result).toEqual({ state: 'ready', file: { schemaVersion: 1, rules: [] } })
  })

  it('reads a saved file', async () => {
    const store = new MemoryFileStore()
    await store.writeJSON(RULES_PATH, { schemaVersion: 1, rules })
    expect(await load(store)).toEqual({ state: 'ready', file: { schemaVersion: 1, rules } })
  })

  it.each([
    ['a corrupt file', 'garbage', 'corrupt'],
    ['an invalid rule', { schemaVersion: 1, rules: [{ id: 'x' }] }, 'corrupt'],
    ['a newer schema', { schemaVersion: 2, rules: [] }, 'newer'],
  ])('reports %s as unreadable', async (_, content, reason) => {
    const store = new MemoryFileStore()
    await store.writeJSON(RULES_PATH, content)
    expect(await load(store)).toEqual({ state: 'unreadable', reason })
  })

  it('reports a file that cannot be read at all as corrupt', async () => {
    const store = new MemoryFileStore()
    store.exists = async () => {
      throw new Error('denied')
    }
    expect(await load(store)).toEqual({ state: 'unreadable', reason: 'corrupt' })
  })
})

describe('saveRules', () => {
  it('writes the ordered list with the schema version', async () => {
    const store = new MemoryFileStore()
    expect(await saveRules(store, rules)).toEqual({ ok: true })
    expect(await store.readJSON(RULES_PATH, null)).toEqual({ schemaVersion: 1, rules })
  })

  it.each([
    ['corrupt', 'garbage'],
    ['newer', { schemaVersion: 5, rules: [] }],
  ])('never overwrites a %s file', async (_, content) => {
    const store = new MemoryFileStore()
    await store.writeJSON(RULES_PATH, content)
    expect(await saveRules(store, rules)).toEqual({ ok: false, reason: 'unreadable' })
    expect(await store.readJSON(RULES_PATH, null)).toEqual(content)
  })

  it('reports a failed write', async () => {
    const store = new MemoryFileStore()
    store.writeJSON = async () => {
      throw new Error('disk full')
    }
    expect(await saveRules(store, rules)).toEqual({ ok: false, reason: 'write' })
  })
})
