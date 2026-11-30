import type { Result } from '../result'
import type { Month, SaveOptions, Snapshot } from '../types'
import type { MonthCsv } from './transactions'

/* ── Categories and configuration ─────────────────────────────── */

/** Parent category grouping */
export interface CategoryGroup {
  id: string
  name: string
  /** Ordered list of category names in this group */
  categories: string[]
  type?: 'expense' | 'income'
}

/** Persisted budget configuration per year (legacy — migrated to global) */
export interface BudgetConfig {
  year: number
  categoryGroups: CategoryGroup[]
}

/** Budget config synced to GitHub as JSON */
export interface BudgetConfigData {
  version: number
  years: number[]
  categoryGroups: CategoryGroup[]
}

/** All budget data: raw CSVs, years and category groups. */
export interface BudgetStore {
  /** Raw CSVs keyed by "yyyy-mm" */
  csvs: Record<string, MonthCsv>
  /** Legacy per-year configs (migrated to global categoryGroups) */
  configs: Record<number, BudgetConfig>
  /** Set of years that have been created */
  years: number[]
  /** Global category groups shared across all years */
  categoryGroups?: CategoryGroup[]
}

export type BudgetViewMode = 'spreadsheet' | 'cashflow' | 'groups'

export interface BudgetSummary {
  annualSavings: number
  saveRate: number
  monthsOfData: number
  totalIncome?: number
  totalExpense?: number
}

/* ── Targets ──────────────────────────────────────────────────── */

export interface TargetEntry {
  from: Month | null
  monthly: number | null
}

export interface GroupTargetRecord {
  label?: string
  history: TargetEntry[]
}

export interface BudgetTargetsFile {
  version: 1
  groups: Record<string, GroupTargetRecord>
}

/* ── Import: parsing and planning ─────────────────────────────── */

export type Delimiter = ',' | ';' | '\t' | '|'
export type AmountMode = 'single' | 'split'
export type SignConvention = 'negative-is-spending' | 'positive-is-spending'
export type DateFormat =
  | 'YYYY-MM-DD'
  | 'YYYY/MM/DD'
  | 'MM/DD/YYYY'
  | 'DD/MM/YYYY'
  | 'MM-DD-YYYY'
  | 'DD-MM-YYYY'
  | 'DD.MM.YYYY'
  | 'MM/DD/YY'
  | 'DD/MM/YY'
  | 'D MMM YYYY'
  | 'MMM D, YYYY'
  | 'YYYYMMDD'
export type DecimalSeparator = '.' | ','
export type TextEncodingName = 'utf-8' | 'utf-16le' | 'utf-16be' | 'windows-1252'

/** Column positions are 0-based indexes into a record; `null` means "not mapped". */
export interface ColumnMapping {
  amountMode: AmountMode
  date: number
  description: number | null
  amount: number | null
  debit: number | null
  credit: number | null
  category: number | null
  signConvention: SignConvention
  /** `null` means "not chosen yet": normalizeRows only accepts it when the data has exactly one possible format. */
  dateFormat: DateFormat | null
  decimalSeparator: DecimalSeparator
}

export interface NormalizedRow {
  /** 1-based record number in the file, counting every record including blank ones. */
  sourceRow: number
  /** YYYY-MM-DD */
  date: string
  /** Negative = spending, positive = income. */
  amountCents: number
  description: string
  /** From the file; null when blank or unmapped. */
  category: string | null
}

export type SkipReason = 'bad-date' | 'bad-amount' | 'empty' | 'column-count'

export interface SkippedRow {
  sourceRow: number
  reason: SkipReason
  raw: string
}

export interface TokenizeError {
  row: number
  message: string
}

export interface ImportOptions {
  /** Default true: rows already in the month (or earlier in the batch) are left out. */
  skipDuplicates: boolean
  /** Default false: write only the imported rows for each touched month instead of appending. */
  replaceMonths: boolean
}

/** A normalized row with the category it will be filed under. */
export interface PlannedRow extends NormalizedRow {
  resolvedCategory: string
  /** True when neither the file nor a rule gave a category and the row went to one of the two fallback categories. */
  fallback: boolean
  fileName: string
  fileIndex: number
}

export interface MonthPlan {
  added: PlannedRow[]
  /** Rows recognized as duplicates; they are in `added` only when duplicates are not skipped. */
  duplicateRows: PlannedRow[]
  existingCount: number
  /** True when the month already has a non-empty file, even one whose rows could not be read. */
  hasExistingFile: boolean
}

export interface PlanSkippedRow extends SkippedRow {
  fileName: string
  fileIndex: number
}

export interface PlanFileSummary {
  name: string
  newRows: number
  duplicates: number
  skipped: number
}

export interface ImportPlan {
  /** Keyed by 'YYYY-MM', in ascending order. */
  months: Record<string, MonthPlan>
  options: ImportOptions
  totals: { newRows: number; duplicates: number; skipped: number; spendingCents: number; incomeCents: number }
  files: PlanFileSummary[]
  newCategories: { name: string; group: 'expense' | 'income' }[]
  /** Rows filed under the fallback categories. */
  fallbackCount: number
  /** Rows a rule categorized. */
  rulesApplied: number
  /** Rules that matched a row but were passed over because their category no longer exists. */
  rulesSkipped: number
  skipped: PlanSkippedRow[]
  /** Tokenizer messages, for example an unterminated quote. */
  notices: string[]
}

/* ── Rules and saved formats ──────────────────────────────────── */

/** `value` is `unknown` because a rule type this version does not know may carry any kind of value. */
export interface RuleMatch {
  field: string
  type: string
  value: unknown
}

export interface CategoryRule {
  id: string
  match: RuleMatch
  /** A category name, the way month files and categories.json refer to categories. */
  category: string
  enabled: boolean
}

/** Column references are header names, or "#n" (1-based position) when the file has no usable name for the column. */
export type ColumnRef = string | null

export interface SavedFormatColumns {
  date: ColumnRef
  description: ColumnRef
  amount: ColumnRef
  debit: ColumnRef
  credit: ColumnRef
  category: ColumnRef
}

export interface SavedFormat {
  id: string
  name: string
  /** Lowercased, trimmed, pipe-joined header names; "#1|#2|..." when the file has no header row. */
  headerSignature: string
  delimiter: Delimiter
  hasHeader: boolean
  columns: SavedFormatColumns
  amountMode: AmountMode
  signConvention: SignConvention
  dateFormat: DateFormat | null
  decimalSeparator: DecimalSeparator
  /** YYYY-MM-DD */
  lastUsed: string
}

/** The part of a format worth remembering from a confirmed mapping. */
export type SavedFormatContent = Omit<SavedFormat, 'id' | 'lastUsed'>

/** A save replaces the entry it came from (or one with the same header signature); a touch marks one used today. */
export type FormatUpdate =
  { kind: 'save'; replaceId: string | null; content: SavedFormatContent } | { kind: 'touch'; id: string }

/* ── Import: commit, undo, recategorize ───────────────────────── */

export interface PlanFileInput {
  name: string
  rows: NormalizedRow[]
  skipped: SkippedRow[]
  /** Tokenizer messages for this file, such as an unterminated quote. */
  notices?: string[]
}

export interface PlanInput {
  files: PlanFileInput[]
  /** Existing month files by 'YYYY-MM'. */
  existingCsvs: Record<string, string>
  categoryGroups: CategoryGroup[]
  options: ImportOptions
  /** Applied, in order, to rows that arrive without a category. Defaults to none. */
  rules?: CategoryRule[]
}

/** What an import changed, kept in memory so it can be reversed. `before` is null when the month had no file. */
export interface UndoRecord {
  months: Record<string, { before: string | null; after: string }>
  addedCategories: string[]
  addedYears: number[]
}

export type UndoResult = { ok: true } | { ok: false; failedMonths: string[] }

export interface CommitSummary {
  imported: number
  months: string[]
  newCategories: string[]
  snapshotFailed: boolean
}

export interface MonthRecategorization {
  before: string
  after: string
  changed: number
}

export interface RecategorizePlan {
  /** Only months with at least one change, keyed by 'YYYY-MM'. */
  months: Record<string, MonthRecategorization>
  changed: number
  /** Rules that matched a row but were passed over because their category no longer exists. */
  skippedRules: number
}

/* ── API ──────────────────────────────────────────────────────── */

export interface BudgetImportApi {
  /** A newer or corrupt file is an error; saves refuse to overwrite. */
  loadFormats(): Promise<Result<Snapshot<readonly SavedFormat[]>>>
  saveFormats(updates: readonly SavedFormat[]): Promise<Result<void>>
  /** Pure and synchronous: normalizeRows plus buildImportPlan. */
  plan(input: PlanInput): ImportPlan
  commit(plan: ImportPlan, ctx: { store: BudgetStore }): Promise<Result<{ undo: UndoRecord; summary: CommitSummary }>>
  undo(record: UndoRecord): Promise<Result<UndoResult>>
}

export interface CategoryRulesApi {
  load(): Promise<Result<Snapshot<readonly CategoryRule[]>>>
  save(rules: readonly CategoryRule[], opts?: SaveOptions): Promise<Result<void>>
  recategorize(plan: RecategorizePlan): Promise<Result<void>>
}

export interface BudgetApi {
  /** Config plus every month CSV, or an error. Never an empty store on failure. */
  getStore(): Promise<Result<Snapshot<BudgetStore>>>
  /** Rewrites all months and the config. */
  saveStore(store: BudgetStore, opts?: SaveOptions): Promise<Result<void>>
  /** Failed months are reported; the change event fires only on success. */
  saveMonths(store: BudgetStore, months: readonly Month[]): Promise<Result<void>>
  getConfig(): Promise<Result<Snapshot<BudgetConfigData>>>
  saveConfig(config: BudgetConfigData, opts?: SaveOptions): Promise<Result<void>>
  /** Rewrites CSVs, updates groups and retargets stored rules. */
  mergeCategories(sources: readonly string[], target: string): Promise<Result<void>>
  /** Missing reads as `{ version: 1, groups: {} }`; unreadable is `Corrupt` (the UI becomes read-only). */
  getTargets(): Promise<Result<Snapshot<BudgetTargetsFile>>>
  saveTargets(targets: BudgetTargetsFile, opts?: SaveOptions): Promise<Result<void>>
  /** Derived cache. */
  getSummary(): Promise<Result<BudgetSummary | null>>
  saveSummary(summary: BudgetSummary): Promise<Result<void>>
  import: BudgetImportApi
  rules: CategoryRulesApi
}
