import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ChangeEvent } from '../api/events'
import { watchLegacyBudgetChanged, watchLegacyBudgetConfig, watchLegacyDataChanged } from './legacyEvents'

describe('watchLegacyBudgetChanged', () => {
  it('turns the budget-changed window event into local changes for budget and transactions', () => {
    const events: ChangeEvent[] = []
    const stop = watchLegacyBudgetChanged(event => events.push(event))

    window.dispatchEvent(new Event('budget-changed'))
    stop()

    expect(events.map(e => [e.module, e.scope, e.cause])).toEqual([
      ['budget', 'categories', 'local'],
      ['transactions', undefined, 'local'],
    ])
    expect(events.every(e => e.revision.startsWith('legacy-'))).toBe(true)
  })

  it('stops forwarding once stopped', () => {
    const emit = vi.fn()
    watchLegacyBudgetChanged(emit)()
    window.dispatchEvent(new Event('budget-changed'))
    expect(emit).not.toHaveBeenCalled()
  })
})

describe('watchLegacyBudgetConfig', () => {
  it('reports a change of the category config file as an external change', () => {
    const events: ChangeEvent[] = []
    let fire = () => {}
    const watch = vi.fn((_path: string, cb: () => void) => {
      fire = cb
      return () => {}
    })
    watchLegacyBudgetConfig({ watch }, event => events.push(event))
    fire()

    expect(watch).toHaveBeenCalledWith('budget/categories.json', expect.any(Function))
    expect(events.map(e => [e.module, e.cause])).toEqual([
      ['budget', 'external'],
      ['transactions', 'external'],
    ])
  })

  it('does nothing on storage that cannot watch', () => {
    expect(() => watchLegacyBudgetConfig({}, vi.fn())()).not.toThrow()
  })
})

describe('watchLegacyDataChanged', () => {
  afterEach(() => vi.restoreAllMocks())

  it('turns a window data-changed event into an external change for accounts and balances', () => {
    const events: ChangeEvent[] = []
    const stop = watchLegacyDataChanged(event => events.push(event))

    window.dispatchEvent(new Event('data-changed'))
    stop()

    expect(events.map(e => [e.module, e.cause])).toEqual([
      ['accounts', 'external'],
      ['balances', 'external'],
    ])
  })

  it('gives each dispatch its own revision', () => {
    const revisions: string[] = []
    const stop = watchLegacyDataChanged(event => revisions.push(event.revision))

    window.dispatchEvent(new Event('data-changed'))
    window.dispatchEvent(new Event('data-changed'))
    stop()

    expect(new Set(revisions).size).toBe(2)
  })

  it('stops forwarding once stopped', () => {
    const emit = vi.fn()
    watchLegacyDataChanged(emit)()

    window.dispatchEvent(new Event('data-changed'))

    expect(emit).not.toHaveBeenCalled()
  })
})
