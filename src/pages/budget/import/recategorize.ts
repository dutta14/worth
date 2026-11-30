import type { BudgetStore } from '../types'
import type { BudgetApi } from '../../../api/modules/budget'
import type { UndoRecord } from './commitImport'
import {
  countRuleImpact,
  isFallbackCategory,
  planRecategorize,
  toImpactRows,
  type ImpactRow,
  type MonthRecategorization,
  type RecategorizePlan,
  type RuleImpact,
} from '../../../app/importRules'

export type { ImpactRow, MonthRecategorization, RecategorizePlan, RuleImpact }
export { countRuleImpact, isFallbackCategory, planRecategorize, toImpactRows }

export type RecategorizeResult =
  | { ok: true; changed: number; months: string[]; undo: UndoRecord }
  | { ok: false; reason: 'stale' | 'write'; failedMonths: string[]; restored: boolean }

/** Applies a plan through the rules API and returns what the UI keeps: the result and the new store on success. */
export async function executeRecategorize({
  budget,
  store,
  plan,
}: {
  budget: BudgetApi
  store: BudgetStore
  plan: RecategorizePlan
}): Promise<{ result: RecategorizeResult; store: BudgetStore | null }> {
  const response = await budget.rules.recategorize(plan, { store })
  if (!response.ok) return { result: { ok: false, reason: 'write', failedMonths: [], restored: false }, store: null }
  const outcome = response.value
  if (!outcome.ok) return { result: outcome, store: null }
  const { store: next, ...result } = outcome
  return { result, store: next }
}
