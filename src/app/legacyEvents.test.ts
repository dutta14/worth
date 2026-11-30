import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ChangeEvent } from '../api/events'
import { InMemoryChangeFeed } from '../data/changeFeed'
import {
  announceToLegacyBudget,
  watchLegacyBudgetChanged,
  watchLegacyBudgetConfig,
  watchLegacyDataChanged,
} from './legacyEvents'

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

  it('ignores the budget-changed events the API announced itself', () => {
    const emit = vi.fn()
    const stop = watchLegacyBudgetChanged(emit)

    window.dispatchEvent(new CustomEvent('budget-changed', { detail: { origin: 'api' } }))
    stop()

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

describe('announceToLegacyBudget', () => {
  it('dispatches budget-changed for a local transactions change made through the API', () => {
    const feed = new InMemoryChangeFeed()
    const heard = vi.fn()
    window.addEventListener('budget-changed', heard)
    const stop = announceToLegacyBudget(feed)

    feed.emit({ module: 'transactions', cause: 'local', revision: 'abc' })
    stop()
    window.removeEventListener('budget-changed', heard)

    expect(heard).toHaveBeenCalledTimes(1)
  })

  it('tags the event for a transactions change as API-origin, so it is not echoed back into the feed', () => {
    const feed = new InMemoryChangeFeed()
    const heard = vi.fn()
    window.addEventListener('budget-changed', heard)
    const stop = announceToLegacyBudget(feed)

    feed.emit({ module: 'transactions', cause: 'local', revision: 'abc' })
    stop()
    window.removeEventListener('budget-changed', heard)

    expect((heard.mock.calls[0][0] as CustomEvent).detail).toEqual({ origin: 'api' })
  })

  it.each([
    ['a change that came from the old code', { module: 'transactions', cause: 'local', revision: 'legacy-budget-1' }],
    ['an external change', { module: 'transactions', cause: 'external', revision: 'abc' }],
    ['another module', { module: 'accounts', cause: 'local', revision: 'abc' }],
  ] as const)('does not dispatch for %s', (_name, event) => {
    const feed = new InMemoryChangeFeed()
    const heard = vi.fn()
    window.addEventListener('budget-changed', heard)
    const stop = announceToLegacyBudget(feed)

    feed.emit(event)
    stop()
    window.removeEventListener('budget-changed', heard)

    expect(heard).not.toHaveBeenCalled()
  })

  it('dispatches budget-changed tagged as API-origin for a local change of the category config', () => {
    const feed = new InMemoryChangeFeed()
    const heard = vi.fn()
    window.addEventListener('budget-changed', heard)
    const stop = announceToLegacyBudget(feed)

    feed.emit({ module: 'budget', scope: 'categories', cause: 'local', revision: 'abc' })
    stop()
    window.removeEventListener('budget-changed', heard)

    expect(heard).toHaveBeenCalledTimes(1)
    expect((heard.mock.calls[0][0] as CustomEvent).detail).toEqual({ origin: 'api' })
  })

  it.each(['targets', 'summary', undefined])('does not dispatch for a budget change of scope %s', scope => {
    const feed = new InMemoryChangeFeed()
    const heard = vi.fn()
    window.addEventListener('budget-changed', heard)
    const stop = announceToLegacyBudget(feed)

    feed.emit({ module: 'budget', scope, cause: 'local', revision: 'abc' })
    stop()
    window.removeEventListener('budget-changed', heard)

    expect(heard).not.toHaveBeenCalled()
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
