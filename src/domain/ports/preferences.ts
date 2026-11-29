export type GrowthPreferenceKey =
  'goal-growth-settings' | `goal-growth-override-${number}` | `gw-growth-override-${number}`

/** Device-local storage the growth settings live in (never the vault). */
export interface GrowthPreferences {
  /** The parsed value, or `undefined` when absent or unparseable. */
  read(key: GrowthPreferenceKey): unknown
  write(key: GrowthPreferenceKey, value: unknown): void
  remove(key: GrowthPreferenceKey): void
}
