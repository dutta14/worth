import type { Account } from '../../api/modules/accounts'
import type { Balance } from '../../api/modules/balances'
import type { GoalContext, GoalMetrics, Lifecycle, RequiredSavingInput } from '../../api/modules/calculations'
import type { FinancialGoal, GwGoal } from '../../api/modules/goals'
import { getFiTarget, projectFIDate, projectFIDateWithDrawdown } from './goalCalculations'
import { calcMonthlySaving, getFiBreakdown, getRetirementMonth, monthsBetween } from './goalMath'
import { buildProjectedLifecycle } from './lifecycleProjection'
import type { BalanceBreakdown } from './lifecycleProjection'

const REACHED_LABEL = '🎉 Goal reached!'

const latestMonthOf = (balances: readonly Balance[]): string =>
  balances.reduce((latest, b) => (b.month > latest ? b.month : latest), '')

const activeTotal = (
  accounts: readonly Account[],
  balances: readonly Balance[],
  month: string,
  goalType: 'fi' | 'gw',
): number => {
  const byAccount = new Map<number, number>()
  for (const b of balances) if (b.month === month) byAccount.set(b.accountId, b.balance)
  return accounts
    .filter(a => a.goalType === goalType && a.status === 'active')
    .reduce((sum, a) => sum + (byAccount.get(a.id) ?? 0), 0)
}

const gwTargetFor = (goal: FinancialGoal, gwGoals: readonly GwGoal[], birthday: string, inflation: number): number => {
  const goalGws = gwGoals.filter(g => g.fiGoalId === goal.id)
  if (!goalGws.length || !birthday) return 0
  const [by, bm] = birthday.split('-').map(Number)
  const created = new Date(goal.goalCreatedIn)
  return goalGws.reduce((sum, gw) => {
    const disburseYear = by + gw.disburseAge
    const months = Math.max(0, (disburseYear - created.getUTCFullYear()) * 12 + (bm - (created.getUTCMonth() + 1)))
    const disbTarget = gw.disburseAmount * Math.pow(1 + inflation / 100 / 12, months)
    const mRetToDisb = Math.max(0, (gw.disburseAge - goal.retirementAge) * 12)
    const pv = mRetToDisb > 0 ? disbTarget / Math.pow(1 + gw.growthRate / 100 / 12, mRetToDisb) : disbTarget
    return sum + pv
  }, 0)
}

/** Display metrics of one goal: targets, progress, monthly saving needed and the projected FI date. */
export const goalMetrics = (goal: FinancialGoal, ctx: GoalContext): GoalMetrics => {
  const { accounts, balances, gwGoals, growth, now, profileBirthday, budget } = ctx
  const { preBoundaryGrowth, postBoundaryGrowth, ageBoundary, gwGrowth, inflation } = growth
  const latestMonth = latestMonthOf(balances)
  const fiTotal = latestMonth ? activeTotal(accounts, balances, latestMonth, 'fi') : 0
  const gwBal = latestMonth ? activeTotal(accounts, balances, latestMonth, 'gw') : 0
  const annualSavings = budget?.annualSavings ?? null

  const fiTarget = getFiTarget(
    goal,
    profileBirthday,
    preBoundaryGrowth,
    postBoundaryGrowth,
    ageBoundary,
    inflation,
    now,
  )
  const fiProgress = fiTarget > 0 ? Math.min(100, Math.max(0, (fiTotal / fiTarget) * 100)) : 0

  const [by, bm] = profileBirthday.split('-').map(Number)
  const retirementYear = by + goal.retirementAge
  const retMonth = getRetirementMonth(profileBirthday, goal.retirementAge)
  const n = latestMonth ? monthsBetween(latestMonth, retMonth) : 0

  const fiMonthly = fiTarget > 0 && n > 0 ? calcMonthlySaving(fiTotal, fiTarget, preBoundaryGrowth, n) : 0

  const gwTarget = gwTargetFor(goal, gwGoals, profileBirthday, inflation)
  const gwProgress = gwTarget > 0 ? Math.min(100, Math.max(0, (gwBal / gwTarget) * 100)) : 0
  const gwMonthly = gwTarget > 0 && n > 0 ? calcMonthlySaving(gwBal, gwTarget, gwGrowth, n) : 0

  let projectedFILabel: string | null = null
  let projectedFIDate: Date | null = null
  let projectedState: GoalMetrics['projectedState'] = 'no-goal'

  if (fiTarget > 0) {
    if (fiTotal >= fiTarget) {
      projectedState = 'reached'
      projectedFILabel = REACHED_LABEL
    } else if (annualSavings === null) {
      projectedState = 'no-budget'
      projectedFILabel = 'Add budget data →'
    } else if (goal.projectedFIDateISO) {
      projectedState = 'projected'
      const [yr, mo] = goal.projectedFIDateISO.split('-').map(Number)
      projectedFIDate = new Date(yr, mo - 1)
      projectedFILabel = projectedFIDate.toLocaleDateString('en-US', { month: 'short', year: 'numeric' })
    } else {
      // Fallback: calculate if detail page hasn't been visited yet
      const effectiveAnnualSavings =
        goal.annualSpending != null && budget?.totalIncome
          ? Math.max(0, budget.totalIncome - goal.annualSpending)
          : annualSavings
      const fiAnnualSavings = Math.max(0, effectiveAnnualSavings - gwMonthly * 12)
      const endOfLife = goal.goalEndYear ? new Date(goal.goalEndYear) : null
      let monthlyExpenseNow: number
      if (goal.monthlyExpenseRetirement && goal.monthlyExpenseRetirement > 0) {
        const yearsToRetirement = retirementYear - now.getFullYear()
        monthlyExpenseNow = goal.monthlyExpenseRetirement / Math.pow(1 + inflation / 100, yearsToRetirement)
      } else {
        monthlyExpenseNow = (goal.expenseValue || 0) / 12
      }
      const ageBoundaryDate = new Date(by + ageBoundary, bm - 1, 1)

      const result =
        endOfLife && monthlyExpenseNow > 0
          ? projectFIDateWithDrawdown(
              fiTotal,
              fiAnnualSavings,
              preBoundaryGrowth,
              postBoundaryGrowth,
              monthlyExpenseNow,
              inflation,
              endOfLife,
              ageBoundaryDate,
              now,
            )
          : projectFIDate(fiTotal, fiTarget, fiAnnualSavings, preBoundaryGrowth, now)

      if (result && result.months === 0) {
        projectedState = 'reached'
        projectedFILabel = REACHED_LABEL
      } else if (result) {
        projectedState = 'projected'
        projectedFIDate = result.date
        projectedFILabel = result.date.toLocaleDateString('en-US', { month: 'short', year: 'numeric' })
      } else {
        projectedState = 'not-reachable'
        projectedFILabel = 'Not reachable at current rate'
      }
    }
  }

  return {
    fiTarget,
    fiProgress,
    fiMonthly,
    gwTotal: gwTarget,
    gwProgress,
    gwMonthly,
    retirementYear,
    retirementMonth: bm,
    projectedFIDate,
    projectedFILabel,
    projectedState,
  }
}

/** Simple future-value saving that takes `fiTotal` to `fiGoal` by the retirement month. */
export const requiredMonthlySaving = (input: RequiredSavingInput): number | null => {
  const { fiTotal, fiGoal, preBoundaryGrowth, latestMonth, retirementAge, birthday } = input
  if (fiGoal <= 0 || !latestMonth) return null
  const n = monthsBetween(latestMonth, getRetirementMonth(birthday, retirementAge))
  return calcMonthlySaving(fiTotal, fiGoal, preBoundaryGrowth, n)
}

/**
 * The year-by-year projection for a goal from today's FI balances, with the budget's annual savings (less what
 * the GW goals take) as the monthly contribution. The partner's retirement-account access date uses the profile
 * birthday, since the context carries no partner birthday.
 */
export const goalLifecycle = (goal: FinancialGoal, ctx: GoalContext): Lifecycle => {
  const { accounts, balances, growth, now, profileBirthday, budget } = ctx
  const latestMonth = latestMonthOf(balances)
  const fiTotal = latestMonth ? activeTotal(accounts, balances, latestMonth, 'fi') : 0
  const gwMonthly = goalMetrics(goal, ctx).gwMonthly
  const monthlyContribution = Math.max(0, (budget?.annualSavings ?? 0) - gwMonthly * 12) / 12

  const birthday = profileBirthday || goal.birthday || ''
  let breakdown: BalanceBreakdown | undefined
  if (latestMonth && birthday) {
    const fi = getFiBreakdown(
      [...accounts],
      balances.map((b, id) => ({ ...b, id })),
      latestMonth,
    )
    const [by, bm] = birthday.split('-').map(Number)
    const accessDate = (age: number): Date => {
      const years = Math.floor(age)
      return new Date(by + years, bm - 1 + Math.round((age - years) * 12), 1)
    }
    breakdown = {
      retirementPrimary: fi.retirementPrimary,
      retirementPartner: fi.retirementPartner,
      nonRetirement: fi.nonRetirement,
      primaryAccessDate: accessDate(growth.primaryRetirementAccessAge),
      partnerAccessDate: accessDate(growth.partnerRetirementAccessAge),
    }
  }

  return buildProjectedLifecycle(
    goal,
    profileBirthday,
    fiTotal,
    monthlyContribution,
    growth.retirementCap,
    growth.nonRetirementBase,
    growth.preBoundaryGrowth,
    growth.postBoundaryGrowth,
    growth.ageBoundary,
    breakdown,
    growth.inflation,
    null,
    now,
  )
}
