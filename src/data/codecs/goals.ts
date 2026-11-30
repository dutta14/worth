import type { FinancialGoal, GoalsData, GwGoal } from '../../api/modules/goals'
import type { ValueCodec } from '../repositories/fileValueRepository'
import { joinList, joinRecord, keysOf, splitList, splitRecord } from './extra'
import type { ListExtra, RecordExtra } from './extra'

/** goals.json as it is on disk: both halves are arrays, but their entries may still carry legacy field names. */
export interface RawGoals {
  financialGoals: unknown[]
  gwGoals: unknown[]
}

/** The pre-"goal" field names. They are read (and migrated by the repository), so they are not unknown fields. */
type LegacyFinancialFields = Record<'planName' | 'planCreatedIn' | 'planEndYear' | 'monthlyExpense2047', unknown>
type LegacyGwFields = Record<'fiPlanId', unknown>

const TOP_KEYS = keysOf<RawGoals>({ financialGoals: true, gwGoals: true })
const FINANCIAL_KEYS = keysOf<FinancialGoal & LegacyFinancialFields>({
  id: true,
  goalName: true,
  createdAt: true,
  birthday: true,
  goalCreatedIn: true,
  goalEndYear: true,
  resetExpenseMonth: true,
  retirementAge: true,
  expenseMonth: true,
  expenseValue: true,
  monthlyExpenseValue: true,
  expenseValueMar2026: true,
  expenseValue2047: true,
  monthlyExpenseRetirement: true,
  safeWithdrawalRate: true,
  growth: true,
  savingsOverride: true,
  annualSpending: true,
  projectedFIDateISO: true,
  incomeTaxRate: true,
  retirement: true,
  fiGoal: true,
  progress: true,
  planName: true,
  planCreatedIn: true,
  planEndYear: true,
  monthlyExpense2047: true,
})
const GW_KEYS = keysOf<GwGoal & LegacyGwFields>({
  id: true,
  fiGoalId: true,
  label: true,
  createdAt: true,
  disburseAge: true,
  disburseAmount: true,
  growthRate: true,
  currentSavings: true,
  fiPlanId: true,
})

/** What goals.json holds that the goals do not: its own unknown fields, and those of each goal of either half. */
export interface GoalsExtra {
  readonly top: RecordExtra | undefined
  readonly financial: ListExtra
  readonly gw: ListExtra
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
 * goals.json holds `{ financialGoals, gwGoals }`. A half that is not an array reads as empty, as it always has.
 * Any other top-level key, and any field of a goal this version does not know, is kept aside and written back (goals
 * by id). Migration is not part of the codec's decode: the repository migrates what it hands out, and writes one half
 * without rewriting the other.
 */
export const goalsCodec: ValueCodec<RawGoals, GoalsExtra | undefined> = {
  decode: raw => {
    // Anything that is not an object reads as an empty file, as loadGoalsFile did.
    const file = (raw !== null && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}) as Record<string, unknown>
    const financial = Array.isArray(file.financialGoals)
      ? splitList<unknown>(file.financialGoals, FINANCIAL_KEYS)
      : { known: [], extra: new Map() }
    const gw = Array.isArray(file.gwGoals) ? splitList<unknown>(file.gwGoals, GW_KEYS) : { known: [], extra: new Map() }
    return {
      known: { financialGoals: financial.known, gwGoals: gw.known },
      extra: { top: splitRecord(file, TOP_KEYS).extra, financial: financial.extra, gw: gw.extra },
    }
  },
  encode: (value, extra) =>
    joinRecord(
      {
        financialGoals: joinList(value.financialGoals, extra?.financial),
        gwGoals: joinList(value.gwGoals, extra?.gw),
      },
      extra?.top,
    ),
}
