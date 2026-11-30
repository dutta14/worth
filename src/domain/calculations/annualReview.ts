import type { AccountsApi } from '../../api/modules/accounts'
import type { BalancesApi } from '../../api/modules/balances'
import type { BudgetApi } from '../../api/modules/budget'
import type { AnnualReview, CalculationsApi } from '../../api/modules/calculations'
import type { GoalsApi } from '../../api/modules/goals'
import type { ProfileApi } from '../../api/modules/profile'
import type { ToolsApi } from '../../api/modules/tools'
import { ok } from '../../api/result'
import type { Result } from '../../api/result'
import type { Clock } from '../ports/clock'
import type { ParseTransactions } from '../ports/transactionParser'
import { getAvailableYears } from './review/availableYears'
import { monthKeysOnly, parseReviewMonths } from './review/reviewSource'
import { selectAnnualReview } from './review/selectAnnualReview'

export interface AnnualReviewDeps {
  accounts: Pick<AccountsApi, 'list'>
  balances: Pick<BalancesApi, 'list'>
  goals: Pick<GoalsApi, 'get'>
  profile: Pick<ProfileApi, 'get'>
  budget: Pick<BudgetApi, 'getStore'>
  tools: {
    savingsOverrides: Pick<ToolsApi['savingsOverrides'], 'get'>
    growthSettings: Pick<ToolsApi['growthSettings'], 'get'>
  }
  clock: Clock
  parse: ParseTransactions
}

/** Used when the profile has no birthday, as the page always did. */
const FALLBACK_BIRTHDAY = '1990-01'

/**
 * The review's reads. Accounts, balances, the budget and the manual log are strict: a folder that cannot be read
 * fails the review instead of passing for an empty one. Goals and the profile are lenient, as their screens are.
 */
export const createAnnualReview = (
  deps: AnnualReviewDeps,
): Pick<CalculationsApi, 'annualReview' | 'annualReviewYears'> => {
  const { accounts, balances, goals, profile, budget, tools, clock, parse } = deps

  const loadStrict = async (opts: { manualMustRead: boolean }) => {
    const [accountsResult, balancesResult, storeResult, manualResult] = await Promise.all([
      accounts.list(),
      balances.list(),
      budget.getStore(),
      tools.savingsOverrides.get(),
    ])
    if (!accountsResult.ok) return accountsResult
    if (!balancesResult.ok) return balancesResult
    if (!storeResult.ok) return storeResult
    if (!manualResult.ok && opts.manualMustRead) return manualResult
    return ok({
      accounts: [...accountsResult.value.value],
      balances: [...balancesResult.value.value],
      store: storeResult.value.value,
      manual: manualResult.ok ? manualResult.value.value : {},
    })
  }

  return {
    annualReview: async (year): Promise<Result<AnnualReview>> => {
      const [strict, goalsResult, profileResult] = await Promise.all([
        loadStrict({ manualMustRead: true }),
        goals.get(),
        profile.get(),
      ])
      if (!strict.ok) return strict
      const { accounts: accountList, balances: balanceList, store, manual } = strict.value
      const { transactionsByMonth, unreadableMonths } = parseReviewMonths(store.csvs, [year - 1, year], parse)
      return ok(
        selectAnnualReview({
          year,
          today: clock.now(),
          accounts: accountList,
          balances: balanceList,
          transactionsByMonth,
          unreadableMonths,
          categoryGroups: store.categoryGroups ?? [],
          manual,
          goals: goalsResult.ok ? [...goalsResult.value.value.financialGoals] : [],
          gwGoals: goalsResult.ok ? [...goalsResult.value.value.gwGoals] : [],
          profileBirthday: (profileResult.ok && profileResult.value.value.birthday) || FALLBACK_BIRTHDAY,
          growth: tools.growthSettings.get(),
        }),
      )
    },

    // The year list needs the manual log only for years that exist solely there, so an unreadable log must not hide navigation.
    annualReviewYears: async () => {
      const strict = await loadStrict({ manualMustRead: false })
      if (!strict.ok) return strict
      return ok(
        getAvailableYears({
          balances: strict.value.balances,
          transactionsByMonth: monthKeysOnly(strict.value.store.csvs),
          manual: strict.value.manual,
          today: clock.now(),
        }),
      )
    },
  }
}
