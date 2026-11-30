import { describe, expect, it, vi } from 'vitest'
import { EMPTY_SAFETY_SNAPSHOT, MODULE_NAMES } from '../api'
import { systemClock } from '../platform/clock'
import { createIdGenerator } from '../platform/idGenerator'
import { createPreferenceStore } from '../platform/preferenceStore'
import { MemoryFileStore } from '../data/storage/adapters/memory'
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

  it('reports a vault without the safety net as healthy and empty, and refuses refs it never handed out', async () => {
    const { backups, health } = build()
    expect(health.snapshot()).toBe(EMPTY_SAFETY_SNAPSHOT)
    expect(health.hasUnsavedWork()).toBe(false)
    await expect(backups.list()).resolves.toEqual({ ok: true, value: [] })
    const forged = { label: 'accounts.json', key: 'accounts.json' }
    await expect(health.resolveCorrupt(forged, 'start-fresh')).resolves.toMatchObject({
      ok: false,
      error: { code: 'NotFound' },
    })
    await expect(health.resolveExternal(forged, 'reload')).resolves.toMatchObject({
      ok: false,
      error: { code: 'NotFound' },
    })
  })

  it('answers nested unmigrated calls too', async () => {
    const stub = notMigrated<{ nested: { deeper: () => Promise<{ ok: boolean }> } }>('example')
    const result = await stub.nested.deeper()
    expect(result.ok).toBe(false)
  })

  it('hands out new ids for loans (milliseconds) and ratios (unique strings)', () => {
    const { tools } = build()
    expect(tools.paydownLoans.newId()).toBeGreaterThan(1_600_000_000_000)
    const ratioIds = new Set([tools.allocationRatios.newId(), tools.allocationRatios.newId()])
    expect(ratioIds.size).toBe(2)
  })

  it('wires subscribe to a working change feed', () => {
    const handler = vi.fn()
    const unsubscribe = build().subscribe(handler)
    expect(typeof unsubscribe).toBe('function')
    unsubscribe()
  })

  it('tells unfiltered subscribers when growth settings change, and module-filtered ones nothing', () => {
    localStorage.clear()
    const api = build()
    const all = vi.fn()
    const toolsOnly = vi.fn()
    const offAll = api.subscribe(all)
    const offTools = api.subscribe(toolsOnly, { modules: ['tools'] })
    api.tools.growthSettings.update({ inflation: 4 })
    expect(all).toHaveBeenCalledWith(expect.objectContaining({ module: 'preferences', scope: 'goal-growth-settings' }))
    expect(toolsOnly).not.toHaveBeenCalled()
    offAll()
    offTools()
    api.tools.growthSettings.update({ inflation: 5 })
    expect(all).toHaveBeenCalledTimes(1)
    localStorage.clear()
  })

  it('reports a profile change made behind its back to subscribers, only while someone listens', async () => {
    const fileStore = new MemoryFileStore()
    const api = compose({
      fileStore,
      clock: systemClock,
      ids: createIdGenerator(systemClock),
      prefs: createPreferenceStore(),
    })
    const handler = vi.fn()
    const off = api.subscribe(handler, { modules: ['profile'] })
    await fileStore.writeJSON('profile.json', { name: 'Remote', avatarDataUrl: '', birthday: '' })
    await vi.waitFor(() =>
      expect(handler).toHaveBeenCalledWith(expect.objectContaining({ module: 'profile', cause: 'external' })),
    )
    off()
    handler.mockClear()
    await fileStore.writeJSON('profile.json', { name: 'Later', avatarDataUrl: '', birthday: '' })
    await new Promise(resolve => setTimeout(resolve, 0))
    expect(handler).not.toHaveBeenCalled()
  })

  it('tells subscribers about a profile update made through the API', async () => {
    const api = build()
    const handler = vi.fn()
    const off = api.subscribe(handler, { modules: ['profile'] })
    await api.profile.update({ name: 'Jordan' })
    expect(handler).toHaveBeenCalledWith(expect.objectContaining({ module: 'profile', cause: 'local' }))
    off()
  })

  it('does not listen to any window event for data changes, and reports an outside rewrite of the budget config as external', () => {
    const store = new MemoryFileStore()
    const api = compose({
      fileStore: store,
      clock: systemClock,
      ids: createIdGenerator(systemClock),
      prefs: createPreferenceStore(),
    })
    const add = vi.spyOn(window, 'addEventListener')
    const handler = vi.fn()
    const off = api.subscribe(handler, { modules: ['transactions'] })
    expect(add.mock.calls.filter(([type]) => type === 'budget-changed')).toHaveLength(0)
    add.mockRestore()

    window.dispatchEvent(new Event('budget-changed'))
    expect(handler).not.toHaveBeenCalled()

    store.announce('budget/categories.json')
    off()
    store.announce('budget/categories.json')
    expect(handler).toHaveBeenCalledTimes(1)
    expect(handler).toHaveBeenCalledWith(expect.objectContaining({ module: 'transactions', cause: 'external' }))
  })
})

describe('notMigrated', () => {
  it('is not thenable and has no symbol properties', () => {
    const stub = notMigrated<Record<string, unknown>>('x')
    expect(stub.then).toBeUndefined()
    expect((stub as unknown as Record<symbol, unknown>)[Symbol.iterator]).toBeUndefined()
  })
})
