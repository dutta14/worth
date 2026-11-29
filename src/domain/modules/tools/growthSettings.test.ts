import { describe, expect, it } from 'vitest'
import type { GrowthPreferenceKey, GrowthPreferences } from '../../ports/preferences'
import { createGrowthSettings, GROWTH_DEFAULTS, sanitizeGrowthSettings } from './growthSettings'

const memoryPrefs = (seed: Record<string, unknown> = {}) => {
  const data = new Map<string, unknown>(Object.entries(seed))
  const prefs: GrowthPreferences = {
    read: (key: GrowthPreferenceKey) => data.get(key),
    write: (key, value) => void data.set(key, value),
    remove: key => void data.delete(key),
  }
  return { prefs, data }
}

describe('growthSettings', () => {
  it('reads the documented defaults when nothing is stored', () => {
    expect(createGrowthSettings(memoryPrefs().prefs).get()).toEqual(GROWTH_DEFAULTS)
    expect(Object.values(GROWTH_DEFAULTS)).toEqual([8, 6, 60, 8, 3, 6000, 6000, 59.5, 59.5])
  })

  it('clamps stored values and defaults the rest', () => {
    const { prefs } = memoryPrefs({ 'goal-growth-settings': { inflation: 99, ageBoundary: 'x', gwGrowth: -1 } })
    expect(createGrowthSettings(prefs).get()).toMatchObject({ inflation: 15, ageBoundary: 60, gwGrowth: 0 })
  })

  it('update merges the patch over the current settings, persists them and returns them', () => {
    const { prefs, data } = memoryPrefs({ 'goal-growth-settings': { inflation: 5 } })
    const growth = createGrowthSettings(prefs)
    const next = growth.update({ gwGrowth: 12 })
    expect(next).toMatchObject({ inflation: 5, gwGrowth: 12 })
    expect(data.get('goal-growth-settings')).toEqual(next)
  })

  it('update keeps the current value when the patch is not a finite number', () => {
    const growth = createGrowthSettings(memoryPrefs().prefs)
    growth.update({ inflation: 5 })
    expect(growth.update({ inflation: Number.NaN }).inflation).toBe(5)
  })

  it('sanitize treats arrays and non-objects as empty input', () => {
    expect(sanitizeGrowthSettings([1], GROWTH_DEFAULTS)).toEqual(GROWTH_DEFAULTS)
    expect(sanitizeGrowthSettings(null, GROWTH_DEFAULTS)).toEqual(GROWTH_DEFAULTS)
  })

  describe('overrides', () => {
    it('stores an FI override under the goal key and removes it when emptied or null', () => {
      const { prefs, data } = memoryPrefs()
      const growth = createGrowthSettings(prefs)
      growth.setOverride('fi', 3, { preBoundaryGrowth: 10 })
      expect(data.get('goal-growth-override-3')).toEqual({ preBoundaryGrowth: 10 })
      expect(growth.getOverride('fi', 3)).toEqual({ preBoundaryGrowth: 10 })
      growth.setOverride('fi', 3, {})
      expect(data.has('goal-growth-override-3')).toBe(false)
      growth.setOverride('fi', 3, { postBoundaryGrowth: 4 })
      growth.setOverride('fi', 3, null)
      expect(growth.getOverride('fi', 3)).toBeNull()
    })

    it('keeps only finite numbers from a stored FI override and ignores non-objects', () => {
      const { prefs } = memoryPrefs({
        'goal-growth-override-1': { preBoundaryGrowth: 'x', postBoundaryGrowth: 4 },
        'goal-growth-override-2': 7,
      })
      const growth = createGrowthSettings(prefs)
      expect(growth.getOverride('fi', 1)).toEqual({ postBoundaryGrowth: 4 })
      expect(growth.getOverride('fi', 2)).toBeNull()
    })

    it('stores a GW override as a single rate, including zero, and reads non-numbers as none', () => {
      const { prefs, data } = memoryPrefs({ 'gw-growth-override-9': 'oops' })
      const growth = createGrowthSettings(prefs)
      expect(growth.getOverride('gw', 9)).toBeNull()
      growth.setOverride('gw', 9, 0)
      expect(growth.getOverride('gw', 9)).toBe(0)
      growth.setOverride('gw', 9, null)
      expect(data.has('gw-growth-override-9')).toBe(false)
    })
  })
})
