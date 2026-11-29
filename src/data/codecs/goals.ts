import type { FinancialGoal, GoalsData, GwGoal } from '../../api/modules/goals'
import type { ValueCodec } from '../repositories/fileValueRepository'

/** goals.json as it is on disk: both halves are arrays, but their entries may still carry legacy field names. */
export interface RawGoals {
  financialGoals: unknown[]
  gwGoals: unknown[]
}

const asRecords = (items: readonly unknown[]): Record<string, unknown>[] => items as Record<string, unknown>[]

/** Renames the pre-"goal" field names (planName -> goalName and so on) and keeps every other field. */
const migrateFinancialFields = (items: readonly unknown[]): FinancialGoal[] =>
  asRecords(items).map(item => {
    const migrated = { ...item }
    if ('planName' in migrated) {
      migrated.goalName = migrated.planName
      delete migrated.planName
    }
    if ('planCreatedIn' in migrated) {
      migrated.goalCreatedIn = migrated.planCreatedIn
      delete migrated.planCreatedIn
    }
    if ('planEndYear' in migrated) {
      migrated.goalEndYear = migrated.planEndYear
      delete migrated.planEndYear
    }
    if ('monthlyExpense2047' in migrated) {
      migrated.monthlyExpenseRetirement = migrated.monthlyExpense2047
      delete migrated.monthlyExpense2047
    }
    return migrated as unknown as FinancialGoal
  })

/** Legacy GW goals pointed at their plan with `fiPlanId`. */
export const migrateGwGoals = (items: readonly unknown[]): GwGoal[] =>
  asRecords(items).map(item => {
    const migrated = { ...item }
    if ('fiPlanId' in migrated) {
      migrated.fiGoalId = migrated.fiPlanId
      delete migrated.fiPlanId
    }
    return migrated as unknown as GwGoal
  })

/** Renames legacy fields, then recomputes a stored fiGoal of 0 from the retirement expense and withdrawal rate. */
export const migrateFinancialGoals = (items: readonly unknown[]): FinancialGoal[] =>
  migrateFinancialFields(items).map(goal => {
    if (goal.fiGoal === 0 && goal.expenseValue2047 > 0 && goal.safeWithdrawalRate > 0) {
      return { ...goal, fiGoal: goal.expenseValue2047 / (goal.safeWithdrawalRate / 100) }
    }
    return goal
  })

export const migrateGoalsData = (raw: RawGoals): GoalsData => ({
  financialGoals: migrateFinancialGoals(raw.financialGoals),
  gwGoals: migrateGwGoals(raw.gwGoals),
})

/**
 * goals.json holds `{ financialGoals, gwGoals }`. A half that is not an array reads as empty, as it always has,
 * and any other top-level key is not kept (the old writer did not keep it either). Migration is not part of the
 * codec's decode: the repository migrates what it hands out, and writes one half without rewriting the other.
 */
export const goalsCodec: ValueCodec<RawGoals> = {
  decode: raw => {
    // Anything that is not an object reads as an empty file, as loadGoalsFile did.
    const file = (raw !== null && typeof raw === 'object' ? raw : {}) as Partial<RawGoals>
    return {
      financialGoals: Array.isArray(file.financialGoals) ? file.financialGoals : [],
      gwGoals: Array.isArray(file.gwGoals) ? file.gwGoals : [],
    }
  },
  encode: value => ({ financialGoals: value.financialGoals, gwGoals: value.gwGoals }),
}
