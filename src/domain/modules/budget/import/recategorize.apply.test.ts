import { describe, it, expect, vi } from 'vitest'
import type { BudgetStore, RecategorizePlan, UndoRecord } from '../../../../api/modules/budget'
import { buildBudgetApi } from '../../../../test/budgetApi'
import { DEFAULT_TEST_GROUPS, containsRule, storeWithMonths } from '../../../../test/importHelpers'
import type { FileStore } from '../../../../data/storage/fileStore'
import { MemoryFileStore } from '../../../../data/storage/adapters/memory'
import type { CategoryGroup } from '../../../../api/modules/budget'
import { categoryResolver } from './rules'
import { canUndoImport } from './monthText'
import { planRecategorize } from './recategorize'

const groups: CategoryGroup[] = [
  { id: 'food', name: 'Food', categories: ['Dining', 'Groceries'] },
  ...DEFAULT_TEST_GROUPS,
]
const resolve = categoryResolver(groups)

const OCT = [
  'Date,Category,Amount,Description,Notes',
  '2026-10-01,Uncategorized,-4.50,STARBUCKS #1,keep me',
  '2026-10-01,Uncategorized,-4.50,STARBUCKS #1,second',
  '2026-10-02,Dining,-9.00,STARBUCKS #2,',
  '2026-10-03,uncategorized,-30.00,Kroger 55,',
  '2026-10-04,Uncategorized,-1.00,Corner shop,',
].join('\n')
const NOV = 'Date,Category,Amount,Description\n2026-11-01,Uncategorized,-4.00,Starbucks'

const rules = [containsRule('r_01', 'starbucks', 'Dining'), containsRule('r_02', 'kroger', 'Groceries')]

/** Runs the recategorize use case and reshapes its outcome like the old executeRecategorize did. */
async function executeRecategorize({
  fileStore,
  store,
  plan,
}: {
  fileStore: FileStore
  store: BudgetStore
  plan: RecategorizePlan
}) {
  const response = await buildBudgetApi(fileStore).api.rules.recategorize(plan, { store })
  if (!response.ok) throw new Error(response.error.message)
  const outcome = response.value
  if (!outcome.ok) return { result: outcome, store: null }
  const { store: next, ...result } = outcome
  return { result, store: next }
}

async function executeUndo({
  fileStore,
  store,
  record,
}: {
  fileStore: FileStore
  store: BudgetStore
  record: UndoRecord
}) {
  const response = await buildBudgetApi(fileStore).api.import.undo(record, { store })
  if (!response.ok) throw new Error(response.error.message)
  const outcome = response.value
  return outcome.ok ? { result: { ok: true as const }, store: outcome.store } : { result: outcome, store: null }
}

describe('recategorize', () => {
  const setup = async () => {
    const fileStore = new MemoryFileStore()
    const store = storeWithMonths({ '2026-10': OCT, '2026-11': NOV }, { categoryGroups: groups })
    const plan = planRecategorize(store.csvs, rules, resolve)
    return { fileStore, store, plan }
  }

  it('writes the touched months, returns the new store and an undo record that restores them', async () => {
    const { fileStore, store, plan } = await setup()
    const { result, store: next } = await executeRecategorize({ fileStore, store, plan })

    expect(result).toMatchObject({ ok: true, changed: 4, months: ['2026-10', '2026-11'] })
    if (!result.ok) throw new Error('expected success')
    expect(next?.csvs['2026-10'].csv).toBe(plan.months['2026-10'].after)
    expect((await fileStore.readCSV('transactions/2026/2026-10.csv')).flat()).toContain('Groceries')
    expect(result.undo.addedCategories).toEqual([])

    expect(next && (await canUndoImport(result.undo, next))).toBe(true)
    const undone = await executeUndo({ fileStore, store: next ?? store, record: result.undo })
    expect(undone.result.ok).toBe(true)
    expect(undone.store?.csvs['2026-10'].csv).toBe(OCT)
  })

  it('refuses without writing when a month changed since the plan was made', async () => {
    const { fileStore, store, plan } = await setup()
    const changed = storeWithMonths({ '2026-10': `${OCT}\n2026-10-09,Uncategorized,-1,Extra`, '2026-11': NOV })
    const { result, store: next } = await executeRecategorize({ fileStore, store: changed, plan })

    expect(result).toEqual({ ok: false, reason: 'stale', failedMonths: ['2026-10'], restored: true })
    expect(next).toBeNull()
    expect(await fileStore.listFiles('transactions/2026')).toEqual([])
    expect(store.csvs['2026-10'].csv).toBe(OCT)
  })

  it('puts the months back and reports the failure when a write fails', async () => {
    const { store, plan } = await setup()
    const memory = new MemoryFileStore()
    const fileStore = Object.create(memory) as FileStore
    const write = memory.writeCSV.bind(memory)
    let calls = 0
    fileStore.writeCSV = vi.fn(async (path: string, rows: string[][]) => {
      calls++
      if (calls === 2) throw new Error('disk full')
      return write(path, rows)
    })

    const { result, store: next } = await executeRecategorize({ fileStore, store, plan })
    expect(result.ok).toBe(false)
    if (result.ok) throw new Error('expected failure')
    expect(result.reason).toBe('write')
    expect(result.failedMonths.length).toBeGreaterThan(0)
    expect(next).toBeNull()
  })
})
