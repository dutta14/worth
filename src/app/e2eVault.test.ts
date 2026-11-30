import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { openE2eVault } from './e2eVault'

type E2EWindow = Window & typeof globalThis & { __e2eSeedData?: Record<string, string>; __e2eFileStore?: unknown }

const SEED: Record<string, string> = {
  'accounts.json': JSON.stringify([{ id: 1, name: 'Visa', nature: 'liability' }]),
  'profile.json': JSON.stringify({ name: 'Alex', birthday: '1990-01-01', avatarDataUrl: '', partner: null }),
  'goals.json': JSON.stringify({ financialGoals: [{ id: 1 }], gwGoals: [{ id: 2 }] }),
  'balances/2026.csv': 'month,accountId,balance\n2026-01,1,-500',
  'budget/categories.json': JSON.stringify({ version: 1, years: [2026], categoryGroups: [] }),
  'transactions/2026/2026-01.csv': 'Date,Category,Amount\n2026-01-01,Salary,5000',
  'taxes/2026.json': JSON.stringify({ items: [{ files: [{ id: 'file-1' }] }] }),
  'taxes/templates.json': JSON.stringify([{ id: 'tpl' }]),
  'allocation.json': JSON.stringify([{ id: 'alloc-1' }]),
  'fi-simulations.json': JSON.stringify([{ name: 'Base Case' }]),
  'savings-tracker-overrides.json': JSON.stringify({ custom: true }),
  'leverage.json': JSON.stringify({ target: 2.5 }),
}

beforeEach(() => {
  localStorage.clear()
  delete (window as E2EWindow).__e2eSeedData
  delete (window as E2EWindow).__e2eFileStore
})

describe('openE2eVault', () => {
  it('seeds the store from the e2e data, exposes it, and mirrors it into the legacy localStorage keys', async () => {
    ;(window as E2EWindow).__e2eSeedData = SEED

    const store = await openE2eVault()

    expect((window as E2EWindow).__e2eFileStore).toBe(store)
    await expect(store.readJSON('profile.json', null)).resolves.toMatchObject({ name: 'Alex' })
    expect(localStorage.getItem('__e2eSeedData')).toContain('accounts.json')
    expect(localStorage.getItem('data-accounts')).toContain('Visa')
    expect(localStorage.getItem('user-profile')).toContain('Alex')
    expect(localStorage.getItem('data-balances')).toContain('-500')
    expect(localStorage.getItem('budget-store')).toContain('2026-01')
    expect(localStorage.getItem('budget-config')).toContain('2026')
    expect(localStorage.getItem('tax-store')).toContain('file-1')
    expect(localStorage.getItem('tax-templates')).toContain('tpl')
    expect(localStorage.getItem('leverage')).toContain('2.5')
  })

  it('keeps the snapshot and the legacy keys in step with every write and delete', async () => {
    ;(window as E2EWindow).__e2eSeedData = SEED
    const store = await openE2eVault()

    await store.writeJSON('profile.json', { name: 'Updated', birthday: '', avatarDataUrl: '', partner: null })
    await store.writeCSV('balances/2026.csv', [
      ['month', 'accountId', 'balance'],
      ['2026-02', '1', '10'],
    ])
    await store.writeBinary('taxes/2026/files/a.pdf', new Uint8Array([1, 2, 3]).buffer)
    await store.delete('leverage.json')

    expect(localStorage.getItem('user-profile')).toContain('Updated')
    expect(localStorage.getItem('data-balances')).toContain('2026-02')
    expect(localStorage.getItem('__e2eSeedData')).toContain('Updated')
    expect(localStorage.getItem('__e2eSeedData')).toContain('a.pdf')
    expect(localStorage.getItem('__e2eSeedData')).not.toContain('leverage.json')
    expect(localStorage.getItem('leverage')).toBeNull()
  })

  it('restores the persisted snapshot over the seed data on the next load', async () => {
    ;(window as E2EWindow).__e2eSeedData = SEED
    const first = await openE2eVault()
    await first.writeJSON('profile.json', { name: 'Kept', birthday: '', avatarDataUrl: '', partner: null })

    delete (window as E2EWindow).__e2eFileStore
    const second = await openE2eVault()

    await expect(second.readJSON('profile.json', null)).resolves.toMatchObject({ name: 'Kept' })
  })

  it('announces the budget config file when the budget-changed window event arrives', async () => {
    ;(window as E2EWindow).__e2eSeedData = SEED
    const store = await openE2eVault()
    const heard = vi.fn()
    const off = store.subscribe('budget/categories.json', heard)

    window.dispatchEvent(new Event('budget-changed'))
    off()

    expect(heard).toHaveBeenCalledOnce()
  })

  it('listens for that event once per vault, however often the vault is opened', async () => {
    const store = await openE2eVault()
    const heard = vi.fn()
    store.subscribe('budget/categories.json', heard)
    await openE2eVault()

    window.dispatchEvent(new Event('budget-changed'))

    expect(heard).not.toHaveBeenCalled()
  })
})
