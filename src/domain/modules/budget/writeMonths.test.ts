import { describe, it, expect, vi } from 'vitest'
import type { BudgetStore } from '../../../api/modules/budget'
import { err } from '../../../api/result'
import { createBudgetRepository } from '../../../data/repositories/budget'
import { createTransactionsRepository } from '../../../data/repositories/transactions'
import { FileStoreAdapter } from '../../../data/storage/adapters/fileStoreAdapter'
import { emptyStore, storeWithMonths } from '../../../test/importHelpers'
import { MemoryFileStore } from '../../../data/storage/adapters/memory'
import { writeMonths } from './writeMonths'

const CSV = 'Date,Category,Amount,Description\n2026-10-01,Salary,3200.00,Payroll'

const writers = (fileStore: MemoryFileStore) => {
  const storage = new FileStoreAdapter(fileStore)
  const events: string[] = []
  const budget = createBudgetRepository({ storage, emit: event => events.push(`${event.module}:${event.scope}`) })
  const transactions = createTransactionsRepository({
    storage,
    emit: event => events.push(`${event.module}:${event.scope}`),
    extraYears: async () => [],
  })
  return { budget, transactions, events }
}

const write = (fileStore: MemoryFileStore, store: BudgetStore, months: string[]) => {
  const { events, ...deps } = writers(fileStore)
  return writeMonths(deps, store, months).then(result => ({ result, events }))
}

describe('writeMonths', () => {
  it('writes only the named months plus categories.json and announces the change', async () => {
    const fileStore = new MemoryFileStore()
    const store = storeWithMonths({ '2026-09': CSV, '2026-10': CSV })
    const { result, events } = await write(fileStore, store, ['2026-10'])
    expect(result).toEqual({ ok: true })
    expect(await fileStore.listFiles('transactions/2026')).toEqual(['2026-10.csv'])
    expect(await fileStore.exists('budget/categories.json')).toBe(true)
    expect(events.length).toBeGreaterThan(0)
  })

  it('names the months that failed and does not write categories.json', async () => {
    const fileStore = new MemoryFileStore()
    vi.spyOn(fileStore, 'writeCSV').mockImplementation(async path => {
      if (path.endsWith('2026-11.csv')) throw new Error('disk full')
    })
    const store = storeWithMonths({ '2026-10': CSV, '2026-11': CSV })
    const { result, events } = await write(fileStore, store, ['2026-10', '2026-11'])
    expect(result).toMatchObject({ ok: false, failedMonths: ['2026-11'], categoriesFailed: false })
    expect(await fileStore.exists('budget/categories.json')).toBe(false)
    expect(events).not.toContain('budget:categories')
  })

  it('reports a categories.json failure separately', async () => {
    const fileStore = new MemoryFileStore()
    vi.spyOn(fileStore, 'writeJSON').mockRejectedValue(new Error('read only'))
    const { result } = await write(fileStore, emptyStore(), [])
    expect(result).toMatchObject({ ok: false, failedMonths: [], categoriesFailed: true })
    if (result.ok) throw new Error('expected failure')
    expect(result.error.message).toContain('category config')
  })

  it('treats every month as failed when the storage does not say which', async () => {
    const { budget, transactions } = writers(new MemoryFileStore())
    const failing = { ...transactions, saveMonths: async () => err('Internal', 'down', 'transactions') }
    const result = await writeMonths({ budget, transactions: failing }, storeWithMonths({ '2026-10': CSV }), [
      '2026-10',
    ])
    expect(result).toMatchObject({ ok: false, failedMonths: ['2026-10'], categoriesFailed: false })
  })
})
