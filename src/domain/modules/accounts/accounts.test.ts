import { describe, expect, it } from 'vitest'
import type { Account } from '../../../api/modules/accounts'
import { err, ok } from '../../../api/result'
import type { AccountsStore } from '../../ports/accountsStore'
import { createAccountsApi, nextAccountId } from './accounts'

const account = (overrides: Partial<Account> = {}): Account => ({
  id: 1,
  name: 'Checking',
  type: 'liquid',
  owner: 'primary',
  status: 'active',
  goalType: 'gw',
  nature: 'asset',
  allocation: 'cash',
  ...overrides,
})

const memoryStore = (initial: readonly Account[] = []) => {
  let value = initial
  const store: AccountsStore = {
    load: async () => ok({ value, revision: JSON.stringify(value) }),
    save: async next => {
      await Promise.resolve()
      value = next
      return ok({ value, revision: JSON.stringify(value) })
    },
  }
  return { store, current: () => value }
}

describe('createAccountsApi', () => {
  it('lists what the store holds', async () => {
    const { store } = memoryStore([account()])
    const result = await createAccountsApi(store).list()
    expect(result.ok && result.value.value).toEqual([account()])
  })

  it('saves a valid list', async () => {
    const { store, current } = memoryStore()
    const result = await createAccountsApi(store).replace([account(), account({ id: 2, name: 'Savings' })])
    expect(result.ok).toBe(true)
    expect(current()).toHaveLength(2)
  })

  it.each([
    ['an empty name', { name: '' }],
    ['a blank name', { name: '   ' }],
    ['an unknown type', { type: 'crypto' }],
    ['an unknown owner', { owner: 'child' }],
    ['an unknown status', { status: 'closed' }],
    ['an unknown goal type', { goalType: 'xx' }],
    ['an unknown nature', { nature: 'equity' }],
    ['an unknown allocation', { allocation: 'gold' }],
  ])('refuses %s without saving', async (_label, patch) => {
    const { store, current } = memoryStore()
    const result = await createAccountsApi(store).replace([account(patch as Partial<Account>)])
    expect(!result.ok && result.error.code).toBe('Validation')
    expect(current()).toEqual([])
  })

  it('accepts an account that has no nature or allocation, as older vaults hold', async () => {
    const { store } = memoryStore()
    const legacy = { ...account(), nature: undefined, allocation: undefined } as unknown as Account
    const result = await createAccountsApi(store).replace([legacy])
    expect(result.ok).toBe(true)
  })

  it('does not forbid two accounts with the same name', async () => {
    const { store } = memoryStore()
    const result = await createAccountsApi(store).replace([account(), account({ id: 2 })])
    expect(result.ok).toBe(true)
  })

  it('passes the store error through', async () => {
    const store: AccountsStore = {
      load: async () => err('Corrupt', 'bad'),
      save: async () => err('Unavailable', 'no'),
    }
    const result = await createAccountsApi(store).replace([account()])
    expect(!result.ok && result.error.code).toBe('Unavailable')
  })

  it('applies concurrent replaces in call order', async () => {
    const { store, current } = memoryStore()
    const api = createAccountsApi(store)
    await Promise.all([api.replace([account({ name: 'first' })]), api.replace([account({ name: 'second' })])])
    expect(current()[0].name).toBe('second')
  })

  it('keeps accepting replaces after one failed', async () => {
    let fail = true
    const { store: inner, current } = memoryStore()
    const store: AccountsStore = {
      load: inner.load,
      save: (value, opts) => (fail ? Promise.resolve(err('Unavailable', 'no')) : inner.save(value, opts)),
    }
    const api = createAccountsApi(store)
    await api.replace([account()])
    fail = false
    await api.replace([account({ name: 'later' })])
    expect(current()[0].name).toBe('later')
  })
})

describe('nextAccountId', () => {
  it('is 1 for no accounts', () => {
    expect(nextAccountId([])).toBe(1)
  })

  it('is the largest id plus one, not the count plus one', () => {
    expect(nextAccountId([account({ id: 2 }), account({ id: 9 })])).toBe(10)
  })
})
