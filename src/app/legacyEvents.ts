/*
 * TODO(M8): delete. SafetyNetContext still announces a restore or an external refresh by dispatching the window
 * event 'data-changed' instead of going through the Domain API. Until M8 moves that into api.backups, this turns
 * the event into a ChangeEvent for every module that already reads through the API, so their snapshots reload.
 */
import type { ChangeEvent } from '../api/events'
import type { ModuleName } from '../api/types'

export const LEGACY_DATA_CHANGED = 'data-changed'

/** Modules whose data a legacy 'data-changed' can have replaced. Extend as modules finish migrating. */
const LEGACY_MODULES: readonly ModuleName[] = ['accounts', 'balances']

/** Starts forwarding the window event to `emit`; returns the stop function. */
export const watchLegacyDataChanged = (emit: (event: ChangeEvent) => void): (() => void) => {
  if (typeof window === 'undefined') return () => {}
  let count = 0
  const forward = (): void => {
    count++
    for (const module of LEGACY_MODULES) emit({ module, cause: 'external', revision: `legacy-${count}` })
  }
  window.addEventListener(LEGACY_DATA_CHANGED, forward)
  return () => window.removeEventListener(LEGACY_DATA_CHANGED, forward)
}
