import type { BudgetStore } from '../types'
import { canUndoImport, normalizeCsv } from '../../../app/importRules'
import type { BudgetApi, CommitFailure, PreImportSnapshot, UndoRecord, UndoResult } from '../../../api/modules/budget'
import type { ImportPlan } from './types'

export type { CommitFailure, UndoRecord, UndoResult }

export interface CommitSuccess {
  ok: true
  imported: number
  months: string[]
  newCategories: string[]
  snapshotFailed: boolean
  undo: UndoRecord
}

export type CommitResult = CommitSuccess | CommitFailure

/** Month text as a reload would produce it, so it can be compared with the in-memory store. */
export { canUndoImport, normalizeCsv }

/** What the screens show when the API itself broke, which is a bug and not a storage failure. */
const UNEXPECTED: CommitFailure = {
  ok: false,
  reason: 'write',
  failedMonths: [],
  categoriesFailed: false,
  restored: false,
}

/** Runs the import use case and returns what the UI keeps: the result for the wizard and the new store on success. */
export async function executeImport({
  budget,
  store,
  plan,
  snapshot,
}: {
  budget: BudgetApi
  store: BudgetStore
  plan: ImportPlan
  snapshot?: PreImportSnapshot
}): Promise<{ result: CommitResult; store: BudgetStore | null }> {
  const response = await budget.import.commit(plan, { store, snapshot })
  if (!response.ok) return { result: UNEXPECTED, store: null }
  const outcome = response.value
  if (!outcome.ok) return { result: outcome, store: null }
  return { result: { ok: true, ...outcome.summary, undo: outcome.undo }, store: outcome.store }
}

/** Reverses an import; the caller checks `canUndoImport` first. */
export async function executeUndo({
  budget,
  store,
  record,
}: {
  budget: BudgetApi
  store: BudgetStore
  record: UndoRecord
}): Promise<{ result: UndoResult; store: BudgetStore | null }> {
  const response = await budget.import.undo(record, { store })
  if (!response.ok) return { result: { ok: false, failedMonths: [] }, store: null }
  const outcome = response.value
  return outcome.ok ? { result: { ok: true }, store: outcome.store } : { result: outcome, store: null }
}
