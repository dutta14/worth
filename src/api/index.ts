import type { ChangeEvent, ChangeFilter } from './events'
import type { AccountsApi } from './modules/accounts'
import type { BackupsApi } from './modules/backups'
import type { BalancesApi } from './modules/balances'
import type { BudgetApi } from './modules/budget'
import type { CalculationsApi } from './modules/calculations'
import type { CompatApi } from './modules/compat'
import type { DriveApi } from './modules/drive'
import type { GoalsApi } from './modules/goals'
import type { HealthApi } from './modules/health'
import type { ProfileApi } from './modules/profile'
import type { SearchApi } from './modules/search'
import type { TaxesApi } from './modules/taxes'
import type { ToolsApi } from './modules/tools'
import type { TransactionsApi } from './modules/transactions'

export interface DomainApi {
  profile: ProfileApi
  accounts: AccountsApi
  balances: BalancesApi
  transactions: TransactionsApi
  budget: BudgetApi
  goals: GoalsApi
  taxes: TaxesApi
  tools: ToolsApi
  calculations: CalculationsApi // pure functions plus multi-module read use cases
  search: SearchApi
  drive: DriveApi
  backups: BackupsApi
  health: HealthApi
  compat: CompatApi
  subscribe(handler: (e: ChangeEvent) => void, filter?: ChangeFilter): () => void
}

export { ok, err, valueOr } from './result'
export type { DataError, DataErrorCode, Result } from './result'
export type { Capabilities, Capability, CompatApi, CompatStatus } from './modules/compat'
export { EMPTY_SAFETY_SNAPSHOT, deriveIssues, moreIssuesText } from './modules/health'
export type {
  CorruptAction,
  CorruptFile,
  CorruptResolution,
  ExternalAction,
  FailedWrite,
  FileRef,
  HealthApi,
  SafetyIssue,
  SafetySnapshot,
  StaleFile,
  WriteFailureKind,
} from './modules/health'
export { formatBackupSize, stampToDate } from './modules/backups'
export type { BackupEntry, BackupsApi } from './modules/backups'
export { MODULE_NAMES } from './types'
export type { EntityId, ModuleName, Month, Revision, SaveOptions, Snapshot } from './types'
export type { ChangeCause, ChangeEvent, ChangeFilter } from './events'
