/*
 * TODO(M8): delete. SafetyNetContext still announces a restore or an external refresh by dispatching the window
 * event 'data-changed' instead of going through the Domain API. Until M8 moves that into api.backups, this turns
 * the event into a ChangeEvent for every module that already reads through the API, so their snapshots reload.
 */
import type { ChangeEvent } from '../api/events'
import type { ModuleName } from '../api/types'
import { PATHS } from '../data/format/paths'
import type { StoragePort } from '../data/storage/port'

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

/*
 * TODO(M9): delete with the safety net. Nothing in the app dispatches or listens for the window event 'budget-changed'
 * any more: every screen reads and writes through api.budget and api.transactions and subscribes to api.subscribe.
 * This one direction stays as a safety net for writes made outside the app's own screens (the end-to-end specs announce
 * one by dispatching the event, or by rewriting categories.json, which watchLegacyBudgetConfig also reports): it
 * reaches api.subscribe as a change of the budget and transactions modules. Only
 * this composition-root file touches the window; Domain and Data code never do.
 */
export const LEGACY_BUDGET_CHANGED = 'budget-changed'

/** Modules whose data the old budget code writes: the budget files and the transactions. */
export const LEGACY_BUDGET_MODULES: readonly ModuleName[] = ['budget', 'transactions']

/** Starts forwarding the window event 'budget-changed' to `emit`; returns the stop function. */
export const watchLegacyBudgetChanged = (emit: (event: ChangeEvent) => void): (() => void) => {
  if (typeof window === 'undefined') return () => {}
  let count = 0
  const forward = (): void => {
    const revision = `legacy-budget-${++count}`
    // The old code never said what it had written, so for the budget it counts as a change of the category config,
    // which is what makes the Budget page re-read the whole store.
    emit({ module: 'budget', scope: 'categories', cause: 'local', revision })
    emit({ module: 'transactions', cause: 'local', revision })
  }
  window.addEventListener(LEGACY_BUDGET_CHANGED, forward)
  return () => window.removeEventListener(LEGACY_BUDGET_CHANGED, forward)
}

/**
 * Reports a change of the category config file made from outside the API (another tab, the end-to-end specs, an
 * editor) as a change of the config and of the transactions: the Budget page has always re-read the months too.
 */
export const watchLegacyBudgetConfig = (
  storage: Pick<StoragePort, 'watch'>,
  emit: (event: ChangeEvent) => void,
): (() => void) => {
  let count = 0
  return (
    storage.watch?.(PATHS.budgetCategories, () => {
      const revision = `legacy-config-${++count}`
      emit({ module: 'budget', scope: 'categories', cause: 'external', revision })
      emit({ module: 'transactions', cause: 'external', revision })
    }) ?? (() => undefined)
  )
}
