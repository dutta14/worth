import type { Result } from '../result'
import type { SaveOptions, Snapshot } from '../types'

export type AccountType = 'retirement' | 'non-retirement' | 'liquid' | 'illiquid'
export type AccountOwner = 'primary' | 'partner' | 'joint'
export type AccountGoalType = 'fi' | 'gw'
export type AccountStatus = 'active' | 'inactive'
export type AccountNature = 'asset' | 'liability'
export type AssetAllocation = 'cash' | 'us-stock' | 'intl-stock' | 'bonds' | 'real-estate' | 'others' | 'debt'

/** Ids stay integers (as on disk) until the codecs land; the string `EntityId` form arrives with them. */
export interface Account {
  id: number
  name: string
  type: AccountType
  owner: AccountOwner
  status: AccountStatus
  goalType: AccountGoalType
  nature: AccountNature
  allocation: AssetAllocation
  institution?: string
  group?: string
  linkedAccountId?: number
}

export interface AccountsApi {
  list(): Promise<Result<Snapshot<readonly Account[]>>>
  replace(accounts: readonly Account[], opts?: SaveOptions): Promise<Result<Snapshot<readonly Account[]>>>
  /** Domain rule: max existing id + 1 (today's behavior). */
  nextId(accounts: readonly Account[]): number
}
