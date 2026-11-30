import { describe, expect, it, vi } from 'vitest'
import type { ChangeEvent } from '../../api/events'
import { diffFiles, openVault, snapshotFiles } from '../../test/golden/vault'
import { MemoryFileStore } from '../../utils/memoryFileStore'
import { FileStoreAdapter } from '../storage/adapters/fileStoreAdapter'
import { createTransactionsRepository } from './transactions'

const setup = (store = new MemoryFileStore(), extraYears: number[] = [2024, 2025, 2026]) => {
  const events: ChangeEvent[] = []
  const repo = createTransactionsRepository({
    storage: new FileStoreAdapter(store),
    emit: e => events.push(e),
    extraYears: async () => extraYears,
  })
  return { store, repo, events }
}

const HEADER = ['Date', 'Category', 'Amount', 'Description']

describe('createTransactionsRepository reads', () => {
  it('reads an empty vault as no months with the absent revision', async () => {
    const { repo } = setup()
    await expect(repo.listMonths()).resolves.toEqual({ ok: true, value: [] })
    await expect(repo.loadAll()).resolves.toEqual({ ok: true, value: { value: {}, revision: 'absent' } })
  })

  it('lists the months of every year folder, oldest first, and skips files that are not months or have no rows', async () => {
    const { store, repo } = setup()
    await store.writeCSV('transactions/2025/2025-02.csv', [HEADER, ['2025-02-01', 'Rent', '-1', '']])
    await store.writeCSV('transactions/2024/2024-12.csv', [HEADER, ['2024-12-01', 'Rent', '-1', '']])
    await store.writeCSV('transactions/2025/2025-03.csv', [])
    await store.writeCSV('transactions/2025/notes.txt', [['x']])
    await store.writeCSV('transactions/loose/2025-04.csv', [HEADER, ['2025-04-01', 'Rent', '-1', '']])
    await expect(repo.listMonths()).resolves.toEqual({ ok: true, value: ['2024-12', '2025-02'] })
  })

  it('finds year folders the store lists, with or without extra years, and survives extra years failing', async () => {
    const store = new MemoryFileStore()
    await store.writeCSV('transactions/2030/2030-01.csv', [HEADER, ['2030-01-01', 'Rent', '-1', '']])
    vi.spyOn(store, 'listFiles').mockImplementation(async dir =>
      dir === 'transactions' ? ['2030', 'loose'] : ['2030-01.csv'],
    )
    const repo = createTransactionsRepository({
      storage: new FileStoreAdapter(store),
      emit: () => undefined,
      extraYears: () => Promise.reject(new Error('config unreadable')),
    })
    await expect(repo.listMonths()).resolves.toEqual({ ok: true, value: ['2030-01'] })
  })

  it('finds a month in a year it wrote itself when the store cannot list folders and the year is not named', async () => {
    const { repo } = setup(new MemoryFileStore(), [])
    const saved = await repo.saveMonths({ '2031-03': 'Date,Category,Amount,Description\n2031-03-01,Rent,-1,' })
    expect(saved.ok).toBe(true)
    await expect(repo.listMonths()).resolves.toEqual({ ok: true, value: ['2031-03'] })
  })

  it('loads one month as its text with an empty upload date, or null when the file is missing or empty', async () => {
    const { store, repo } = setup()
    await store.writeCSV('transactions/2025/2025-02.csv', [HEADER, ['2025-02-01', 'Rent', '-1', '']])
    await store.writeCSV('transactions/2025/2025-03.csv', [])
    const found = await repo.loadMonth('2025-02')
    expect(found.ok && found.value.value).toEqual({
      month: '2025-02',
      csv: 'Date,Category,Amount,Description\n2025-02-01,Rent,-1,',
      uploadedAt: '',
    })
    const missing = await repo.loadMonth('2025-04')
    expect(missing.ok && missing.value).toEqual({ value: null, revision: 'absent' })
    const empty = await repo.loadMonth('2025-03')
    expect(empty.ok && empty.value.value).toBeNull()
  })

  it('answers a different revision for a month when its text changes', async () => {
    const { store, repo } = setup()
    await store.writeCSV('transactions/2025/2025-02.csv', [HEADER, ['2025-02-01', 'Rent', '-1', '']])
    const first = await repo.loadMonth('2025-02')
    await store.writeCSV('transactions/2025/2025-02.csv', [HEADER, ['2025-02-01', 'Rent', '-2', '']])
    const second = await repo.loadMonth('2025-02')
    expect(first.ok && second.ok && first.value.revision !== second.value.revision).toBe(true)
  })

  it('refuses a month key that is not yyyy-mm', async () => {
    const { repo } = setup()
    const result = await repo.loadMonth('../x')
    expect(!result.ok && result.error.code).toBe('Validation')
  })

  it('answers Unavailable without naming a file when the folder cannot be listed', async () => {
    const { store, repo } = setup()
    vi.spyOn(store, 'listFiles').mockRejectedValue(new Error('disk gone'))
    const result = await repo.listMonths()
    expect(!result.ok && result.error.code).toBe('Unavailable')
    expect(!result.ok && result.error.message).not.toMatch(/transactions\//)
  })
})

describe('createTransactionsRepository keeps what the file holds', () => {
  it('keeps column order, extra columns and row order through a save and a load', async () => {
    const { repo } = setup()
    const csv = 'Amount,Date,Notes,Category\n-5,2025-02-01,"a, b",Food\n7,2025-02-02,,Pay'
    expect((await repo.saveMonths({ '2025-02': csv })).ok).toBe(true)
    const loaded = await repo.loadMonth('2025-02')
    expect(loaded.ok && loaded.value.value?.csv).toBe(csv)
  })

  it('writes every legacy-v0 month back byte for byte, file for file', async () => {
    const store = openVault('legacy-v0')
    const { repo } = setup(store)
    const before = snapshotFiles(store)
    const all = await repo.loadAll()
    expect(all.ok).toBe(true)
    if (!all.ok) return
    const months = Object.fromEntries(Object.entries(all.value.value).map(([month, m]) => [month, m.csv]))
    expect(Object.keys(months).length).toBeGreaterThan(12)
    expect((await repo.saveMonths(months)).ok).toBe(true)
    expect(diffFiles(before, snapshotFiles(store))).toEqual([])
  })

  it('keeps rows that are not transactions where they were, unparsed rows included', async () => {
    const { repo } = setup()
    const csv = [
      'Date,Category,Amount,Description',
      '2025-02-01,Food,-5,lunch',
      'not a transaction at all',
      '2025-02-02,Pay',
      '???,???,???,???,???,extra',
      '2025-02-03,Rent,-100,',
    ].join('\n')
    expect((await repo.saveMonths({ '2025-02': csv })).ok).toBe(true)
    const loaded = await repo.loadMonth('2025-02')
    expect(loaded.ok && loaded.value.value?.csv).toBe(csv)
  })

  it('keeps the extra columns of the unknown-fields vault byte for byte', async () => {
    const store = openVault('legacy-v0-unknown-fields')
    const { repo } = setup(store)
    const before = snapshotFiles(store)
    const all = await repo.loadAll()
    if (!all.ok) throw new Error(all.error.message)
    const months = Object.fromEntries(Object.entries(all.value.value).map(([month, m]) => [month, m.csv]))
    await repo.saveMonths(months)
    expect(diffFiles(before, snapshotFiles(store))).toEqual([])
  })
})

describe('createTransactionsRepository saveMonths', () => {
  it('writes each month under its year folder and tells subscribers once', async () => {
    const { store, repo, events } = setup()
    const result = await repo.saveMonths({ '2024-12': 'Date,Category,Amount\n2024-12-01,A,1', '2025-01': 'x\n1' })
    expect(result.ok).toBe(true)
    expect(await store.exists('transactions/2024/2024-12.csv')).toBe(true)
    expect(await store.exists('transactions/2025/2025-01.csv')).toBe(true)
    expect(events).toHaveLength(1)
    expect(events[0]).toMatchObject({ module: 'transactions', cause: 'local' })
    expect(events[0].scope).toBeUndefined()
  })

  it('names the month in the event when exactly one was written', async () => {
    const { repo, events } = setup()
    await repo.saveMonths({ '2025-01': 'x\n1' })
    expect(events[0]).toMatchObject({ module: 'transactions', scope: '2025-01' })
  })

  it('queues every write before the first one resolves', async () => {
    const { store, repo } = setup()
    const resolvers: (() => void)[] = []
    const writeCSV = vi
      .spyOn(store, 'writeCSV')
      .mockImplementation(() => new Promise<void>(resolve => resolvers.push(resolve)))
    const saving = repo.saveMonths({ '2024-01': 'a\n1', '2025-01': 'a\n1', '2026-01': 'a\n1' })
    await Promise.resolve()
    expect(writeCSV).toHaveBeenCalledTimes(3)
    resolvers.forEach(resolve => resolve())
    await saving
  })

  it('reports the months that failed, still writes the others, and announces nothing', async () => {
    const { store, repo, events } = setup()
    const realWrite = store.writeCSV.bind(store)
    vi.spyOn(store, 'writeCSV').mockImplementation((path, rows) =>
      path.endsWith('2025-02.csv') ? Promise.reject(new Error('disk full')) : realWrite(path, rows),
    )
    const result = await repo.saveMonths({ '2025-01': 'a\n1', '2025-02': 'a\n2', '2025-03': 'a\n3' })
    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.error.message).toContain('2025-02')
      expect(result.error.message).not.toContain('2025-01')
      expect(result.error.message).not.toMatch(/transactions\//)
      expect(result.error.failed).toEqual(['2025-02'])
    }
    expect(await store.exists('transactions/2025/2025-01.csv')).toBe(true)
    expect(await store.exists('transactions/2025/2025-03.csv')).toBe(true)
    expect(events).toEqual([])
  })

  it('maps a full disk to StorageFull', async () => {
    const { store, repo } = setup()
    const full = Object.assign(new Error('full'), { name: 'QuotaExceededError' })
    vi.spyOn(store, 'writeCSV').mockRejectedValue(full)
    const result = await repo.saveMonths({ '2025-01': 'a\n1' })
    expect(!result.ok && result.error.code).toBe('StorageFull')
  })

  it('refuses a month key that is not yyyy-mm without writing any month', async () => {
    const { store, repo } = setup()
    const write = vi.spyOn(store, 'writeCSV')
    const result = await repo.saveMonths({ '2025-01': 'a\n1', nope: 'a\n1' })
    expect(!result.ok && result.error.code).toBe('Validation')
    expect(write).not.toHaveBeenCalled()
  })

  it('refuses a stale expectedRevision without writing, and accepts the current one', async () => {
    const { store, repo } = setup()
    await store.writeCSV('transactions/2025/2025-01.csv', [['a'], ['1']])
    const current = await repo.loadAll()
    if (!current.ok) throw new Error('load failed')
    const stale = await repo.saveMonths({ '2025-01': 'a\n2' }, { expectedRevision: 'old' })
    expect(!stale.ok && stale.error.code).toBe('Stale')
    expect(await store.readCSV('transactions/2025/2025-01.csv')).toEqual([['a'], ['1']])
    const fresh = await repo.saveMonths({ '2025-01': 'a\n2' }, { expectedRevision: current.value.revision })
    expect(fresh.ok).toBe(true)
  })
})

describe('createTransactionsRepository deleteMonth', () => {
  it('removes the month file, keeps the others and tells subscribers', async () => {
    const { store, repo, events } = setup()
    await store.writeCSV('transactions/2025/2025-01.csv', [['a'], ['1']])
    await store.writeCSV('transactions/2025/2025-02.csv', [['a'], ['2']])
    expect((await repo.deleteMonth('2025-01')).ok).toBe(true)
    expect(await store.exists('transactions/2025/2025-01.csv')).toBe(false)
    expect(await store.exists('transactions/2025/2025-02.csv')).toBe(true)
    expect(events).toEqual([{ module: 'transactions', scope: '2025-01', cause: 'local', revision: 'absent' }])
  })

  it('answers the error and announces nothing when the delete fails', async () => {
    const { store, repo, events } = setup()
    vi.spyOn(store, 'delete').mockRejectedValue(new Error('locked'))
    const result = await repo.deleteMonth('2025-01')
    expect(result.ok).toBe(false)
    expect(events).toEqual([])
  })
})
