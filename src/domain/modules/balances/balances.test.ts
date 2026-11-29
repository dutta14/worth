import { describe, expect, it } from 'vitest'
import type { Balance } from '../../../api/modules/balances'
import { err, ok } from '../../../api/result'
import type { BalancesStore } from '../../ports/balancesStore'
import { createBalancesApi } from './balances'

const entry = (month: string, balance = 1, accountId = 1): Balance => ({ accountId, month, balance })

const memoryStore = (initial: readonly Balance[] = []) => {
  let value = initial
  const store: BalancesStore = {
    load: async () => ok({ value, revision: JSON.stringify(value) }),
    save: async next => {
      await Promise.resolve()
      value = next
      return ok({ value, revision: JSON.stringify(value) })
    },
  }
  return { store, current: () => value }
}

describe('createBalancesApi', () => {
  it('lists the stored order without re-sorting it', async () => {
    const stored = [entry('2025-02', 1, 1), entry('2025-01', 1, 2), entry('2025-01', 1, 1)]
    const result = await createBalancesApi(memoryStore(stored).store).list()
    expect(result.ok && result.value.value).toEqual(stored)
  })

  it('saves the list it is given', async () => {
    const { store, current } = memoryStore()
    const result = await createBalancesApi(store).replace([entry('2025-01')])
    expect(result.ok).toBe(true)
    expect(current()).toEqual([entry('2025-01')])
  })

  it('applies concurrent replaces in call order', async () => {
    const { store, current } = memoryStore()
    const api = createBalancesApi(store)
    await Promise.all([api.replace([entry('2025-01', 1)]), api.replace([entry('2025-01', 2)])])
    expect(current()[0].balance).toBe(2)
  })

  it('keeps accepting replaces after one failed', async () => {
    let fail = true
    const { store: inner, current } = memoryStore()
    const store: BalancesStore = {
      load: inner.load,
      save: (value, opts) => (fail ? Promise.resolve(err('Unavailable', 'no')) : inner.save(value, opts)),
    }
    const api = createBalancesApi(store)
    const first = await api.replace([entry('2025-01')])
    fail = false
    await api.replace([entry('2025-02')])
    expect(first.ok).toBe(false)
    expect(current()).toEqual([entry('2025-02')])
  })
})
