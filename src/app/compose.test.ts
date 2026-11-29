import { describe, expect, it, vi } from 'vitest'
import { MODULE_NAMES } from '../api'
import { systemClock } from '../platform/clock'
import { createIdGenerator } from '../platform/idGenerator'
import { createPreferenceStore } from '../platform/preferenceStore'
import { MemoryFileStore } from '../utils/memoryFileStore'
import { compose, notMigrated } from './compose'

const build = () =>
  compose({
    fileStore: new MemoryFileStore(),
    clock: systemClock,
    ids: createIdGenerator(systemClock),
    prefs: createPreferenceStore(),
  })

describe('compose', () => {
  it('provides every module and every pure service of the Domain API', () => {
    const api = build() as unknown as Record<string, unknown>
    for (const name of [...MODULE_NAMES, 'calculations', 'search', 'drive', 'backups', 'health']) {
      expect(api[name], name).toBeDefined()
    }
    expect(typeof api.subscribe).toBe('function')
  })

  it('answers an unmigrated call with an Internal error instead of throwing', async () => {
    const api = build()
    await expect(api.accounts.list()).resolves.toEqual({
      ok: false,
      error: { code: 'Internal', message: 'module not migrated yet', module: undefined },
    })
  })

  it('answers nested unmigrated calls too', async () => {
    const result = await build().budget.import.loadFormats()
    expect(result.ok).toBe(false)
  })

  it('wires subscribe to a working change feed', () => {
    const handler = vi.fn()
    const unsubscribe = build().subscribe(handler)
    expect(typeof unsubscribe).toBe('function')
    unsubscribe()
  })
})

describe('notMigrated', () => {
  it('is not thenable and has no symbol properties', () => {
    const stub = notMigrated<Record<string, unknown>>('x')
    expect(stub.then).toBeUndefined()
    expect((stub as unknown as Record<symbol, unknown>)[Symbol.iterator]).toBeUndefined()
  })
})
