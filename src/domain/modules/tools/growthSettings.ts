import type { FiGrowthOverride, GrowthSettings, GrowthSettingsApi } from '../../../api/modules/tools'
import type { GrowthPreferenceKey, GrowthPreferences } from '../../ports/preferences'

export const GROWTH_SETTINGS_KEY = 'goal-growth-settings'

export const GROWTH_DEFAULTS: GrowthSettings = {
  preBoundaryGrowth: 8,
  postBoundaryGrowth: 6,
  ageBoundary: 60,
  gwGrowth: 8,
  inflation: 3,
  retirementCap: 6000,
  nonRetirementBase: 6000,
  primaryRetirementAccessAge: 59.5,
  partnerRetirementAccessAge: 59.5,
}

const LIMITS: Record<keyof GrowthSettings, readonly [min: number, max: number]> = {
  preBoundaryGrowth: [0, 30],
  postBoundaryGrowth: [0, 30],
  ageBoundary: [40, 80],
  gwGrowth: [0, 30],
  inflation: [0, 15],
  retirementCap: [0, 100000],
  nonRetirementBase: [0, 100000],
  primaryRetirementAccessAge: [40, 80],
  partnerRetirementAccessAge: [40, 80],
}

// Out-of-range numbers are clamped; anything that is not a finite number takes the fallback.
const clamp = (value: unknown, [min, max]: readonly [number, number], fallback: number): number => {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback
  return Math.max(min, Math.min(max, value))
}

export const sanitizeGrowthSettings = (input: unknown, fallback: GrowthSettings): GrowthSettings => {
  const source = typeof input === 'object' && input !== null && !Array.isArray(input) ? input : {}
  const result = { ...fallback }
  for (const key of Object.keys(LIMITS) as (keyof GrowthSettings)[]) {
    result[key] = clamp((source as Record<string, unknown>)[key], LIMITS[key], fallback[key])
  }
  return result
}

const overrideKey = (kind: 'fi' | 'gw', goalId: number): GrowthPreferenceKey =>
  kind === 'fi' ? `goal-growth-override-${goalId}` : `gw-growth-override-${goalId}`

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

const finiteOrUndefined = (v: unknown): number | undefined =>
  typeof v === 'number' && Number.isFinite(v) ? v : undefined

const readFiOverride = (raw: unknown): FiGrowthOverride | null => {
  if (!isRecord(raw)) return null
  const override: FiGrowthOverride = {}
  const pre = finiteOrUndefined(raw.preBoundaryGrowth)
  const post = finiteOrUndefined(raw.postBoundaryGrowth)
  if (pre !== undefined) override.preBoundaryGrowth = pre
  if (post !== undefined) override.postBoundaryGrowth = post
  return override
}

/** Device-local growth assumptions. They never enter the vault (design 7.6, growth settings decision). */
export const createGrowthSettings = (prefs: GrowthPreferences): GrowthSettingsApi => {
  const get = (): GrowthSettings => sanitizeGrowthSettings(prefs.read(GROWTH_SETTINGS_KEY), GROWTH_DEFAULTS)

  const getOverride = ((kind: 'fi' | 'gw', goalId: number) => {
    const raw = prefs.read(overrideKey(kind, goalId))
    return kind === 'fi' ? readFiOverride(raw) : (finiteOrUndefined(raw) ?? null)
  }) as GrowthSettingsApi['getOverride']

  const setOverride = ((kind: 'fi' | 'gw', goalId: number, value: FiGrowthOverride | number | null) => {
    const key = overrideKey(kind, goalId)
    const empty =
      value === null ||
      (typeof value === 'object' && value.preBoundaryGrowth == null && value.postBoundaryGrowth == null)
    if (empty) prefs.remove(key)
    else prefs.write(key, value)
  }) as GrowthSettingsApi['setOverride']

  return {
    get,
    // Invalid values keep the current setting rather than resetting it to a default.
    update(patch) {
      const current = get()
      const next = sanitizeGrowthSettings({ ...current, ...patch }, current)
      prefs.write(GROWTH_SETTINGS_KEY, next)
      return next
    },
    getOverride,
    setOverride,
  }
}
