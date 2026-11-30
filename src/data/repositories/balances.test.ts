import { describe, expect, it, vi } from 'vitest'
import type { ChangeEvent } from '../../api/events'
import type { Balance } from '../../api/modules/balances'
import { diffFiles, openVault, snapshotFiles } from '../../test/golden/vault'
import { MemoryFileStore } from '../../utils/memoryFileStore'
import { FileStoreAdapter } from '../storage/adapters/fileStoreAdapter'
import { createBalancesRepository } from './balances'

const entry = (month: string, balance = 100, accountId = 1): Balance => ({ accountId, month, balance })

const HEADER = ['month', 'accountId', 'balance']

const setup = (store = new MemoryFileStore()) => {
  const events: ChangeEvent[] = []
  const repo = createBalancesRepository({ storage: new FileStoreAdapter(store), emit: e => events.push(e) })
  return { store, repo, events }
}

const values = async (repo: ReturnType<typeof setup>['repo']) => {
  const result = await repo.load()
  if (!result.ok) throw new Error(result.error.message)
  return result.value.value
}

describe('createBalancesRepository load', () => {
  it('reads an empty folder as no balances with the absent revision', async () => {
    const { repo } = setup()
    await expect(repo.load()).resolves.toEqual({ ok: true, value: { value: [], revision: 'absent' } })
  })

  it('reads only YYYY.csv files, years ascending, rows in file order', async () => {
    const { store, repo } = setup()
    await store.writeCSV('balances/2026.csv', [HEADER, ['2026-01', '1', '3']])
    await store.writeCSV('balances/2025.csv', [HEADER, ['2025-02', '2', '2'], ['2025-01', '1', '1']])
    await store.writeCSV('balances/notes.csv', [['x']])
    await store.writeCSV('balances/2025-old.csv', [HEADER, ['2025-05', '1', '9']])
    expect(await values(repo)).toEqual([entry('2025-02', 2, 2), entry('2025-01', 1, 1), entry('2026-01', 3, 1)])
  })

  it('answers the same revision for the same files and a different one when a file changes', async () => {
    const { store, repo } = setup()
    await store.writeCSV('balances/2025.csv', [HEADER, ['2025-01', '1', '1']])
    const first = await repo.load()
    const again = await repo.load()
    await store.writeCSV('balances/2025.csv', [HEADER, ['2025-01', '1', '2']])
    const changed = await repo.load()
    expect(first.ok && again.ok && changed.ok).toBe(true)
    if (first.ok && again.ok && changed.ok) {
      expect(again.value.revision).toBe(first.value.revision)
      expect(changed.value.revision).not.toBe(first.value.revision)
    }
  })

  it('answers Unavailable without naming a file when the folder cannot be listed', async () => {
    const { store, repo } = setup()
    vi.spyOn(store, 'listFiles').mockRejectedValue(new Error('disk gone'))
    const result = await repo.load()
    expect(!result.ok && result.error.code).toBe('Unavailable')
    expect(!result.ok && result.error.message).not.toMatch(/balances\//)
  })

  it('reads the golden legacy-v0 balances unchanged when saved back, file for file', async () => {
    const store = openVault('legacy-v0')
    const { repo } = setup(store)
    const before = snapshotFiles(store)
    const result = await repo.save(await values(repo))
    expect(result.ok).toBe(true)
    expect(diffFiles(before, snapshotFiles(store))).toEqual([])
  })
})

describe('createBalancesRepository save', () => {
  it('writes one CSV per year with a header row', async () => {
    const { store, repo } = setup()
    await repo.save([entry('2025-01', 10, 7), entry('2026-02', 20)])
    await expect(store.readCSV('balances/2025.csv')).resolves.toEqual([HEADER, ['2025-01', '7', '10']])
    await expect(store.readCSV('balances/2026.csv')).resolves.toEqual([HEADER, ['2026-02', '1', '20']])
  })

  it('round-trips through load and answers what a reload would answer', async () => {
    const { repo } = setup()
    const saved = await repo.save([entry('2026-02', 20), entry('2025-01', 10), entry('bad', 5), entry('2025-03', NaN)])
    const loaded = await repo.load()
    expect(saved.ok && loaded.ok).toBe(true)
    if (saved.ok && loaded.ok) {
      expect(saved.value.value).toEqual([entry('2025-01', 10), entry('2026-02', 20)])
      expect(loaded.value).toEqual(saved.value)
    }
  })

  it('tells subscribers about the local change', async () => {
    const { repo, events } = setup()
    const saved = await repo.save([entry('2025-01')])
    expect(events).toEqual([
      { module: 'balances', cause: 'local', revision: saved.ok ? saved.value.revision : 'missing' },
    ])
  })

  it('queues every year write before the first one resolves', async () => {
    const { store, repo } = setup()
    await repo.load()
    const resolvers: (() => void)[] = []
    const writeCSV = vi
      .spyOn(store, 'writeCSV')
      .mockImplementation(() => new Promise<void>(resolve => resolvers.push(resolve)))
    const saving = repo.save([entry('2024-01'), entry('2025-01'), entry('2026-01')])
    await Promise.resolve()
    expect(writeCSV).toHaveBeenCalledTimes(3)
    expect(writeCSV.mock.calls.map(([path]) => path)).toEqual([
      'balances/2024.csv',
      'balances/2025.csv',
      'balances/2026.csv',
    ])
    resolvers.forEach(resolve => resolve())
    await saving
  })

  it('deletes year files that no longer have entries and keeps unrelated files', async () => {
    const { store, repo } = setup()
    await store.writeCSV('balances/2023.csv', [HEADER])
    await store.writeCSV('balances/2024.csv', [HEADER])
    await store.writeCSV('balances/notes.csv', [['x']])
    await repo.save([entry('2024-01')])
    expect(await store.exists('balances/2023.csv')).toBe(false)
    expect(await store.exists('balances/2024.csv')).toBe(true)
    expect(await store.exists('balances/notes.csv')).toBe(true)
  })

  it('deletes every year file when saving no balances', async () => {
    const { store, repo } = setup()
    await store.writeCSV('balances/2023.csv', [HEADER, ['2023-01', '1', '1']])
    await repo.save([])
    expect(await store.exists('balances/2023.csv')).toBe(false)
  })

  it('deletes the stale year file only after the new year has been written', async () => {
    const { store, repo } = setup()
    await store.writeCSV('balances/2023.csv', [HEADER])
    const order: string[] = []
    const realWrite = store.writeCSV.bind(store)
    const realDelete = store.delete.bind(store)
    vi.spyOn(store, 'writeCSV').mockImplementation(async (path, rows) => {
      await realWrite(path, rows)
      order.push(`write ${path}`)
    })
    vi.spyOn(store, 'delete').mockImplementation(async path => {
      await realDelete(path)
      order.push(`delete ${path}`)
    })
    await repo.save([entry('2024-01')])
    expect(order).toEqual(['write balances/2024.csv', 'delete balances/2023.csv'])
  })

  it('does not delete a year it is writing', async () => {
    const { store, repo } = setup()
    await store.writeCSV('balances/2025.csv', [HEADER, ['2025-01', '1', '1']])
    await repo.save([entry('2025-05', 5)])
    await expect(store.readCSV('balances/2025.csv')).resolves.toEqual([HEADER, ['2025-05', '1', '5']])
  })

  it('keeps the stale year file and answers an error when a write fails', async () => {
    const { store, repo, events } = setup()
    await store.writeCSV('balances/2023.csv', [HEADER, ['2023-01', '1', '1']])
    const realWrite = store.writeCSV.bind(store)
    vi.spyOn(store, 'writeCSV').mockImplementation((path, rows) =>
      path === 'balances/2024.csv' ? Promise.reject(new Error('disk full')) : realWrite(path, rows),
    )
    const deleteFile = vi.spyOn(store, 'delete')
    const result = await repo.save([entry('2024-01')])
    expect(result.ok).toBe(false)
    expect(!result.ok && result.error.message).toContain('disk full')
    expect(!result.ok && result.error.message).not.toMatch(/balances\//)
    expect(deleteFile).not.toHaveBeenCalled()
    expect(await store.exists('balances/2023.csv')).toBe(true)
    expect(events).toEqual([])
  })

  it('leaves every old year file intact when the write of one year fails', async () => {
    const store = openVault('legacy-v0')
    const { repo } = setup(store)
    const before = snapshotFiles(store)
    const realWrite = store.writeCSV.bind(store)
    vi.spyOn(store, 'writeCSV').mockImplementation((path, rows) =>
      path === 'balances/2026.csv' ? Promise.reject(new Error('quota')) : realWrite(path, rows),
    )
    // Drops 2016 entirely and changes 2026: 2016 must survive because 2026 failed.
    const kept = (await values(repo)).filter(b => b.month >= '2017')
    const result = await repo.save(kept.map(b => (b.month.startsWith('2026') ? { ...b, balance: b.balance + 1 } : b)))
    expect(result.ok).toBe(false)
    expect(await store.exists('balances/2016.csv')).toBe(true)
    expect(diffFiles(before, snapshotFiles(store))).toEqual([])
  })

  it('answers Unavailable when the folder cannot be listed after the writes', async () => {
    const { store, repo } = setup()
    vi.spyOn(store, 'listFiles').mockRejectedValue(new Error('no listing'))
    const result = await repo.save([entry('2025-01')])
    expect(result.ok).toBe(false)
  })

  it('refuses a save whose expectedRevision is stale, without writing', async () => {
    const { store, repo } = setup()
    await store.writeCSV('balances/2025.csv', [HEADER, ['2025-01', '1', '1']])
    const result = await repo.save([entry('2025-01', 2)], { expectedRevision: 'old' })
    expect(!result.ok && result.error.code).toBe('Stale')
    await expect(store.readCSV('balances/2025.csv')).resolves.toEqual([HEADER, ['2025-01', '1', '1']])
  })

  it('accepts a save whose expectedRevision is current', async () => {
    const { store, repo } = setup()
    await store.writeCSV('balances/2025.csv', [HEADER, ['2025-01', '1', '1']])
    const loaded = await repo.load()
    const result = await repo.save([entry('2025-01', 2)], {
      expectedRevision: loaded.ok ? loaded.value.revision : undefined,
    })
    expect(result.ok).toBe(true)
  })
})

describe('createBalancesRepository unparsed rows', () => {
  const messy = [HEADER, ['junk'], ['2025-01', '1', '10'], ['2025-01', 'abc', '5'], ['2025-02', '1', '20']]

  it('writes them back in their original relative position after an edit', async () => {
    const { store, repo } = setup()
    await store.writeCSV('balances/2025.csv', messy)
    await repo.load()
    const result = await repo.save([entry('2025-01', 11), entry('2025-02', 20), entry('2025-03', 30)])
    expect(result.ok).toBe(true)
    await expect(store.readCSV('balances/2025.csv')).resolves.toEqual([
      HEADER,
      ['junk'],
      ['2025-01', '1', '11'],
      ['2025-01', 'abc', '5'],
      ['2025-02', '1', '20'],
      ['2025-03', '1', '30'],
    ])
  })

  it('keeps them when the repository has not read yet, by reading before the first save', async () => {
    const { store, repo } = setup()
    await store.writeCSV('balances/2025.csv', messy)
    await repo.save([entry('2025-01', 10)])
    const rows = await store.readCSV('balances/2025.csv')
    expect(rows).toContainEqual(['junk'])
    expect(rows).toContainEqual(['2025-01', 'abc', '5'])
  })

  it('does not write anything when that first read fails', async () => {
    const { store, repo } = setup()
    await store.writeCSV('balances/2025.csv', messy)
    vi.spyOn(store, 'listFiles').mockRejectedValue(new Error('no listing'))
    const write = vi.spyOn(store, 'writeCSV')
    const result = await repo.save([entry('2025-01', 10)])
    expect(result.ok).toBe(false)
    expect(write).not.toHaveBeenCalled()
  })

  it('keeps a year file that holds only rows it cannot read, when every balance is removed', async () => {
    const { store, repo } = setup()
    await store.writeCSV('balances/2024.csv', [HEADER, ['2024-01', '1', '1']])
    await store.writeCSV('balances/2025.csv', [HEADER, ['junk']])
    await repo.load()
    await repo.save([])
    expect(await store.exists('balances/2024.csv')).toBe(false)
    await expect(store.readCSV('balances/2025.csv')).resolves.toEqual([HEADER, ['junk']])
  })

  it('does not give them back as balances', async () => {
    const { store, repo } = setup()
    await store.writeCSV('balances/2025.csv', messy)
    expect(await values(repo)).toEqual([entry('2025-01', 10), entry('2025-02', 20)])
  })
})
