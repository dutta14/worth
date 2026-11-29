import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ChangeEvent } from '../api/events'
import { watchLegacyDataChanged } from './legacyEvents'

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
