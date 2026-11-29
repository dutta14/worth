import { describe, expect, it } from 'vitest'
import { err, ok } from '../../../api/result'
import type { FinancialGoal, GwGoal } from '../../../api/modules/goals'
import type { GoalsStore } from '../../ports/goalsStore'
import { createGoalsApi } from './goals'

const goal = (id: number) => ({ id }) as unknown as FinancialGoal
const gw = (id: number) => ({ id }) as unknown as GwGoal

const fakeStore = (failPart?: 'financial' | 'gw') => {
  const saved: [string, unknown][] = []
  const store: GoalsStore = {
    load: async () => ok({ value: { financialGoals: [], gwGoals: [] }, revision: 'r' }),
    savePart: async (part, value) => {
      if (part === failPart) return err('Unavailable', 'no')
      saved.push([part, value])
      return ok({ value: { financialGoals: [], gwGoals: [] }, revision: 'r' })
    },
  }
  return { store, saved }
}

const deps = (store: GoalsStore) => ({
  store,
  ids: { numeric: () => 1700, unique: (prefix = '') => `${prefix}u` },
  clock: { now: () => new Date('2025-06-01T10:00:00.000Z') },
})

describe('createGoalsApi', () => {
  it('imports the financial half and then the GW half', async () => {
    const { store, saved } = fakeStore()
    const result = await createGoalsApi(deps(store)).importAll({ financialGoals: [goal(1)], gwGoals: [gw(2)] })
    expect(result.ok).toBe(true)
    expect(saved).toEqual([
      ['financial', [goal(1)]],
      ['gw', [gw(2)]],
    ])
  })

  it('stops at the first half that fails to save', async () => {
    const { store, saved } = fakeStore('financial')
    const result = await createGoalsApi(deps(store)).importAll({ financialGoals: [goal(1)], gwGoals: [gw(2)] })
    expect(!result.ok && result.error.code).toBe('Unavailable')
    expect(saved).toEqual([])
  })

  it('gives a new GW goal an id and creation time from the id generator and the clock', () => {
    const { store } = fakeStore()
    const made = createGoalsApi(deps(store)).newGwGoal({ fiGoalId: 3, label: 'House' } as Omit<
      GwGoal,
      'id' | 'createdAt'
    >)
    expect(made).toMatchObject({ id: 1700, createdAt: '2025-06-01T10:00:00.000Z', fiGoalId: 3, label: 'House' })
  })

  it('hands out the next financial goal id from the id generator', () => {
    const { store } = fakeStore()
    expect(createGoalsApi(deps(store)).nextFinancialId()).toBe(1700)
  })
})
