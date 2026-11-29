import { describe, expect, it } from 'vitest'
import type { MonthCsv } from '../../../api/modules/transactions'
import { err, ok } from '../../../api/result'
import type { Result } from '../../../api/result'
import type { TransactionsStore } from '../../ports/transactionsStore'
import { createTransactionsApi } from './transactions'

/** An in-memory TransactionsStore that can be told to fail one operation. */
const fakeStore = (initial: Record<string, string> = {}, failing: { save?: boolean; delete?: boolean } = {}) => {
  const months = new Map(Object.entries(initial))
  const saved: Record<string, string>[] = []
  const store: TransactionsStore = {
    listMonths: async () => ok([...months.keys()].sort()),
    loadMonth: async month => {
      const csv = months.get(month)
      const value: MonthCsv | null = csv === undefined ? null : { month, csv, uploadedAt: '' }
      return ok({ value, revision: 'r' })
    },
    loadAll: async () => ok({ value: {}, revision: 'r' }),
    saveMonths: async (batch): Promise<Result<void>> => {
      if (failing.save) return err('Unavailable', 'nope', 'transactions')
      saved.push(batch)
      for (const [month, csv] of Object.entries(batch)) months.set(month, csv)
      return ok(undefined)
    },
    deleteMonth: async month => {
      if (failing.delete) return err('Unavailable', 'nope', 'transactions')
      months.delete(month)
      return ok(undefined)
    },
  }
  return { api: createTransactionsApi(store), months, saved }
}

const tx = (date: string, over = {}) => ({ date, category: 'Food', amount: -12.5, description: 'Lunch', ...over })

describe('addTransaction', () => {
  it('creates the month with the canonical header when the file is new', async () => {
    const { api, months } = fakeStore()
    expect((await api.addTransaction(tx('2025-05-03'))).ok).toBe(true)
    expect(months.get('2025-05')).toBe('Date,Category,Amount,Description\n2025-05-03,Food,-12.5,Lunch')
  })

  it('appends in the file’s own column order and keeps every existing byte', async () => {
    const existing = 'Tag,Date,Amount,Category,Description\nx,2025-05-01,5,Pay,Salary\n'
    const { api, months } = fakeStore({ '2025-05': existing })
    await api.addTransaction(tx('2025-05-03'))
    expect(months.get('2025-05')).toBe(`${existing},2025-05-03,-12.5,Food,Lunch`)
  })

  it('adds a newline before the row when the file does not end with one', async () => {
    const { api, months } = fakeStore({ '2025-05': 'Date,Category,Amount,Description\n2025-05-01,Pay,5,' })
    await api.addTransaction(tx('2025-05-03', { description: undefined }))
    expect(months.get('2025-05')).toBe('Date,Category,Amount,Description\n2025-05-01,Pay,5,\n2025-05-03,Food,-12.5,')
  })

  it('quotes a description with a comma or a quote', async () => {
    const { api, months } = fakeStore()
    await api.addTransaction(tx('2025-05-03', { description: 'Joe, "the" shop' }))
    expect(months.get('2025-05')).toContain('"Joe, ""the"" shop"')
  })

  it('adds a Description column to a file that has none, so the description is kept', async () => {
    const { api, months } = fakeStore({ '2025-05': 'Date,Category,Amount\n2025-05-01,Pay,5' })
    await api.addTransaction(tx('2025-05-03'))
    expect(months.get('2025-05')).toBe(
      'Date,Category,Amount,Description\n2025-05-01,Pay,5\n2025-05-03,Food,-12.5,Lunch',
    )
  })

  it('refuses a file whose header has no Date, Category and Amount columns, and leaves it alone', async () => {
    const { api, months, saved } = fakeStore({ '2025-05': 'a,b\n1,2' })
    const result = await api.addTransaction(tx('2025-05-03'))
    expect(!result.ok && result.error.code).toBe('Validation')
    expect(months.get('2025-05')).toBe('a,b\n1,2')
    expect(saved).toEqual([])
  })

  it.each([
    ['a date that is not yyyy-mm-dd', tx('5/3/2025')],
    ['a month that does not exist', tx('2025-13-01')],
    ['an empty category', tx('2025-05-03', { category: '  ' })],
    ['an amount that is not a number', tx('2025-05-03', { amount: NaN })],
  ])('refuses %s without writing', async (_name, entry) => {
    const { api, saved } = fakeStore()
    const result = await api.addTransaction(entry)
    expect(!result.ok && result.error.code).toBe('Validation')
    expect(saved).toEqual([])
  })

  it('keeps both rows when two are added at once to the same month', async () => {
    const { api, months } = fakeStore()
    await Promise.all([api.addTransaction(tx('2025-05-01')), api.addTransaction(tx('2025-05-02'))])
    expect(months.get('2025-05')?.split('\n')).toHaveLength(3)
  })

  it('passes a failed write on', async () => {
    const { api } = fakeStore({}, { save: true })
    expect((await api.addTransaction(tx('2025-05-03'))).ok).toBe(false)
  })
})

describe('renameMonth', () => {
  it('writes the new month, removes the old one and keeps the text', async () => {
    const { api, months } = fakeStore({ '2025-05': 'Date,Category,Amount\n2025-05-01,Pay,5' })
    expect((await api.renameMonth('2025-05', '2025-06', { replace: false })).ok).toBe(true)
    expect([...months.keys()]).toEqual(['2025-06'])
    expect(months.get('2025-06')).toBe('Date,Category,Amount\n2025-05-01,Pay,5')
  })

  it('answers Conflict and changes nothing when the new month has data and replace is off', async () => {
    const { api, months } = fakeStore({ '2025-05': 'a\n1', '2025-06': 'a\n2' })
    const result = await api.renameMonth('2025-05', '2025-06', { replace: false })
    expect(!result.ok && result.error.code).toBe('Conflict')
    expect(months.get('2025-05')).toBe('a\n1')
    expect(months.get('2025-06')).toBe('a\n2')
  })

  it('replaces the new month when replace is on', async () => {
    const { api, months } = fakeStore({ '2025-05': 'a\n1', '2025-06': 'a\n2' })
    expect((await api.renameMonth('2025-05', '2025-06', { replace: true })).ok).toBe(true)
    expect([...months.entries()]).toEqual([['2025-06', 'a\n1']])
  })

  it('answers NotFound when the old month has no data', async () => {
    const { api } = fakeStore()
    const result = await api.renameMonth('2025-05', '2025-06', { replace: false })
    expect(!result.ok && result.error.code).toBe('NotFound')
  })

  it('does nothing when the month keeps its name', async () => {
    const { api, saved } = fakeStore({ '2025-05': 'a\n1' })
    expect((await api.renameMonth('2025-05', '2025-05', { replace: false })).ok).toBe(true)
    expect(saved).toEqual([])
  })

  it('refuses a month that is not yyyy-mm', async () => {
    const { api } = fakeStore({ '2025-05': 'a\n1' })
    const result = await api.renameMonth('2025-05', 'June', { replace: false })
    expect(!result.ok && result.error.code).toBe('Validation')
  })

  it('keeps the old month when the new one cannot be written', async () => {
    const { api, months } = fakeStore({ '2025-05': 'a\n1' }, { save: true })
    expect((await api.renameMonth('2025-05', '2025-06', { replace: false })).ok).toBe(false)
    expect([...months.keys()]).toEqual(['2025-05'])
  })

  it('reports a failed removal of the old month after the new one was written', async () => {
    const { api, months } = fakeStore({ '2025-05': 'a\n1' }, { delete: true })
    expect((await api.renameMonth('2025-05', '2025-06', { replace: false })).ok).toBe(false)
    expect(months.has('2025-06')).toBe(true)
  })
})

describe('plain month calls', () => {
  it('saves one month through saveMonths and deletes it again', async () => {
    const { api, months, saved } = fakeStore()
    await api.saveMonth('2025-05', 'a\n1')
    expect(saved).toEqual([{ '2025-05': 'a\n1' }])
    expect(await api.listMonths()).toEqual(ok(['2025-05']))
    await api.deleteMonth('2025-05')
    expect(months.size).toBe(0)
  })
})
