import type { ModuleName, Revision } from './types'

export type ChangeCause = 'local' | 'external' | 'restore' | 'migration'

export interface ChangeEvent {
  module: ModuleName | 'preferences'
  /** Narrower than the module when useful, e.g. tools: 'leverage' | 'paydownLoans' | 'fiSimulations' | 'savingsOverrides' | 'allocationRatios'; transactions: a Month. */
  scope?: string
  cause: ChangeCause
  revision: Revision
}

export interface ChangeFilter {
  modules?: ModuleName[]
}
