import type { Result } from '../result'
import type { SaveOptions, Snapshot } from '../types'
import type { AssetAllocation } from './accounts'

/* ── Persisted types ──────────────────────────────────────────── */

/** Identity is the trimmed name; there is no id. */
export interface FISim {
  name: string
  annualExpense: number
  inflationRate: number
  growthRate: number
  postBoundaryGrowth: number
  boundaryYear: number
  lastYear: number
  retireYear: number
  primary401kYear: number
  partner401kYear: number
  includeGwLiquid: boolean
  corpusNeeded?: number
  gap?: number
}

/** The manual yearly log kept by the Growth tab. */
export interface ManualYearLog {
  grossIncome?: number
  taxes?: number
  netIncome?: number
  savings?: number
}

export type LeverageAllocationType = 'loan' | 'mortgage'

export interface LeverageAllocation {
  id: string
  label: string
  type: LeverageAllocationType
  sharePct: string
  downPaymentPct: string
  mortgageRate: string
  upgradeFromAccountId?: number
}

export interface LeverageScenario {
  id: string
  name: string
  target: string
  allocations: LeverageAllocation[]
}

export interface LeverageSettings {
  target: string
  scenarios: LeverageScenario[]
  mainAllocations: LeverageAllocation[]
  currentScenarioName: string
  chartStart: string
}

export interface PaydownLoan {
  id: number
  type: 'loan' | 'credit-card'
  name: string
  principal: number
  annualRate: number
  termMonths: number
  startDate: string
  linkedAccountId: number
  monthlyPayment?: number
}

export type Scope = 'total' | 'fi' | 'gw'

export type GoalOwner = 'primary' | 'partner'

export interface GradualGoal {
  type: 'gradual'
  owner: GoalOwner
  startAge: number
  endAge: number
  /** pct per group index at start — must sum to 100 */
  startPcts: number[]
  /** pct per group index at end — must sum to 100 */
  endPcts: number[]
}

export interface ConstantGoal {
  type: 'constant'
  /** pct per group index — must sum to 100 */
  pcts: number[]
}

export type RatioGoal = GradualGoal | ConstantGoal

export interface CustomRatio {
  id: string
  name: string
  scope: Scope
  groups: { label: string; classes: AssetAllocation[] }[]
  goals?: Partial<Record<Scope, RatioGoal>>
}

/** Device-local (preference store), clamped on load and update. */
export interface GrowthSettings {
  preBoundaryGrowth: number
  postBoundaryGrowth: number
  ageBoundary: number
  gwGrowth: number
  inflation: number
  retirementCap: number
  nonRetirementBase: number
  primaryRetirementAccessAge: number
  partnerRetirementAccessAge: number
}

/* ── API ──────────────────────────────────────────────────────── */

export interface ValueApi<T> {
  /** A missing file reads as the documented default. */
  get(): Promise<Result<Snapshot<T>>>
  replace(value: T, opts?: SaveOptions): Promise<Result<Snapshot<T>>>
}

/** Per-goal rates that replace the global growth rates for one FI goal. */
export interface FiGrowthOverride {
  preBoundaryGrowth?: number
  postBoundaryGrowth?: number
}

export interface GrowthSettingsApi {
  /** Synchronous: device-local, an unparseable value reads as defaults. */
  get(): GrowthSettings
  /** Sanitizes and clamps; an invalid field keeps its current value. */
  update(patch: Partial<GrowthSettings>): GrowthSettings
  /** An FI goal override holds a pre- and a post-boundary rate; a GW goal override is one rate. */
  getOverride(kind: 'fi', goalId: number): FiGrowthOverride | null
  getOverride(kind: 'gw', goalId: number): number | null
  setOverride(kind: 'fi', goalId: number, value: FiGrowthOverride | null): void
  setOverride(kind: 'gw', goalId: number, value: number | null): void
}

export interface PaydownLoansApi extends ValueApi<readonly PaydownLoan[]> {
  /** A fresh loan id: the current time in milliseconds, as before. */
  newId(): number
}

export interface AllocationRatiosApi extends ValueApi<readonly CustomRatio[]> {
  /** A fresh ratio id, unique within the file. */
  newId(): string
}

export interface ToolsApi {
  fiSimulations: ValueApi<readonly FISim[]>
  savingsOverrides: ValueApi<Record<number, ManualYearLog>>
  leverage: ValueApi<LeverageSettings>
  paydownLoans: PaydownLoansApi
  allocationRatios: AllocationRatiosApi
  growthSettings: GrowthSettingsApi
}
