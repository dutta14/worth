import type { Result } from '../result'
import type { SaveOptions, Snapshot } from '../types'

export interface FinancialGoal {
  id: number
  goalName: string
  createdAt: string

  // Personal & Timeline Info
  birthday: string
  goalCreatedIn: string
  goalEndYear: string
  resetExpenseMonth: boolean
  retirementAge: number

  // Expense Details
  expenseMonth: number
  expenseValue: number
  monthlyExpenseValue: number
  expenseValueMar2026: number
  expenseValue2047: number
  monthlyExpenseRetirement: number

  // Financial Parameters
  safeWithdrawalRate: number
  growth: number

  // User Overrides
  savingsOverride?: number | null
  annualSpending?: number | null
  projectedFIDateISO?: string | null
  incomeTaxRate?: number | null

  // Calculated Fields
  retirement: string
  fiGoal: number
  progress: number
}

export interface GwGoal {
  id: number
  fiGoalId: number
  label: string
  createdAt: string
  disburseAge: number
  disburseAmount: number // in goal-creation-year (today's) dollars
  growthRate: number // % per year, independent of FI growth rate
  currentSavings: number // current savings allocated toward this goal
}

export interface GoalsData {
  financialGoals: FinancialGoal[]
  gwGoals: GwGoal[]
}

export type GoalsPart = 'financial' | 'gw'

export interface GoalsApi {
  /** Applies legacy migrations; a missing file reads as empty arrays. */
  get(): Promise<Result<Snapshot<GoalsData>>>
  replacePart(
    part: 'financial',
    goals: readonly FinancialGoal[],
    opts?: SaveOptions,
  ): Promise<Result<Snapshot<GoalsData>>>
  replacePart(part: 'gw', goals: readonly GwGoal[], opts?: SaveOptions): Promise<Result<Snapshot<GoalsData>>>
  importAll(data: GoalsData): Promise<Result<Snapshot<GoalsData>>>
  /** A fresh id for a new financial goal (integer on disk, milliseconds since the epoch). */
  nextFinancialId(): number
  /** Gives a new GW goal its id and creation time. */
  newGwGoal(goal: Omit<GwGoal, 'id' | 'createdAt'>): GwGoal
}
