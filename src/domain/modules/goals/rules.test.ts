import { describe, expect, it } from 'vitest'
import type { FinancialGoal, GwGoal } from '../../../api/modules/goals'
import {
  copyGwGoalTemplates,
  createGoal,
  createGwGoal,
  deleteGoal,
  deleteGwGoal,
  deleteGwGoalsForFiGoal,
  renameGoal,
  reorderGoals,
  updateGoal,
  updateGwGoal,
} from './rules'

const goal = (id: number, goalName = `G${id}`) => ({ id, goalName }) as unknown as FinancialGoal
const gw = (id: number, fiGoalId = 1, extra: Partial<GwGoal> = {}) =>
  ({ id, fiGoalId, label: `GW${id}`, createdAt: 'then', currentSavings: 5, ...extra }) as unknown as GwGoal

describe('financial goal rules', () => {
  it('creates a goal at the front of the list', () => {
    expect(createGoal([goal(1)], goal(2)).map(g => g.id)).toEqual([2, 1])
  })

  it('replaces a goal by id and keeps its position', () => {
    expect(updateGoal([goal(1), goal(2), goal(3)], 2, goal(2, 'New')).map(g => g.goalName)).toEqual(['G1', 'New', 'G3'])
  })

  it('leaves the list alone when updating or deleting an unknown id', () => {
    expect(updateGoal([goal(1)], 9, goal(9))).toEqual([goal(1)])
    expect(deleteGoal([goal(1)], 9)).toEqual([goal(1)])
  })

  it('deletes a goal by id', () => {
    expect(deleteGoal([goal(1), goal(2)], 1)).toEqual([goal(2)])
  })

  it('reorders to the supplied ids', () => {
    expect(reorderGoals([goal(1), goal(2), goal(3)], [3, 1, 2]).map(g => g.id)).toEqual([3, 1, 2])
  })

  it('drops supplied ids that match no goal', () => {
    expect(reorderGoals([goal(1), goal(2)], [2, 99, 1]).map(g => g.id)).toEqual([2, 1])
  })

  it('drops goals missing from the supplied ids', () => {
    expect(reorderGoals([goal(1), goal(2), goal(3)], [3, 1]).map(g => g.id)).toEqual([3, 1])
  })

  it('renames a goal with the name trimmed', () => {
    expect(renameGoal(goal(1), '  Early  ')?.goalName).toBe('Early')
  })

  it('rejects a name that is empty once trimmed', () => {
    expect(renameGoal(goal(1), '   ')).toBeNull()
    expect(renameGoal(goal(1), '')).toBeNull()
  })
})

describe('GW goal rules', () => {
  it('creates a GW goal at the end of the list', () => {
    expect(createGwGoal([gw(1)], gw(2)).map(g => g.id)).toEqual([1, 2])
  })

  it('merges the permitted fields into a GW goal and keeps the rest', () => {
    const [updated] = updateGwGoal([gw(1)], 1, { label: 'House', currentSavings: 10 })
    expect(updated).toMatchObject({ id: 1, fiGoalId: 1, createdAt: 'then', label: 'House', currentSavings: 10 })
  })

  it('leaves other GW goals alone when updating', () => {
    expect(updateGwGoal([gw(1), gw(2)], 2, { label: 'X' })[0]).toEqual(gw(1))
  })

  it('deletes a GW goal by id', () => {
    expect(deleteGwGoal([gw(1), gw(2)], 1)).toEqual([gw(2)])
  })

  it('deletes every GW goal of a financial goal', () => {
    expect(deleteGwGoalsForFiGoal([gw(1, 7), gw(2, 8), gw(3, 7)], 7)).toEqual([gw(2, 8)])
  })

  it('copies the GW goals of a financial goal as templates with nothing saved yet', () => {
    const templates = copyGwGoalTemplates(
      [gw(1, 7, { disburseAge: 40, disburseAmount: 100, growthRate: 6, currentSavings: 900 }), gw(2, 8)],
      7,
      9,
    )
    expect(templates).toEqual([
      { fiGoalId: 9, label: 'GW1', disburseAge: 40, disburseAmount: 100, growthRate: 6, currentSavings: 0 },
    ])
  })
})
