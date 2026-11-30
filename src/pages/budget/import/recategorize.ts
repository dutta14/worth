import type { FileStore } from '../../../utils/fileStoreTypes'
import type { BudgetStore } from '../types'
import { saveMonths, SaveMonthsError } from '../utils/budgetStorage'
import { executeUndo, type UndoRecord } from './commitImport'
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

/**
 * Writes a plan. It refuses (`stale`) when a month no longer holds the text the plan was made from, and puts
 * every month back if a write fails. Success is returned only after every write has resolved.
 */
export async function executeRecategorize({
  fileStore,
  store,
  plan,
}: {
  fileStore: FileStore
  store: BudgetStore
  plan: RecategorizePlan
}): Promise<{ result: RecategorizeResult; store: BudgetStore | null }> {
  const touched = Object.keys(plan.months)
  const stale = touched.filter(month => store.csvs[month]?.csv !== plan.months[month].before)
  if (stale.length > 0) {
    return { result: { ok: false, reason: 'stale', failedMonths: stale, restored: true }, store: null }
  }

  const undo: UndoRecord = {
    months: Object.fromEntries(
      touched.map(month => [month, { before: plan.months[month].before, after: plan.months[month].after }]),
    ),
    addedCategories: [],
    addedYears: [],
  }
  const next: BudgetStore = {
    ...store,
    csvs: {
      ...store.csvs,
      ...Object.fromEntries(touched.map(month => [month, { month, csv: plan.months[month].after, uploadedAt: '' }])),
    },
  }
  try {
    await saveMonths(fileStore, next, touched)
  } catch (error) {
    const rolledBack = await executeUndo({ fileStore, store: next, record: undo })
    return {
      result: {
        ok: false,
        reason: 'write',
        failedMonths: error instanceof SaveMonthsError && error.failedMonths.length > 0 ? error.failedMonths : touched,
        restored: rolledBack.result.ok,
      },
      store: null,
    }
  }
  return { result: { ok: true, changed: plan.changed, months: touched, undo }, store: next }
}
