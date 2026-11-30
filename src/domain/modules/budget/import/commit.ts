import type {
  BudgetStore,
  CommitOutcome,
  ImportPlan,
  PreImportSnapshot,
  RecategorizeOutcome,
  RecategorizePlan,
  UndoOutcome,
  UndoRecord,
} from '../../../../api/modules/budget'
import { addDiscoveredCategories } from '../discovery'
import { writeMonths, type MonthWriters } from '../writeMonths'
import { appendRowsToMonthCsv, replaceMonthCsv } from './mergeCsv'
import { normalizeCsv } from './monthText'

const yearOf = (monthKey: string): number => parseInt(monthKey.split('-')[0], 10)

/** Puts months back as they were: rewrites the ones that had text, deletes the ones that had none. Returns the months it could not. */
async function restoreMonths({ transactions }: MonthWriters, months: UndoRecord['months']): Promise<string[]> {
  const keys = Object.keys(months)
  const rewrites = keys.filter(key => months[key].before !== null)
  const deletes = keys.filter(key => months[key].before === null)
  const failed: string[] = []

  if (rewrites.length > 0) {
    const texts: Record<string, string> = {}
    for (const key of rewrites) texts[key] = months[key].before ?? ''
    const written = await transactions.saveMonths(texts)
    if (!written.ok)
      failed.push(...(written.error.failed && written.error.failed.length > 0 ? written.error.failed : rewrites))
  }
  const removed = await Promise.all(deletes.map(key => transactions.deleteMonth(key)))
  deletes.forEach((key, i) => {
    if (!removed[i].ok) failed.push(key)
  })
  return failed
}

/**
 * Applies a plan: merges (or replaces) each touched month, adds new categories, and writes only those
 * months plus the category config. Months that cannot be merged are reported before anything is written, and
 * a failed write puts every touched month back. The store is returned on success only.
 */
export async function commitImport(
  deps: MonthWriters,
  { store, plan, snapshot }: { store: BudgetStore; plan: ImportPlan; snapshot?: PreImportSnapshot },
): Promise<CommitOutcome> {
  const touched = Object.keys(plan.months).filter(month => plan.months[month].added.length > 0)
  const months: UndoRecord['months'] = {}
  const unmergeable: string[] = []

  for (const month of touched) {
    const rows = plan.months[month].added
    const before = store.csvs[month]?.csv ?? null
    const text = plan.options.replaceMonths ? replaceMonthCsv(rows) : appendRowsToMonthCsv(before, rows)
    if (text === null) unmergeable.push(month)
    else months[month] = { before, after: normalizeCsv(text) }
  }
  if (unmergeable.length > 0) {
    return { ok: false, reason: 'unmergeable', failedMonths: unmergeable, categoriesFailed: false, restored: true }
  }

  const csvs = { ...store.csvs }
  for (const month of touched) csvs[month] = { month, csv: months[month].after, uploadedAt: '' }
  const years = [...new Set([...store.years, ...touched.map(yearOf)])].sort((a, b) => a - b)
  const addedYears = years.filter(year => !store.years.includes(year))
  const discovered = addDiscoveredCategories(
    { ...store, csvs, years },
    touched.flatMap(month =>
      plan.months[month].added.map(row => ({
        category: row.resolvedCategory,
        amount: row.amountCents,
        spending: row.amountCents === 0,
      })),
    ),
  )

  let snapshotFailed = false
  try {
    await snapshot?.('import')
  } catch {
    snapshotFailed = true
  }

  const written = await writeMonths(deps, discovered.store, touched)
  if (!written.ok) {
    const failed = await restoreMonths(deps, months)
    return {
      ok: false,
      reason: 'write',
      failedMonths: written.failedMonths,
      categoriesFailed: written.categoriesFailed,
      restored: failed.length === 0,
    }
  }

  const undo: UndoRecord = { months, addedCategories: discovered.newCategories, addedYears }
  return {
    ok: true,
    undo,
    summary: {
      imported: plan.totals.newRows,
      months: touched,
      newCategories: discovered.newCategories,
      snapshotFailed,
    },
    store: discovered.store,
  }
}

/** Puts the touched months back, removes the categories and years the import added, and writes the result. */
export async function undoImport(
  deps: MonthWriters,
  { store, record }: { store: BudgetStore; record: UndoRecord },
): Promise<UndoOutcome> {
  const csvs = { ...store.csvs }
  const restored: string[] = []
  for (const [month, { before }] of Object.entries(record.months)) {
    if (before === null) delete csvs[month]
    else {
      csvs[month] = { month, csv: before, uploadedAt: '' }
      restored.push(month)
    }
  }

  const added = new Set(record.addedCategories)
  const usedYears = new Set(Object.keys(csvs).map(yearOf))
  const next: BudgetStore = {
    ...store,
    csvs,
    years: store.years.filter(year => !record.addedYears.includes(year) || usedYears.has(year)),
    categoryGroups: (store.categoryGroups || []).map(group => ({
      ...group,
      categories: group.categories.filter(category => !added.has(category)),
    })),
  }

  const deleted = Object.keys(record.months).filter(month => record.months[month].before === null)
  const deletes = await Promise.all(deleted.map(month => deps.transactions.deleteMonth(month)))
  const failedDeletes = deleted.filter((_, i) => !deletes[i].ok)
  const written = await writeMonths(deps, next, restored)
  if (!written.ok) return { ok: false, failedMonths: [...failedDeletes, ...written.failedMonths] }
  if (failedDeletes.length > 0) return { ok: false, failedMonths: failedDeletes }
  return { ok: true, store: next }
}

/**
 * Writes a recategorize plan. It refuses (`stale`) when a month no longer holds the text the plan was made from, and
 * puts every month back if a write fails.
 */
export async function applyRecategorize(
  deps: MonthWriters,
  { store, plan }: { store: BudgetStore; plan: RecategorizePlan },
): Promise<RecategorizeOutcome> {
  const touched = Object.keys(plan.months)
  const stale = touched.filter(month => store.csvs[month]?.csv !== plan.months[month].before)
  if (stale.length > 0) return { ok: false, reason: 'stale', failedMonths: stale, restored: true }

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
  const written = await writeMonths(deps, next, touched)
  if (!written.ok) {
    const rolledBack = await undoImport(deps, { store: next, record: undo })
    return {
      ok: false,
      reason: 'write',
      failedMonths: written.failedMonths.length > 0 ? written.failedMonths : touched,
      restored: rolledBack.ok,
    }
  }
  return { ok: true, changed: plan.changed, months: touched, undo, store: next }
}
