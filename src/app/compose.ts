import type { DomainApi } from '../api'
import { err } from '../api/result'
import { InMemoryChangeFeed } from '../data/changeFeed'
import type { Clock } from '../domain/ports/clock'
import type { IdGenerator } from '../domain/ports/idGenerator'
import type { FileStore } from '../utils/fileStoreTypes'
import type { PreferenceStore } from '../platform/preferenceStore'

export interface ComposeDeps {
  fileStore: FileStore
  clock: Clock
  ids: IdGenerator
  prefs: PreferenceStore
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

/** The only place that knows every implementation. In M2 no module is implemented yet. */
export const compose = (_deps: ComposeDeps): DomainApi => {
  const feed = new InMemoryChangeFeed()
  return {
    profile: notMigrated('profile'),
    accounts: notMigrated('accounts'),
    balances: notMigrated('balances'),
    transactions: notMigrated('transactions'),
    budget: notMigrated('budget'),
    goals: notMigrated('goals'),
    taxes: notMigrated('taxes'),
    tools: notMigrated('tools'),
    calculations: notMigrated('calculations'),
    search: notMigrated('search'),
    drive: notMigrated('drive'),
    backups: notMigrated('backups'),
    health: notMigrated('health'),
    subscribe: (handler, filter) => feed.subscribe(handler, filter),
  }
}
