import type { DomainApi } from '../api'
import type { ChangeEvent, ChangeFilter } from '../api/events'
import type { ModuleName } from '../api/types'
import type { CalculationsApi } from '../api/modules/calculations'
import { err, ok } from '../api/result'
import { InMemoryChangeFeed } from '../data/changeFeed'
import { createVaultGate, guardStorage } from '../data/format/compat'
import { supportsSafetyMiddleware, type StoragePort } from '../data/storage/port'
import { parseCSV } from '../pages/budget/utils/csvParser'
import { createAccountsRepository } from '../data/repositories/accounts'
import { createBalancesRepository } from '../data/repositories/balances'
import { createBudgetRepository } from '../data/repositories/budget'
import { createGoalsRepository } from '../data/repositories/goals'
import { createProfileRepository } from '../data/repositories/profile'
import { createTaxesRepository } from '../data/repositories/taxes'
import { createTransactionsRepository } from '../data/repositories/transactions'
import {
  createFiSimulationsRepository,
  createLeverageRepository,
  createAllocationRatiosRepository,
  createPaydownLoansRepository,
  createSavingsOverridesRepository,
} from '../data/repositories/tools'
import { FileStoreAdapter } from '../data/storage/adapters/fileStoreAdapter'
import { createInertSafetyApis, createSafetyApis, withSafetyMiddleware } from '../data/middleware/safety'
import { createCalculations } from '../domain/calculations/calculations'
import { createAccountsApi } from '../domain/modules/accounts/accounts'
import { createBalancesApi } from '../domain/modules/balances/balances'
import { createBudgetApi } from '../domain/modules/budget/budget'
import { createDriveApi } from '../domain/modules/drive/drive'
import { createSearchApi } from '../domain/modules/search/search'
import { createGoalsApi } from '../domain/modules/goals/goals'
import { createProfileApi } from '../domain/modules/profile/profile'
import { createTaxesApi } from '../domain/modules/taxes/taxes'
import { createTransactionsApi } from '../domain/modules/transactions/transactions'
import type { Clock } from '../domain/ports/clock'
import type { IdGenerator } from '../domain/ports/idGenerator'
import type { GrowthPreferences } from '../domain/ports/preferences'
import { createGrowthSettings, GROWTH_SETTINGS_KEY } from '../domain/modules/tools/growthSettings'
import { createValueApi, validateFiSimulations, validateSavingsOverrides } from '../domain/modules/tools/valueApi'
import type { FileStore } from '../data/storage/fileStore'
import { isSafetyNetStore } from '../data/storage/fileStore'
import type { PreferenceStore } from '../platform/preferenceStore'
import { watchBudgetConfigFile } from '../data/repositories/budgetConfigWatch'

/** Modules a write to the budget files can change: the budget itself and the transactions. */
const BUDGET_MODULES: readonly ModuleName[] = ['budget', 'transactions']

/*
 * TODO(M9): delete with the safety net. Nothing in the app dispatches the window event 'budget-changed' any more:
 * every screen reads and writes through api.budget and api.transactions and listens through api.subscribe. This one
 * direction stays because e2e/annual-review.spec.ts announces a change by dispatching it (it has no file to
 * rewrite for that), and the e2e specs may not change. It reaches api.subscribe as a change of the budget and
 * transactions modules. Only this composition-root file touches the window; Domain and Data code never do.
 */
const watchBudgetChangedEvent = (emit: (event: ChangeEvent) => void): (() => void) => {
  if (typeof window === 'undefined') return () => {}
  const controller = new AbortController()
  let count = 0
  window.addEventListener(
    'budget-changed',
    () => {
      const revision = `window-budget-${++count}`
      // The old code never said what it had written, so for the budget it counts as a change of the category config,
      // which is what makes the Budget page re-read the whole store.
      emit({ module: 'budget', scope: 'categories', cause: 'local', revision })
      emit({ module: 'transactions', cause: 'local', revision })
    },
    { signal: controller.signal },
  )
  return () => controller.abort()
}

export interface ComposeDeps {
  fileStore: FileStore
  clock: Clock
  ids: IdGenerator
  prefs: PreferenceStore
  /**
   * Whether the first write to a vault without a manifest creates worth.json. Defaults to true for a real folder
   * (an adapter that declares what the safety middleware needs) and false for the in-memory vault of a demo or test
   * session, so a manifest is never written for those.
   */
  createManifest?: boolean
}

const NOT_MIGRATED = 'module not migrated yet'

/**
 * Stands in for a module that has no implementation yet. Any method, at any depth, resolves to
 * err('Internal', 'module not migrated yet'). Nothing may call it; each milestone replaces one stub.
 */
export const notMigrated = <T extends object>(module: string): T => {
  const make = (path: string): unknown =>
    new Proxy(() => undefined, {
      get: (_target, prop) => (typeof prop === 'symbol' || prop === 'then' ? undefined : make(`${path}.${prop}`)),
      apply: () => Promise.resolve(err('Internal', NOT_MIGRATED)),
    })
  return make(module) as T
}

/**
 * A module that is migrated in part: the listed members are real, every other member answers like a
 * notMigrated stub. Replaced by the plain implementation when the module is finished.
 */
const partlyMigrated = <T extends object>(module: string, impl: Partial<T>): T => {
  const stub = notMigrated<Record<string, unknown>>(module)
  return new Proxy(impl as Record<string, unknown>, {
    get: (target, prop) => (prop in target ? target[prop as string] : stub[prop as string]),
  }) as T
}

/** Exposes the typed preference store to the Domain as the narrow port it asks for. */
const growthPreferences = (prefs: PreferenceStore): GrowthPreferences => ({
  read: key => prefs.get(key, undefined),
  write: (key, value) => prefs.set(key, value),
  remove: key => prefs.remove(key),
})

/** The only place that knows every implementation. */
export const compose = ({ fileStore, clock, prefs, ids, createManifest }: ComposeDeps): DomainApi => {
  const feed = new InMemoryChangeFeed()
  // The safety net wraps only a store that can tell a file changed outside this tab; the memory store is left bare.
  const guarded = withSafetyMiddleware(fileStore)
  const storage = new FileStoreAdapter(guarded)
  const gate = createVaultGate({
    storage,
    clock,
    createManifest: createManifest ?? supportsSafetyMiddleware(storage.capabilities),
  })
  // Each module sees the storage through its own guard: a module the vault marks read-only refuses its writes.
  const storageFor = (module: ModuleName): StoragePort => guardStorage(storage, module, gate)
  const emit = (event: ChangeEvent): void => feed.emit(event)
  const safety = isSafetyNetStore(guarded) ? createSafetyApis({ store: guarded, emit }) : createInertSafetyApis()
  const profileStore = createProfileRepository({ storage: storageFor('profile'), emit })
  const accountsStore = createAccountsRepository({ storage: storageFor('accounts'), emit })
  const balancesStore = createBalancesRepository({ storage: storageFor('balances'), emit })
  const goalsStore = createGoalsRepository({ storage: storageFor('goals'), emit })
  const taxesStore = createTaxesRepository({ storage: storageFor('taxes'), emit })
  const toolsStorage = storageFor('tools')
  const fiSimulationsStore = createFiSimulationsRepository({ storage: toolsStorage, emit })
  const savingsOverridesStore = createSavingsOverridesRepository({ storage: toolsStorage, emit })
  const leverageStore = createLeverageRepository({ storage: toolsStorage, emit })
  const paydownLoansStore = createPaydownLoansRepository({ storage: toolsStorage, emit })
  const allocationRatiosStore = createAllocationRatiosRepository({ storage: toolsStorage, emit })
  const budgetStore = createBudgetRepository({ storage: storageFor('budget'), emit })
  const transactionsStore = createTransactionsRepository({
    storage: storageFor('transactions'),
    emit,
    // The in-memory store cannot list year folders, so the config's years say where the months are.
    extraYears: async () => {
      const config = await budgetStore.loadConfig()
      return config.ok ? config.value.value.years : []
    },
  })
  const budgetApi = createBudgetApi({ budget: budgetStore, transactions: transactionsStore, clock })
  // Files are watched only while someone listens, so an idle API holds no store subscriptions.
  interface Watcher {
    /**
     * When set, the watcher runs only for subscribers that name one of these modules. An unfiltered subscriber (today
     * only the preference sync) does not start it.
     */
    modules?: readonly ModuleName[]
    watch: () => () => void
  }
  const watchers: Watcher[] = [
    ...[
      profileStore.watch,
      accountsStore.watch,
      balancesStore.watch,
      goalsStore.watch,
      fiSimulationsStore.watch,
      savingsOverridesStore.watch,
      leverageStore.watch,
      paydownLoansStore.watch,
      allocationRatiosStore.watch,
    ].map((watch): Watcher => ({ watch })),
    { modules: ['budget'], watch: budgetStore.watch },
    { modules: BUDGET_MODULES, watch: () => watchBudgetChangedEvent(emit) },
    { modules: BUDGET_MODULES, watch: () => watchBudgetConfigFile(storage, emit) },
  ]
  const running = watchers.map(() => ({ count: 0, stop: () => {} }))
  const retain = (filter?: ChangeFilter): (() => void) => {
    const wanted = watchers.flatMap((watcher, index) =>
      !watcher.modules || watcher.modules.some(module => filter?.modules?.includes(module)) ? [index] : [],
    )
    for (const index of wanted) {
      if (running[index].count++ === 0) running[index].stop = watchers[index].watch()
    }
    let released = false
    return () => {
      if (released) return
      released = true
      for (const index of wanted) if (--running[index].count === 0) running[index].stop()
    }
  }

  const growthSettings = createGrowthSettings(growthPreferences(prefs))
  const profile = createProfileApi(profileStore)
  const accounts = createAccountsApi(accountsStore)
  const balances = createBalancesApi(balancesStore)
  const goals = createGoalsApi({ store: goalsStore, ids, clock })
  const savingsOverrides = createValueApi(savingsOverridesStore, 'tools', validateSavingsOverrides)
  const taxes = createTaxesApi({ store: taxesStore, ids, clock })
  const allocationRatios = { ...createValueApi(allocationRatiosStore, 'tools'), newId: () => ids.unique() }
  return {
    profile,
    accounts,
    balances,
    transactions: createTransactionsApi(transactionsStore),
    // The budget module is whole now: the import, the rules and mergeCategories are in the Domain.
    budget: budgetApi,
    goals,
    taxes,
    tools: {
      growthSettings,
      fiSimulations: createValueApi(fiSimulationsStore, 'tools', validateFiSimulations),
      savingsOverrides,
      leverage: createValueApi(leverageStore, 'tools'),
      paydownLoans: { ...createValueApi(paydownLoansStore, 'tools'), newId: () => ids.numeric() },
      allocationRatios,
    },
    calculations: partlyMigrated<CalculationsApi>(
      'calculations',
      createCalculations({
        // The calculations want the category groups migrated and normalized, as the API hands them out.
        budget: { ...budgetStore, loadConfig: () => budgetApi.getConfig() },
        transactions: transactionsStore,
        parse: csv => parseCSV(csv),
        review: {
          accounts,
          balances,
          goals,
          profile,
          budget: budgetApi,
          tools: { savingsOverrides, growthSettings },
          clock,
        },
      }),
    ),
    search: createSearchApi({ accounts, goals, budget: budgetApi, taxes, tools: { allocationRatios } }),
    drive: createDriveApi({
      transactions: transactionsStore,
      taxes: taxesStore,
      accounts: accountsStore,
      profile: profileStore,
    }),
    backups: safety.backups,
    health: safety.health,
    compat: {
      status: () =>
        gate.status().then(
          status => ok(status),
          () => err('Unavailable', 'the data folder could not be read'),
        ),
    },
    subscribe: (handler, filter) => {
      const release = retain(filter)
      const unsubscribeFeed = feed.subscribe(handler, filter)
      if (filter?.modules) {
        return () => {
          unsubscribeFeed()
          release()
        }
      }
      // Growth settings are device-local, so their changes arrive from the PreferenceStore, not the feed.
      const unsubscribePrefs = prefs.subscribe(GROWTH_SETTINGS_KEY, () =>
        handler({ module: 'preferences', scope: GROWTH_SETTINGS_KEY, cause: 'local', revision: String(Date.now()) }),
      )
      return () => {
        unsubscribeFeed()
        unsubscribePrefs()
        release()
      }
    },
  }
}
