import type { FinancialGoal, GwGoal } from '../../../api/modules/goals'

/** The GW fields a caller may change; a goal's id, creation time and parent goal never change. */
export type GwGoalUpdates = Partial<Omit<GwGoal, 'id' | 'createdAt' | 'fiGoalId'>>

/** A new financial goal goes to the front of the list. */
export const createGoal = (goals: readonly FinancialGoal[], goal: FinancialGoal): FinancialGoal[] => [goal, ...goals]

/** Replaces the goal with that id; the position is kept and an unknown id changes nothing. */
export const updateGoal = (goals: readonly FinancialGoal[], goalId: number, updated: FinancialGoal): FinancialGoal[] =>
  goals.map(goal => (goal.id === goalId ? updated : goal))

export const deleteGoal = (goals: readonly FinancialGoal[], goalId: number): FinancialGoal[] =>
  goals.filter(goal => goal.id !== goalId)

/** The list in the supplied id order. Ids that match no goal are dropped, and a goal missing from `ids` is dropped too. */
export const reorderGoals = (goals: readonly FinancialGoal[], ids: readonly number[]): FinancialGoal[] => {
  const byId = new Map(goals.map(goal => [goal.id, goal]))
  return ids.map(id => byId.get(id)).filter((goal): goal is FinancialGoal => goal !== undefined)
}

/** The goal with a trimmed name, or null when the name is empty once trimmed. */
export const renameGoal = (goal: FinancialGoal, name: string): FinancialGoal | null => {
  const trimmed = name.trim()
  return trimmed === '' ? null : { ...goal, goalName: trimmed }
}

/** A new GW goal goes to the end of the list. */
export const createGwGoal = (gwGoals: readonly GwGoal[], goal: GwGoal): GwGoal[] => [...gwGoals, goal]

/** Merges the permitted fields into the GW goal with that id. */
export const updateGwGoal = (gwGoals: readonly GwGoal[], id: number, updates: GwGoalUpdates): GwGoal[] =>
  gwGoals.map(goal => (goal.id === id ? { ...goal, ...updates } : goal))

export const deleteGwGoal = (gwGoals: readonly GwGoal[], id: number): GwGoal[] => gwGoals.filter(goal => goal.id !== id)

export const deleteGwGoalsForFiGoal = (gwGoals: readonly GwGoal[], fiGoalId: number): GwGoal[] =>
  gwGoals.filter(goal => goal.fiGoalId !== fiGoalId)

/** The GW goals of `sourceGoalId` as templates for `newGoalId`, with nothing saved toward them yet. */
export const copyGwGoalTemplates = (
  gwGoals: readonly GwGoal[],
  sourceGoalId: number,
  newGoalId: number,
): Omit<GwGoal, 'id' | 'createdAt'>[] =>
  gwGoals
    .filter(goal => goal.fiGoalId === sourceGoalId)
    .map(goal => ({
      fiGoalId: newGoalId,
      label: goal.label,
      disburseAge: goal.disburseAge,
      disburseAmount: goal.disburseAmount,
      growthRate: goal.growthRate,
      currentSavings: 0,
    }))
