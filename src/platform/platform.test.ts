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
})
