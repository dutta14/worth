/*
 * TODO(M9): delete. The goal rules the hooks apply, reachable from the UI through the composition root.
 * The layer rules stop UI files importing src/domain, so the hooks that still hold the goal lists in state take the
 * pure list rules from here until the lists themselves move behind api.goals.
 */
export {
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
} from '../domain/modules/goals/rules'
export type { GwGoalUpdates } from '../domain/modules/goals/rules'
