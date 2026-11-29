import type { Result } from '../result'
import type { Account } from './accounts'
import type { CategoryGroup } from './budget'
import type { FinancialGoal, GwGoal } from './goals'

export type TaxYearIndex = Record<string, { items?: { id: string; label: string; owner?: string }[] }>
export type TaxTemplateIndex = { id: string; name: string }
export type AllocationRatioIndex = { id: string; name: string; scope?: string }

export interface SearchIndexData {
  goals?: FinancialGoal[]
  gwGoals?: GwGoal[]
  accounts?: Account[]
  categoryGroups?: CategoryGroup[]
  taxYears?: TaxYearIndex
  taxTemplates?: TaxTemplateIndex[]
  allocationRatios?: AllocationRatioIndex[]
}

export interface SearchApi {
  /** Goals, accounts, budget categories, tax items and allocation ratios. */
  indexData(): Promise<Result<SearchIndexData>>
}
