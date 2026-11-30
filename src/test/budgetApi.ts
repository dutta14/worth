import type { ChangeEvent } from '../api/events'
import { createBudgetApi } from '../domain/modules/budget/budget'
import { createBudgetRepository } from '../data/repositories/budget'
import { createTransactionsRepository } from '../data/repositories/transactions'
import { FileStoreAdapter } from '../data/storage/adapters/fileStoreAdapter'
import type { FileStore } from '../data/storage/fileStore'
import { MemoryFileStore } from '../data/storage/adapters/memory'

/** The real budget API over the real repositories, on top of the given file store. */
export const buildBudgetApi = (
  fileStore: FileStore,
  { now = new Date(2026, 10, 22, 9), events = [] as ChangeEvent[] } = {},
) => {
  const storage = new FileStoreAdapter(fileStore)
  const emit = (event: ChangeEvent) => events.push(event)
  const budget = createBudgetRepository({ storage, emit })
  const transactions = createTransactionsRepository({
    storage,
    emit,
    extraYears: async () => {
      const config = await budget.loadConfig()
      return config.ok ? config.value.value.years : []
    },
  })
  return { api: createBudgetApi({ budget, transactions, clock: { now: () => now } }), events }
}

/**
 * A file store whose writes to chosen paths fail, to exercise rollback. `failOn` gets the path and the number of
 * writes tried so far, this one included.
 */
export function failingStore(failOn: (path: string, call: number) => boolean) {
  const memory = new MemoryFileStore()
  const calls: string[] = []
  const store = Object.create(memory) as FileStore
  const wrap = (name: 'writeCSV' | 'writeJSON') => {
    store[name] = (async (path: string, data: never) => {
      calls.push(`${name}:${path}`)
      if (failOn(path, calls.length)) throw new Error('disk full')
      return (memory[name] as (p: string, d: never) => Promise<void>)(path, data)
    }) as never
  }
  wrap('writeCSV')
  wrap('writeJSON')
  return { store, memory, calls }
}
