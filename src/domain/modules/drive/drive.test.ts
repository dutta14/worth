import { describe, expect, it } from 'vitest'
import type { Account } from '../../../api/modules/accounts'
import type { Profile } from '../../../api/modules/profile'
import type { TaxYear } from '../../../api/modules/taxes'
import { err, ok } from '../../../api/result'
import type { AccountsStore } from '../../ports/accountsStore'
import type { ProfileStore } from '../../ports/profileStore'
import type { TaxStore } from '../../ports/taxStore'
import type { TransactionsStore } from '../../ports/transactionsStore'
import { createDriveApi } from './drive'

const PROFILE: Profile = { name: '', avatarDataUrl: '', birthday: '' }

interface Seed {
  months?: Record<string, string>
  taxYears?: Record<number, TaxYear>
  accounts?: Account[]
  profile?: Profile
}

const failing = { months: false, years: false, year: 0, accounts: false, profile: false }

const build = (seed: Seed = {}, broken: Partial<typeof failing> = {}) => {
  const fails = { ...failing, ...broken }
  const transactions = {
    loadAll: async () =>
      fails.months
        ? err('Unavailable', 'no', 'transactions')
        : ok({
            value: Object.fromEntries(
              Object.entries(seed.months ?? {}).map(([month, csv]) => [month, { month, csv, uploadedAt: '' }]),
            ),
            revision: 'r',
          }),
  } as unknown as TransactionsStore
  const taxes = {
    listYears: async () =>
      fails.years ? err('Unavailable', 'no', 'taxes') : ok(Object.keys(seed.taxYears ?? {}).map(Number)),
    loadYear: async (year: number) =>
      year === fails.year
        ? err('Corrupt', 'no', 'taxes')
        : ok({ value: seed.taxYears?.[year] ?? { items: [] }, revision: 'r' }),
  } as unknown as TaxStore
  const accounts: AccountsStore = {
    load: async () =>
      fails.accounts ? err('Unavailable', 'no', 'accounts') : ok({ value: seed.accounts ?? [], revision: 'r' }),
    save: async () => err('Internal', 'unused'),
  }
  const profile: ProfileStore = {
    load: async () =>
      fails.profile ? err('Unavailable', 'no', 'profile') : ok({ value: seed.profile ?? PROFILE, revision: 'r' }),
    save: async () => err('Internal', 'unused'),
  }
  return createDriveApi({ transactions, taxes, accounts, profile })
}

const year = (): TaxYear => ({
  items: [
    {
      id: '1',
      label: 'W-2',
      owner: 'primary',
      category: 'paystub',
      accountIds: [1],
      files: [{ id: 'f1', name: 'w2.pdf', content: 'data', ext: 'pdf', uploadedAt: '2025-01-01' }],
    },
  ],
})

const tree = async (api: ReturnType<typeof build>) => {
  const result = await api.tree()
  if (!result.ok) throw new Error(result.error.message)
  return result.value
}

describe('drive.tree', () => {
  it('answers an empty Drive folder when there is no budget or tax data', async () => {
    const root = await tree(build())
    expect(root).toEqual({ name: 'Drive', slug: '', folders: [], files: [] })
  })

  it('builds year folders, newest first, with months oldest first and the display name', async () => {
    const root = await tree(build({ months: { '2025-02': 'b\n2', '2024-12': 'c\n3', '2025-01': 'a\n1' } }))
    const budget = root.folders.find(f => f.slug === 'budget')!
    expect(budget.name).toBe('Budget')
    expect(budget.folders.map(f => f.slug)).toEqual(['2025', '2024'])
    expect(budget.folders[0].files.map(f => f.slug)).toEqual(['2025-01', '2025-02'])
    expect(budget.folders[0].files[0]).toEqual({
      name: 'Jan 2025',
      slug: '2025-01',
      ext: 'csv',
      content: 'a\n1',
      uploadedAt: '',
    })
  })

  it('leaves out the Budget folder when there are no months', async () => {
    expect((await tree(build({ taxYears: { 2024: year() } }))).folders.map(f => f.slug)).toEqual(['taxes'])
  })

  it('leaves out the Taxes folder when no year holds a file', async () => {
    const root = await tree(build({ months: { '2025-01': 'a\n1' }, taxYears: { 2024: { items: [] } } }))
    expect(root.folders.map(f => f.slug)).toEqual(['budget'])
  })

  it('names tax owners from the profile and the linked accounts from the account list', async () => {
    const account = { id: 1, name: 'Fidelity 401k' } as Account
    const root = await tree(
      build({ taxYears: { 2024: year() }, accounts: [account], profile: { ...PROFILE, name: 'Jane' } }),
    )
    const file = root.folders[0].folders[0].files[0]
    expect(file.meta).toEqual({ owner: 'Jane', accounts: 'Fidelity 401k', category: 'Paystub' })
  })

  it('puts Budget before Taxes', async () => {
    const root = await tree(build({ months: { '2025-01': 'a\n1' }, taxYears: { 2024: year() } }))
    expect(root.folders.map(f => f.slug)).toEqual(['budget', 'taxes'])
  })

  it('leaves out Budget when the months cannot be read, and still lists the taxes', async () => {
    const root = await tree(build({ months: { '2025-01': 'a\n1' }, taxYears: { 2024: year() } }, { months: true }))
    expect(root.folders.map(f => f.slug)).toEqual(['taxes'])
  })

  it('skips a tax year that cannot be read and keeps the others', async () => {
    const root = await tree(build({ taxYears: { 2023: year(), 2024: year() } }, { year: 2023 }))
    expect(root.folders[0].folders.map(f => f.slug)).toEqual(['2024'])
  })

  it('answers an error when the tax years cannot be listed', async () => {
    const result = await build({}, { years: true }).tree()
    expect(!result.ok && result.error.code).toBe('Unavailable')
  })

  it('falls back to Primary when the profile and the accounts cannot be read', async () => {
    const root = await tree(build({ taxYears: { 2024: year() } }, { profile: true, accounts: true }))
    expect(root.folders[0].folders[0].files[0].meta).toMatchObject({ owner: 'Primary', accounts: '' })
  })
})
