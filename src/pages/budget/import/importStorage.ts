import type { BudgetApi, FormatUpdate, PreImportSnapshot } from '../../../api/modules/budget'
import type { DataError } from '../../../api/result'
import {
  emptyFormatsFile,
  emptyRulesFile,
  type CategoryRule,
  type FormatsFile,
  type RulesFile,
} from '../../../app/importRules'

export type { PreImportSnapshot }

/** The default snapshot does nothing; the data safety net can supply one. A snapshot that throws never blocks the import. */
export const noopPreImportSnapshot: PreImportSnapshot = async () => {}

export type FormatsLoad = { state: 'ready'; file: FormatsFile } | { state: 'unreadable'; reason: 'corrupt' | 'newer' }

export type FormatsSaveResult = { ok: true } | { ok: false; reason: 'unreadable' | 'write' }

export type RulesLoad = { state: 'ready'; file: RulesFile } | { state: 'unreadable'; reason: 'corrupt' | 'newer' }

export type RulesSaveResult = { ok: true } | { ok: false; reason: 'unreadable' | 'write' }

const unreadableReason = (error: DataError): 'corrupt' | 'newer' =>
  error.code === 'UnsupportedVersion' ? 'newer' : 'corrupt'

const saveFailure = (error: DataError): { ok: false; reason: 'unreadable' | 'write' } => ({
  ok: false,
  reason: error.code === 'Corrupt' || error.code === 'UnsupportedVersion' ? 'unreadable' : 'write',
})

/** A missing file is an empty list; a corrupt or newer one is `unreadable`, and saves never overwrite it. */
export async function loadFormats(budget: BudgetApi): Promise<FormatsLoad> {
  const result = await budget.import.loadFormats()
  if (!result.ok) return { state: 'unreadable', reason: unreadableReason(result.error) }
  return { state: 'ready', file: { ...emptyFormatsFile(), mappings: [...result.value.value] } }
}

/** The API re-reads the file first, so a stale caller cannot overwrite changes or a file it could not read. */
export async function saveFormatUpdates(budget: BudgetApi, updates: FormatUpdate[]): Promise<FormatsSaveResult> {
  const result = await budget.import.saveFormats(updates)
  return result.ok ? { ok: true } : saveFailure(result.error)
}

/** Same rules as `loadFormats`. */
export async function loadRules(budget: BudgetApi): Promise<RulesLoad> {
  const result = await budget.rules.load()
  if (!result.ok) return { state: 'unreadable', reason: unreadableReason(result.error) }
  return { state: 'ready', file: { ...emptyRulesFile(), rules: [...result.value.value] } }
}

/** Writes the whole ordered list; the API refuses to overwrite a file this version cannot read. */
export async function saveRules(budget: BudgetApi, rules: CategoryRule[]): Promise<RulesSaveResult> {
  const result = await budget.rules.save(rules)
  return result.ok ? { ok: true } : saveFailure(result.error)
}
