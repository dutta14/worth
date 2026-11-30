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

/** `undo` also hands back the store as it is after the undo, so the caller does not have to re-read it. */
export type UndoOutcome = { ok: true; store: BudgetStore } | { ok: false; failedMonths: string[] }

export interface CommitSummary {
  imported: number
  months: string[]
  newCategories: string[]
  snapshotFailed: boolean
}

/**
 * Called once before the first write of an import so a backup can be taken. A snapshot that throws never blocks
 * the import: the summary says `snapshotFailed`.
 */
export type PreImportSnapshot = (reason: 'import') => Promise<void>

export interface CommitFailure {
  ok: false
  /**
   * 'unmergeable': an existing month file has no Date, Category and Amount header, so nothing was written.
   * 'unreadable': the budget files could not be read, so the host refused to write over them.
   * 'write': a write failed; every month already written was put back (see `restored`).
   */
  reason: 'write' | 'unmergeable' | 'unreadable'
  /** Months whose write failed, or that could not be merged (nothing is written in that case). */
  failedMonths: string[]
  /** True when the month files were written but the category config was not. */
  categoriesFailed: boolean
  /** True when every month that had been written was put back. */
  restored: boolean
}

/** A commit that wrote everything, with the store as it is now. A refused or failed commit is a `CommitFailure`. */
export type CommitOutcome = { ok: true; undo: UndoRecord; summary: CommitSummary; store: BudgetStore } | CommitFailure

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

/**
 * 'stale': a month no longer holds the text the plan was made from, so nothing was written.
 * 'write': a write failed; every month already written was put back (see `restored`).
 */
export type RecategorizeOutcome =
  | { ok: true; changed: number; months: string[]; undo: UndoRecord; store: BudgetStore }
  | { ok: false; reason: 'stale' | 'write'; failedMonths: string[]; restored: boolean }

/* ── API ──────────────────────────────────────────────────────── */

export interface BudgetImportApi {
  /** A newer or corrupt file is an error; saves refuse to overwrite. */
  loadFormats(): Promise<Result<Snapshot<readonly SavedFormat[]>>>
  /** Applies the updates to the file as it is on disk now, stamping the day from the clock. */
  saveFormats(updates: readonly FormatUpdate[]): Promise<Result<void>>
  /** Pure and synchronous: normalizeRows plus buildImportPlan. */
  plan(input: PlanInput): ImportPlan
  /**
   * Merges (or replaces) each touched month, adds the new categories and writes only those months plus the config.
   * Months that cannot be merged are reported before anything is written, and a failed write puts every touched
   * month back. The outcome says which; the `Result` itself fails only for a bug.
   */
  commit(plan: ImportPlan, ctx: { store: BudgetStore; snapshot?: PreImportSnapshot }): Promise<Result<CommitOutcome>>
  /** The caller checks `canUndoImport` first. */
  undo(record: UndoRecord, ctx: { store: BudgetStore }): Promise<Result<UndoOutcome>>
}

export interface CategoryRulesApi {
  load(): Promise<Result<Snapshot<readonly CategoryRule[]>>>
  /** Writes the whole ordered list; a corrupt or newer file is never overwritten. */
  save(rules: readonly CategoryRule[], opts?: SaveOptions): Promise<Result<void>>
  /** Refuses (`stale`) when a month changed since the plan was made, and puts every month back if a write fails. */
  recategorize(plan: RecategorizePlan, ctx: { store: BudgetStore }): Promise<Result<RecategorizeOutcome>>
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
