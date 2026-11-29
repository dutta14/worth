import { describe, expect, it, vi } from 'vitest'
import type { ChangeEvent } from '../api/events'
import { InMemoryChangeFeed } from './changeFeed'

const event = (module: ChangeEvent['module'], scope?: string): ChangeEvent => ({
  module,
  scope,
  cause: 'local',
  revision: 'r1',
})

describe('InMemoryChangeFeed', () => {
  it('delivers every event to an unfiltered subscriber', () => {
    const feed = new InMemoryChangeFeed()
    const handler = vi.fn()
    feed.subscribe(handler)
    feed.emit(event('accounts'))
    feed.emit(event('preferences'))
    expect(handler).toHaveBeenCalledTimes(2)
  })

  it('delivers only the requested modules to a filtered subscriber', () => {
    const feed = new InMemoryChangeFeed()
    const handler = vi.fn()
    feed.subscribe(handler, { modules: ['budget'] })
    feed.emit(event('accounts'))
    feed.emit(event('budget', '2024-01'))
    expect(handler).toHaveBeenCalledTimes(1)
    expect(handler).toHaveBeenCalledWith(event('budget', '2024-01'))
  })

  it('does not deliver preference events to a module-filtered subscriber', () => {
    const feed = new InMemoryChangeFeed()
    const handler = vi.fn()
    feed.subscribe(handler, { modules: ['profile'] })
    feed.emit(event('preferences'))
    expect(handler).not.toHaveBeenCalled()
  })

  it('stops delivering after unsubscribe', () => {
    const feed = new InMemoryChangeFeed()
    const handler = vi.fn()
    const unsubscribe = feed.subscribe(handler)
    unsubscribe()
    feed.emit(event('accounts'))
    expect(handler).not.toHaveBeenCalled()
  })

  it('skips a subscriber removed by an earlier handler during the same emit', () => {
    const feed = new InMemoryChangeFeed()
    const second = vi.fn()
    let unsubscribeSecond = (): void => undefined
    feed.subscribe(() => unsubscribeSecond())
    unsubscribeSecond = feed.subscribe(second)
    feed.emit(event('accounts'))
    expect(second).not.toHaveBeenCalled()
  })
})
