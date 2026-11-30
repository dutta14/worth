import { afterEach, describe, expect, it, vi } from 'vitest'
import { createIdGenerator } from './idGenerator'
import { systemClock } from './clock'
import { createPreferenceStore } from './preferenceStore'
import { createWebLifecycle } from './lifecycle'

afterEach(() => {
  localStorage.clear()
  vi.restoreAllMocks()
})

describe('systemClock', () => {
  it('returns the current time', () => {
    const before = Date.now()
    const now = systemClock.now().getTime()
    expect(now).toBeGreaterThanOrEqual(before)
    expect(now).toBeLessThanOrEqual(Date.now())
  })
})

describe('createIdGenerator', () => {
  const fixed = { now: () => new Date(1700000000000) }

  it('numeric is the clock time in milliseconds', () => {
    expect(createIdGenerator(fixed).numeric()).toBe(1700000000000)
  })

  it('unique is prefixed, time based and random', () => {
    const ids = createIdGenerator(fixed)
    const a = ids.unique('tx-')
    expect(a).toMatch(/^tx-1700000000000-[a-z0-9]+$/)
    expect(ids.unique()).toMatch(/^1700000000000-/)
    expect(ids.unique('tx-')).not.toBe(a)
  })
})

describe('createPreferenceStore', () => {
  it('reads the fallback, writes, and removes', () => {
    const prefs = createPreferenceStore()
    expect(prefs.get('darkMode', '0')).toBe('0')
    prefs.set('darkMode', '1')
    expect(prefs.get('darkMode', '0')).toBe('1')
    prefs.remove('darkMode')
    expect(prefs.get('darkMode', '0')).toBe('0')
  })

  it('notifies subscribers of the key that changed, until they unsubscribe', () => {
    const prefs = createPreferenceStore()
    const dark = vi.fn()
    const accent = vi.fn()
    const unsubscribe = prefs.subscribe('darkMode', dark)
    prefs.subscribe('accentTheme', accent)
    prefs.set('darkMode', '1')
    prefs.remove('darkMode')
    expect(dark).toHaveBeenCalledTimes(2)
    expect(accent).not.toHaveBeenCalled()
    unsubscribe()
    prefs.set('darkMode', '1')
    expect(dark).toHaveBeenCalledTimes(2)
  })

  it('notifies subscribers of the key another tab changed, and everyone when storage is cleared', () => {
    const prefs = createPreferenceStore()
    const dark = vi.fn()
    const accent = vi.fn()
    prefs.subscribe('darkMode', dark)
    prefs.subscribe('accentTheme', accent)
    window.dispatchEvent(new StorageEvent('storage', { key: 'darkMode' }))
    expect(dark).toHaveBeenCalledTimes(1)
    expect(accent).not.toHaveBeenCalled()
    window.dispatchEvent(new StorageEvent('storage', { key: null }))
    expect(dark).toHaveBeenCalledTimes(2)
    expect(accent).toHaveBeenCalledTimes(1)
  })

  it('stops listening to storage events once the last subscriber leaves', () => {
    const prefs = createPreferenceStore()
    const cb = vi.fn()
    const off = prefs.subscribe('darkMode', cb)
    off()
    window.dispatchEvent(new StorageEvent('storage', { key: 'darkMode' }))
    expect(cb).not.toHaveBeenCalled()
  })

  it('round-trips the growth settings and per-goal override keys as JSON', () => {
    const prefs = createPreferenceStore()
    prefs.set('goal-growth-settings', { inflation: 4 })
    prefs.set('goal-growth-override-7', { preBoundaryGrowth: 9 })
    prefs.set('gw-growth-override-7', 5)
    expect(localStorage.getItem('goal-growth-settings')).toBe('{"inflation":4}')
    expect(prefs.get('goal-growth-override-7', undefined)).toEqual({ preBoundaryGrowth: 9 })
    expect(prefs.get('gw-growth-override-7', undefined)).toBe(5)
    expect(prefs.get('goal-growth-settings', undefined)).toEqual({ inflation: 4 })
  })

  it('reads an invalid growth settings value (not an object) as the fallback', () => {
    localStorage.setItem('goal-growth-settings', '[1,2]')
    expect(createPreferenceStore().get('goal-growth-settings', undefined)).toBeUndefined()
  })
})

describe('createWebLifecycle', () => {
  const setVisibility = (state: 'visible' | 'hidden') => {
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue(state)
    document.dispatchEvent(new Event('visibilitychange'))
  }

  it('onHide fires on pagehide and when the page becomes hidden, not when visible', () => {
    const cb = vi.fn()
    const off = createWebLifecycle().onHide(cb)
    window.dispatchEvent(new Event('pagehide'))
    setVisibility('hidden')
    setVisibility('visible')
    expect(cb).toHaveBeenCalledTimes(2)
    off()
    window.dispatchEvent(new Event('pagehide'))
    expect(cb).toHaveBeenCalledTimes(2)
  })

  it('onShow fires on focus and when the page becomes visible, not when hidden', () => {
    const cb = vi.fn()
    const off = createWebLifecycle().onShow(cb)
    window.dispatchEvent(new Event('focus'))
    setVisibility('visible')
    setVisibility('hidden')
    expect(cb).toHaveBeenCalledTimes(2)
    off()
    window.dispatchEvent(new Event('focus'))
    expect(cb).toHaveBeenCalledTimes(2)
  })

  it('onBeforeUnload asks the browser to confirm only when the callback says so, and stops after unsubscribing', () => {
    const answer = vi.fn(() => false)
    const off = createWebLifecycle().onBeforeUnload(answer)
    const fire = () => {
      const event = new Event('beforeunload', { cancelable: true })
      window.dispatchEvent(event)
      return event
    }
    expect(fire().defaultPrevented).toBe(false)
    answer.mockReturnValue(true)
    expect(fire().defaultPrevented).toBe(true)
    off()
    expect(fire().defaultPrevented).toBe(false)
    expect(answer).toHaveBeenCalledTimes(2)
  })
})
