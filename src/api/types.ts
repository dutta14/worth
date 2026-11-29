export type EntityId = string // opaque above layer 2
export type Month = string // 'YYYY-MM'
export type Revision = string // opaque; compare for equality only

export interface Snapshot<T> {
  readonly value: T
  readonly revision: Revision
}

export interface SaveOptions {
  /** Revision from the snapshot the caller edited. A mismatch returns Stale. */
  expectedRevision?: Revision
}

export type ModuleName = 'profile' | 'accounts' | 'balances' | 'transactions' | 'budget' | 'goals' | 'taxes' | 'tools'

export const MODULE_NAMES: readonly ModuleName[] = [
  'profile',
  'accounts',
  'balances',
  'transactions',
  'budget',
  'goals',
  'taxes',
  'tools',
]
