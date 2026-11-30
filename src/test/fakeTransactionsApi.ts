import { vi } from 'vitest'
import type { DomainApi } from '../api'
import type { ChangeEvent } from '../api/events'
import { err, ok } from '../api/result'
import type { CategoryGroup } from '../pages/budget/types'

export interface FakeMonthsStore {
  csvs: Record<string, { month: string; csv: string; uploadedAt: string }>
  categoryGroups: CategoryGroup[]
}

/**
 * The months and the category groups of a plain object behind the parts of the Domain API the Transactions page
 * reads and writes. The object is read on every call, so a test changes the data by changing the object. A save
 * writes the object and announces the change, as the real API does.
 */
export const createFakeTransactionsApi = (store: FakeMonthsStore) => {
  const handlers = new Set<(event: ChangeEvent) => void>()
  const saveMonth = vi.fn(async (month: string, csv: string, opts?: { expectedRevision?: string }) => {
    if (opts?.expectedRevision !== undefined && opts.expectedRevision !== (store.csvs[month]?.csv ?? 'absent')) {
      return err('Stale', 'changed')
    }
    store.csvs[month] = { month, csv, uploadedAt: '2026-08-03T00:00:00.000Z' }
    for (const handler of [...handlers]) handler({ module: 'transactions', cause: 'local', revision: csv })
    return ok(undefined)
  })

  const api = {
    transactions: {
      listMonths: async () => ok(Object.keys(store.csvs).sort()),
      getMonth: async (month: string) =>
        ok({ value: store.csvs[month] ?? null, revision: store.csvs[month]?.csv ?? 'absent' }),
      saveMonth,
    },
    budget: {
      getConfig: async () =>
        ok({ value: { version: 1, years: [], categoryGroups: store.categoryGroups }, revision: 'r' }),
      getStore: async () =>
        ok({
          value: { csvs: store.csvs, configs: {}, years: [], categoryGroups: store.categoryGroups },
          revision: 'r',
        }),
    },
    subscribe: (handler: (event: ChangeEvent) => void) => {
      handlers.add(handler)
      return () => handlers.delete(handler)
    },
  } as unknown as DomainApi

  return { api, saveMonth }
}
