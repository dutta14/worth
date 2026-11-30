import type { Result } from '../result'
import type { Month } from '../types'
import type { Account, AssetAllocation } from './accounts'
import type { Balance } from './balances'
import type { BudgetStore, BudgetSummary, BudgetTargetsFile, CategoryGroup } from './budget'
import type { FinancialGoal, GwGoal } from './goals'
import type { GrowthSettings, PaydownLoan, RatioGoal, Scope } from './tools'
import type { Transaction } from './transactions'

export type MonthKey = string // 'YYYY-MM', validated by isMonthKey

/* ── Month status and check-in ────────────────────────────────── */

export interface MonthStatus {
  month: MonthKey
  expected: Account[]
  present: Account[]
  missing: Account[]
  isPartial: boolean
}

export type CheckInKind = 'hidden' | 'future-only' | 'partial' | 'due' | 'up-to-date'

export interface CheckInState {
  kind: CheckInKind
  reportingMonth: MonthKey | null
  status: MonthStatus | null
  targetMonth: MonthKey | null
  daysSinceMonthEnd: number | null
  isStale: boolean
  futureMonths: MonthKey[]
}

/* ── Annual review ────────────────────────────────────────────── */

export type AnchorStatus = 'exact' | 'nearest' | 'incomplete' | 'missing'
export interface AccountRef {
  id: number
  name: string
}

export interface MonthTotal {
  total: number
  missing: AccountRef[]
}

export interface NetWorthAnchor {
  /** YYYY-MM actually used */
  month: string | null
  /** null when status is 'missing' */
  total: number | null
  status: AnchorStatus
  /** Only for 'incomplete' */
  missing: AccountRef[]
}
/** One entry of the 12-month series, Jan to Dec */
export interface MonthPoint {
  month: string
  total: number | null
  complete: boolean
}

export interface NetWorthReview {
  start: NetWorthAnchor
  end: NetWorthAnchor
  /** null unless both anchors are exact or nearest and their months differ */
  change: number | null
  /** null when start.total is 0 or change is null */
  changePct: number | null
  startNegative: boolean
  series: MonthPoint[]
}

export type CashflowSource = 'budget' | 'manual' | 'budget-partial' | 'none'
export interface CashflowReview {
  source: CashflowSource
  income: number | null
  expenses: number | null
  savings: number | null
  /** Percent, e.g. 35 for 35% */
  savingsRate: number | null
  /** YYYY-MM with a readable CSV */
  monthsCovered: string[]
  /** Expected but missing (or unreadable) */
  gapMonths: string[]
  unreadableMonths: string[]
  mismatch: {
    manualIncome: number | null
    manualSavings: number | null
    budgetIncome: number
    budgetSavings: number
    /** Which figure(s) went past the mismatch threshold */
    incomeDiffers: boolean
    savingsDiffers: boolean
  } | null
}

export interface GroupSpend {
  id: string
  name: string
  amount: number
  /** Percent of positive spend */
  share: number
}
export interface SpendingReview {
  /** Up to 5 */
  top: GroupSpend[]
  other: { count: number; amount: number; share: number } | null
  /** Sum of groups with net negative spend (a credit), as a positive number */
  refundOnlyTotal: number
  uncategorizedShare: number | null
}

export interface GoalSnapshot {
  goalId: number
  name: string
  target: number
  startBalance: number | null
  endBalance: number | null
  /** Raw GW balance at the usable ending anchor; not part of FI progress or its target. */
  endGwBalance: number | null
  /** Present value of the goal's GW goals; null when the goal has none. */
  gwTarget: number | null
  startPct: number | null
  endPct: number | null
  startGwPct: number | null
  endGwPct: number | null
}

export type ReviewNote =
  | { code: 'anchor-incomplete'; which: 'start' | 'end'; month: string; accounts: AccountRef[] }
  | { code: 'anchor-nearest'; which: 'start' | 'end'; month: string }
  | { code: 'in-progress'; throughMonth: string }
  | { code: 'single-month' }
  | { code: 'negative-start' }
  | { code: 'budget-partial'; gapMonths: string[]; covered: number; expected: number }
  | { code: 'unreadable'; months: string[] }
  | { code: 'source-manual' }
  | { code: 'mismatch' }
  | { code: 'income-zero' }
  | { code: 'refund-groups'; amount: number }
  | { code: 'uncategorized'; share: number }

export interface PriorYearSummary {
  netWorthChange: number | null
  income: number | null
  expenses: number | null
  savingsRate: number | null
}

export interface AnnualReview {
  year: number
  status: 'complete' | 'in-progress' | 'empty'
  netWorth: NetWorthReview
  cashflow: CashflowReview
  /** null when there are no readable transactions or the cashflow source is manual */
  spending: SpendingReview | null
  goals: GoalSnapshot[]
  /** Goals that existed by year end but have no positive target today, so they are not listed */
  skippedGoals: number
  /** Ordered; UI and CSV render the same list */
  notes: ReviewNote[]
  /** Same selector for year - 1, one level deep; null when that year is empty */
  prior: PriorYearSummary | null
}

/* ── Goals ────────────────────────────────────────────────────── */

export interface GoalMetrics {
  fiTarget: number
  fiProgress: number
  fiMonthly: number
  gwTotal: number
  gwProgress: number
  gwMonthly: number
  retirementYear: number
  retirementMonth: number
  projectedFIDate: Date | null
  projectedFILabel: string | null
  projectedState: 'reached' | 'projected' | 'not-reachable' | 'no-budget' | 'no-goal'
}

/** Everything a goal calculation reads besides the goal itself. */
export interface GoalContext {
  accounts: readonly Account[]
  balances: readonly Balance[]
  gwGoals: readonly GwGoal[]
  growth: GrowthSettings
  now: Date
  /** The profile's birthday ("YYYY-MM-DD"); empty when it is not set. */
  profileBirthday: string
  /** The latest budget summary; null when the user has no budget data. */
  budget: BudgetSummary | null
}

/** What `requiredMonthlySaving` reads; the growth rate is passed in because a goal may override it. */
export interface RequiredSavingInput {
  fiTotal: number
  fiGoal: number
  preBoundaryGrowth: number
  /** The latest month with balances; undefined when there are none. */
  latestMonth: Month | undefined
  retirementAge: number
  /** The birthday retirement is counted from: the goal's own, else the profile's. */
  birthday: string
}

export interface ProjectionRow {
  month: string
  expense: number
  remaining: number
  phase: 'accumulation' | 'coasting' | 'drawdown'
  growthRate?: number
  monthlyGrowth?: number
  monthlySaved?: number
  retirementPrimary?: number
  retirementPartner?: number
  nonRetirement?: number
  contribPrimary?: number
  contribPartner?: number
  contribNonRet?: number
  primaryLocked?: boolean
  partnerLocked?: boolean
}

export type Lifecycle = ProjectionRow[]

/* ── Tools ────────────────────────────────────────────────────── */

export interface FICalcInput {
  annualExpense: number
  inflationRate: number // percentage, e.g. 3 for 3%
  growthRate: number // percentage, e.g. 8 for 8% (pre-boundary)
  postBoundaryGrowth: number // percentage, e.g. 6 for 6%
  boundaryYear: number // calendar year when growth switches
  yearsToRetire: number
  yearsInRetirement: number
  fiRetirementPrimary: number
  fiRetirementPartner: number
  fiNonRetirement: number
  gwLiquid: number
  includeGwLiquid: boolean
  primary401kYear: number
  primary401kMonth: number // 1-based (1=Jan, 9=Sep)
  partner401kYear: number
  partner401kMonth: number // 1-based
  retireYear: number
  lastYear: number
  thisYear: number
  primaryName?: string
  partnerName?: string
}

export interface FICalcProjectionRow {
  month: string
  phase: 'saving' | 'drawdown'
  expense: number
  bonus: number
  netWorth: number
  nonRet: number
  primaryRet: number
  partnerRet: number
  monthlySaved: number
  growthRate: number
  injection: string | null
  nonRetGrowth: number
  primaryRetGrowth: number
  partnerRetGrowth: number
}

export interface FICalcResult {
  corpusNeededFromNonRetirement: number
  primary401kAtAccess: number
  partner401kAtAccess: number
  fiNonRetAtRetire: number
  gwLiquidAtRetire: number
  existingAtRetire: number
  gap: number
  monthlySaving: number
  monthsToSave: number
  monthlyExpenseAtRetirement: number
  yearsToRetire: number
  monthByMonth: FICalcProjectionRow[]
}

/** Balance of a loan by month, keyed by 'YYYY-MM'. */
export type ExpectedSchedule = ReadonlyMap<Month, number>

export interface SpendingTargetsLine {
  text: string
  /** Drives the icon shape: up-triangle when any group is over, check otherwise. */
  anyOver: boolean
}

export interface SpendingTargetsArgs {
  groups: readonly CategoryGroup[]
  targets: BudgetTargetsFile
  anchorMonth: MonthKey
  transactionsByMonth: Readonly<Record<MonthKey, ReadonlyArray<Pick<Transaction, 'category' | 'amount'>>>>
  nowMonth: MonthKey
}

/** Balance per asset class for the latest month. Finalized when the calculation moves (M4). */
export type AllocationBreakdown = Partial<Record<AssetAllocation, number>>

/** Latest-month value per asset class for the whole portfolio and for each goal type; empty without balances. */
export type AllocationByScope = ReadonlyMap<Scope, ReadonlyMap<AssetAllocation, number>>

export interface AllocationOwnerNames {
  primary: string
  partner: string
}

export interface AllocationAccountRow {
  id: number
  name: string
  value: number
  isDebt: boolean
  owner: string
  ownerName: string
}

export interface AllocationHistoryPoint {
  month: Month
  value: number
}

/** Finalized when the calculation moves (M6). */
export interface Cashflow {
  income: number
  expenses: number
  savings: number
}

export interface BudgetYearTotals {
  totalIncome: number
  /** Each expense category's net spend counts as a positive number, then they are added. */
  totalExpense: number
}

/** The latest month's totals the leverage planner works from. */
export interface LeverageTotals {
  totalAssets: number
  totalLiabilities: number
  netWorth: number
}

export interface AcquisitionResult {
  acquisitionAmount: number
  purchasePrice: number
  downPayment: number
  newAssets: number
  newLiabilities: number
  newRatio: number
  netWorth: number
}

export type CashflowPeriod = 'month' | 'quarter' | 'half'

export interface CalculationsApi {
  // pure
  netWorth(accounts: readonly Account[], balances: readonly Balance[]): ReadonlyMap<Month, MonthTotal>
  goalTotals(accounts: readonly Account[], balances: readonly Balance[]): { fiTotal: number; gwTotal: number }
  monthStatus(
    accounts: readonly Account[],
    balances: readonly Balance[],
    month: Month,
    reportingMonth: Month,
  ): MonthStatus
  checkInState(accounts: readonly Account[], balances: readonly Balance[], now: Date): CheckInState
  parseBalanceCsv(
    text: string,
    accounts: readonly Account[],
    balances: readonly Balance[],
  ): { accounts: Account[]; balances: Balance[] }
  formatBalanceCsv(accounts: readonly Account[], balances: readonly Balance[]): string
  goalMetrics(goal: FinancialGoal, ctx: GoalContext): GoalMetrics
  lifecycle(goal: FinancialGoal, ctx: GoalContext): Lifecycle
  /** Monthly saving that grows `fiTotal` to `fiGoal` by retirement; null when there is no goal amount or no balance month. */
  requiredMonthlySaving(input: RequiredSavingInput): number | null
  fiProjection(input: FICalcInput): FICalcResult | null
  /** Year-over-year percent change against the absolute previous value; null when `prev` is 0. */
  yoyDelta(cur: number, prev: number): number | null
  expectedSchedule(loan: PaydownLoan): ExpectedSchedule
  /** Assets divided by liabilities; null when there are no liabilities. */
  leverageRatio(totalAssets: number, totalLiabilities: number): number | null
  /** What to acquire to reach `targetRatio`; null when the target is not reachable by borrowing. */
  leverageAcquisition(totals: LeverageTotals, targetRatio: number, downPaymentPct: number): AcquisitionResult | null
  spendingTargetsLine(args: SpendingTargetsArgs): SpendingTargetsLine | null
  allocationBreakdown(accounts: readonly Account[], balances: readonly Balance[]): AllocationBreakdown
  allocationByScope(accounts: readonly Account[], balances: readonly Balance[]): AllocationByScope
  /** The active accounts behind one asset class in the latest month, largest first. */
  allocationAccountsForClass(
    accounts: readonly Account[],
    balances: readonly Balance[],
    scope: Scope,
    cls: AssetAllocation,
    names: AllocationOwnerNames,
  ): AllocationAccountRow[]
  /** One asset class's value in every month; liabilities subtract. */
  allocationClassHistory(
    accounts: readonly Account[],
    balances: readonly Balance[],
    scope: Scope,
    cls: AssetAllocation,
  ): AllocationHistoryPoint[]
  /** Whole years old on `now`; null for a missing or unparseable birthday. */
  ageOn(birthday: string | undefined, now: Date): number | null
  /** Target percentage per group on a ratio goal; gradual goals interpolate by age. Null when it does not fit. */
  goalPercentages(goal: RatioGoal, numGroups: number, age: number | null): number[] | null
  cashflow(store: BudgetStore, period: CashflowPeriod): Cashflow
  // read use cases
  annualReview(year: number): Promise<Result<AnnualReview>>
  /** Years that have any balance, transaction month or manual log plus this year, newest first, and the one to open. */
  annualReviewYears(): Promise<Result<{ years: number[]; defaultYear: number }>>
  lastYearExpense(year: number): Promise<Result<number>>
  /** Income and expense totals per calendar year that has readable transactions. */
  budgetYearTotals(): Promise<Result<ReadonlyMap<number, BudgetYearTotals>>>
}
