import type { BudgetTargetsFile, GroupTargetRecord, TargetEntry } from '../../../api/modules/budget'

/** The validation rules of budget/targets.json (docs/specs/category-budget-targets.md). */

export const TARGETS_FILE_VERSION = 1
export const MAX_TARGET = 9_999_999.99

const MONTH_KEY = /^\d{4}-(0[1-9]|1[0-2])$/

export const toCents = (dollars: number): number => Math.round(dollars * 100) || 0

export function emptyTargetsFile(): BudgetTargetsFile {
  return { version: TARGETS_FILE_VERSION, groups: {} }
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

// Entries are unique per `from`, so two keys are never equal.
const compareFrom = (a: TargetEntry, b: TargetEntry): number => {
  if (a.from === null) return -1
  if (b.from === null) return 1
  return a.from < b.from ? -1 : 1
}

const normalizeEntry = (raw: unknown): TargetEntry | null => {
  if (!isRecord(raw)) return null
  const { from, monthly } = raw
  if (from !== null && !(typeof from === 'string' && MONTH_KEY.test(from))) return null
  if (monthly === null) return { from, monthly: null }
  if (typeof monthly !== 'number' || !Number.isFinite(monthly) || monthly < 0 || monthly > MAX_TARGET) return null
  return { from, monthly: toCents(monthly) / 100 }
}

const normalizeRecord = (raw: unknown): GroupTargetRecord | null => {
  if (!isRecord(raw) || !Array.isArray(raw.history)) return null
  const byFrom = new Map<string | null, TargetEntry>()
  for (const item of raw.history) {
    const entry = normalizeEntry(item)
    if (entry) byFrom.set(entry.from, entry) // duplicate `from`: last wins
  }
  if (byFrom.size === 0) return null
  const history = [...byFrom.values()].sort(compareFrom)
  return typeof raw.label === 'string' ? { label: raw.label, history } : { history }
}

/**
 * Validates a parsed targets file. Returns null when the file must be treated as unreadable
 * (not an object, no `groups` object, or a version this build does not know). Individual bad
 * entries and groups are dropped rather than failing the whole file.
 */
export function normalizeTargetsFile(raw: unknown): BudgetTargetsFile | null {
  if (!isRecord(raw)) return null
  if (raw.version !== undefined && raw.version !== TARGETS_FILE_VERSION) return null
  if (!isRecord(raw.groups)) return null

  const groups: [string, GroupTargetRecord][] = []
  for (const [id, rawRecord] of Object.entries(raw.groups)) {
    const record = normalizeRecord(rawRecord)
    if (record) groups.push([id, record])
  }
  return { version: TARGETS_FILE_VERSION, groups: Object.fromEntries(groups) }
}
