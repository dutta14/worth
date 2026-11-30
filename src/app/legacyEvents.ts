/*
 * TODO(M8): delete. SafetyNetContext still announces a restore or an external refresh by dispatching the window
 * event 'data-changed' instead of going through the Domain API. Until M8 moves that into api.backups, this turns
 * the event into a ChangeEvent for every module that already reads through the API, so their snapshots reload.
 */
import type { ChangeCause, ChangeEvent } from '../api/events'
import type { ModuleName } from '../api/types'
import { PATHS } from '../data/format/paths'
import type { StoragePort } from '../data/storage/port'
import type { ChangeFeed } from '../domain/ports/changeFeed'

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
 * TODO(M6.D): delete. The import tools (TODO(M6.C)) and the annual review (TODO(M6.D)) still announce their own writes
 * by dispatching the window event 'budget-changed', and listen for it, instead of going through the Domain API.
 * Until they move behind api.budget, the budget and transactions modules need both directions:
 *  - what the old code writes reaches api.subscribe as a change of budget and transactions (watchLegacyBudgetChanged,
 *    plus the config file, which the Transactions page has always watched, in watchLegacyBudgetConfig);
 *  - what the API writes reaches the old listeners as the same window event (announceToLegacyBudget).
 * Revisions that start with 'legacy-' came from the old code, which is how the second direction avoids echoing them.
 * Events the API itself announces for the config carry detail.origin 'api' so the first direction skips them.
 * Only this composition-root file touches the window; Domain and Data code never do.
 */
export const LEGACY_BUDGET_CHANGED = 'budget-changed'

const LEGACY_REVISION = 'legacy-'
const API_ORIGIN = 'api'

/** Modules whose data the old budget code writes: the budget files and the transactions. */
export const LEGACY_BUDGET_MODULES: readonly ModuleName[] = ['budget', 'transactions']

// The old code never said what it had written, so for the budget it counts as a change of the category config, which
// is what makes the Budget page re-read the whole store.
const emitLegacyBudget = (emit: (event: ChangeEvent) => void, cause: ChangeCause, revision: string): void => {
  emit({ module: 'budget', scope: 'categories', cause, revision })
  emit({ module: 'transactions', cause, revision })
}

/** Starts forwarding the window event 'budget-changed' to `emit`; returns the stop function. */
export const watchLegacyBudgetChanged = (emit: (event: ChangeEvent) => void): (() => void) => {
  if (typeof window === 'undefined') return () => {}
  let count = 0
  const forward = (event: Event): void => {
    if ((event as CustomEvent<{ origin?: string } | null>).detail?.origin === API_ORIGIN) return
    emitLegacyBudget(emit, 'local', `${LEGACY_REVISION}budget-${++count}`)
  }
  window.addEventListener(LEGACY_BUDGET_CHANGED, forward)
  return () => window.removeEventListener(LEGACY_BUDGET_CHANGED, forward)
}

/** Reports a change of the category config file, whoever made it, as the Transactions page always reacted to. */
export const watchLegacyBudgetConfig = (
  storage: Pick<StoragePort, 'watch'>,
  emit: (event: ChangeEvent) => void,
): (() => void) => {
  let count = 0
  return (
    storage.watch?.(PATHS.budgetCategories, () =>
      emitLegacyBudget(emit, 'external', `${LEGACY_REVISION}config-${++count}`),
    ) ?? (() => undefined)
  )
}

/**
 * Dispatches 'budget-changed' for every transactions change and every category config change the API itself made, so
 * the screens that still listen for it reload. Permanent for the life of the feed: those screens listen without ever
 * subscribing to the API.
 */
export const announceToLegacyBudget = (feed: ChangeFeed): (() => void) =>
  feed.subscribe(event => {
    if (typeof window === 'undefined') return
    if (event.cause !== 'local' || event.revision.startsWith(LEGACY_REVISION)) return
    if (event.module === 'transactions' || (event.module === 'budget' && event.scope === 'categories')) {
      // Tagged so the first direction does not echo it back as a change of the config: that would make the Budget page
      // re-read half-way through a write that touches the months first and the config after.
      window.dispatchEvent(new CustomEvent(LEGACY_BUDGET_CHANGED, { detail: { origin: API_ORIGIN } }))
    }
  })
