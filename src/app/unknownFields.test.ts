import { describe, expect, it } from 'vitest'
import type { DomainApi } from '../api'
import { systemClock } from '../platform/clock'
import { createIdGenerator } from '../platform/idGenerator'
import { createPreferenceStore } from '../platform/preferenceStore'
import { MemoryFileStore } from '../data/storage/adapters/memory'
import { compose } from './compose'

/*
 * Rule 1 of the layering (design 10.2): an edit through the API never drops a field the file holds that this version
 * does not know. Each module reads a file that carries such fields, edits a known field, saves, and the file on
 * disk still holds the unknown ones next to the edit.
 */

const setup = () => {
  const store = new MemoryFileStore()
  const api: DomainApi = compose({
    fileStore: store,
    clock: systemClock,
    ids: createIdGenerator(systemClock),
    prefs: createPreferenceStore(),
  })
  return { store, api }
}

const read = (store: MemoryFileStore, path: string) => store.readJSON<unknown>(path, null)

describe('unknown fields survive an edit through the API', () => {
  it('on accounts', async () => {
    const { store, api } = setup()
    await store.writeJSON('accounts.json', [
      {
        id: 1,
        name: 'Checking',
        type: 'liquid',
        owner: 'primary',
        status: 'active',
        goalType: 'fi',
        futureAccountField: { a: 1 },
      },
    ])
    const accounts = await api.accounts.list()
    if (!accounts.ok) throw new Error('read failed')
    expect(JSON.stringify(accounts.value.value)).not.toContain('futureAccountField')

    await api.accounts.replace(accounts.value.value.map(a => ({ ...a, name: 'Joint checking' })))

    expect(await read(store, 'accounts.json')).toEqual([
      {
        id: 1,
        name: 'Joint checking',
        type: 'liquid',
        owner: 'primary',
        status: 'active',
        goalType: 'fi',
        futureAccountField: { a: 1 },
      },
    ])
  })

  it('on goals, in both halves and at the top of the file', async () => {
    const { store, api } = setup()
    await store.writeJSON('goals.json', {
      financialGoals: [{ id: 1, goalName: 'Retire', futureGoalField: 1 }],
      gwGoals: [{ id: 2, fiGoalId: 1, label: 'Trip', futureGwField: 2 }],
      futureTop: 'x',
    })
    const goals = await api.goals.get()
    if (!goals.ok) throw new Error('read failed')

    await api.goals.replacePart(
      'financial',
      goals.value.value.financialGoals.map(g => ({ ...g, goalName: 'Retire early' })),
    )

    expect(await read(store, 'goals.json')).toEqual({
      financialGoals: [{ id: 1, goalName: 'Retire early', futureGoalField: 1 }],
      gwGoals: [{ id: 2, fiGoalId: 1, label: 'Trip', futureGwField: 2 }],
      futureTop: 'x',
    })
  })

  it('on paydown loans', async () => {
    const { store, api } = setup()
    await store.writeJSON('paydown-loans.json', [{ id: 7, name: 'Car', principal: 100, futureLoanField: true }])
    const loans = await api.tools.paydownLoans.get()
    if (!loans.ok) throw new Error('read failed')

    await api.tools.paydownLoans.replace(loans.value.value.map(l => ({ ...l, principal: 90 })))

    expect(await read(store, 'paydown-loans.json')).toEqual([
      { id: 7, name: 'Car', principal: 90, futureLoanField: true },
    ])
  })

  it('on tax checklist items and on the year file', async () => {
    const { store, api } = setup()
    await store.writeJSON('taxes/2025.json', {
      items: [{ id: '1', label: 'W-2', accountIds: [], files: [], futureItemField: 'y' }],
      futureYearField: 3,
    })
    const year = await api.taxes.getYear(2025)
    if (!year.ok) throw new Error('read failed')

    await api.taxes.saveYear(2025, { items: year.value.value.items.map(i => ({ ...i, label: 'W-2 (Alex)' })) })

    expect(await read(store, 'taxes/2025.json')).toEqual({
      items: [{ id: '1', label: 'W-2 (Alex)', accountIds: [], files: [], futureItemField: 'y' }],
      futureYearField: 3,
    })
  })

  it('on the profile', async () => {
    const { store, api } = setup()
    await store.writeJSON('profile.json', { name: 'Jane', avatarDataUrl: '', birthday: '', futureProfileField: [1] })

    await api.profile.update({ name: 'Janet' })

    expect(await read(store, 'profile.json')).toEqual({
      name: 'Janet',
      avatarDataUrl: '',
      birthday: '',
      futureProfileField: [1],
    })
  })

  it('on the budget category config and the targets', async () => {
    const { store, api } = setup()
    await store.writeJSON('budget/categories.json', {
      version: 1,
      years: [2025],
      categoryGroups: [{ id: 'housing', name: 'Housing', categories: ['Rent'], futureGroupField: 1 }],
      futureConfigField: 2,
    })
    await store.writeJSON('budget/targets.json', {
      version: 1,
      groups: { housing: { label: 'Housing', history: [{ from: null, monthly: 100 }], futureTargetField: 3 } },
      futureTargetsField: 4,
    })

    const config = await api.budget.getConfig()
    const targets = await api.budget.getTargets()
    if (!config.ok || !targets.ok) throw new Error('read failed')
    await api.budget.saveConfig({
      ...config.value.value,
      categoryGroups: config.value.value.categoryGroups.map(g => (g.id === 'housing' ? { ...g, name: 'Home' } : g)),
    })
    await api.budget.saveTargets({
      ...targets.value.value,
      groups: { housing: { ...targets.value.value.groups.housing, label: 'Home' } },
    })

    const written = (await read(store, 'budget/categories.json')) as {
      categoryGroups: { id: string }[]
    } & Record<string, unknown>
    expect(written).toMatchObject({ years: [2025], futureConfigField: 2 })
    expect(written.categoryGroups.find(g => g.id === 'housing')).toEqual({
      id: 'housing',
      name: 'Home',
      categories: ['Rent'],
      futureGroupField: 1,
    })
    expect(await read(store, 'budget/targets.json')).toMatchObject({
      groups: { housing: { label: 'Home', futureTargetField: 3 } },
      futureTargetsField: 4,
    })
  })
})
