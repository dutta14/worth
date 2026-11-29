import type { BudgetYearTotals, CalculationsApi } from '../../api/modules/calculations'
import type { CategoryGroup } from '../../api/modules/budget'
import type { MonthCsv } from '../../api/modules/transactions'
import { ok } from '../../api/result'
import type { Result } from '../../api/result'
import type { BudgetStore } from '../ports/budgetStore'
import type { ParseTransactions } from '../ports/transactionParser'
import type { TransactionsStore } from '../ports/transactionsStore'

const REMOVED_GROUP_ID = 'removed'
const INCOME_FALLBACK_GROUP_ID = 'income-others'

interface Deps {
  budget: BudgetStore
  transactions: TransactionsStore
  parse: ParseTransactions
}

type Sums = { removed: Set<string>; income: Set<string> }

/** Income membership comes from the groups, as on the Budget page; the removed group is excluded from both sides. */
const classify = (groups: readonly CategoryGroup[]): Sums => {
  const removed = new Set(groups.find(g => g.id === REMOVED_GROUP_ID)?.categories ?? [])
  const income = new Set(
    groups
      .filter(g => g.type === 'income' || g.id === INCOME_FALLBACK_GROUP_ID)
      .flatMap(g => (g.id !== REMOVED_GROUP_ID ? g.categories : [])),
  )
  return { removed, income }
}

const monthKey = (year: number, month: number): string => `${year}-${String(month).padStart(2, '0')}`

/** Reads every month CSV and the category groups; a month whose CSV cannot be parsed is skipped. */
export const createBudgetCalculations = ({
  budget,
  transactions,
  parse,
}: Deps): Pick<CalculationsApi, 'lastYearExpense' | 'budgetYearTotals'> => {
  const load = async (): Promise<{ sums: Sums; csvs: Record<string, MonthCsv> } | null> => {
    const [config, all] = await Promise.all([budget.loadConfig(), transactions.loadAll()])
    if (!config.ok || !all.ok) return null
    return { sums: classify(config.value.value.categoryGroups), csvs: all.value.value }
  }

  const parsed = (csvs: Record<string, MonthCsv>, key: string) => {
    const csv = csvs[key]
    if (!csv) return null
    try {
      return parse(csv.csv)
    } catch {
      return null
    }
  }

  return {
    // The net of all expense categories for the year, as a positive number; 0 when nothing can be read.
    lastYearExpense: async (year): Promise<Result<number>> => {
      const data = await load()
      if (!data) return ok(0)
      const categorySums: Record<string, number> = {}
      for (let m = 1; m <= 12; m++) {
        for (const t of parsed(data.csvs, monthKey(year, m)) ?? []) {
          if (data.sums.removed.has(t.category) || data.sums.income.has(t.category)) continue
          categorySums[t.category] = (categorySums[t.category] || 0) + t.amount
        }
      }
      return ok(Math.abs(Object.values(categorySums).reduce((s, v) => s + v, 0)))
    },

    budgetYearTotals: async (): Promise<Result<ReadonlyMap<number, BudgetYearTotals>>> => {
      const result = new Map<number, BudgetYearTotals>()
      const data = await load()
      if (!data) return ok(result)
      const years = new Set(Object.keys(data.csvs).map(key => parseInt(key.split('-')[0], 10)))
      for (const year of years) {
        let any = false
        // Per category and month first, then across months, so the sums match the Budget page's rounding.
        const sums: Record<string, Record<string, number>> = {}
        for (let m = 1; m <= 12; m++) {
          const key = monthKey(year, m)
          const rows = parsed(data.csvs, key)
          if (!rows) continue
          for (const t of rows) {
            any = true
            if (data.sums.removed.has(t.category)) continue
            const byMonth = (sums[t.category] ??= {})
            byMonth[key] = (byMonth[key] || 0) + t.amount
          }
        }
        if (!any) continue
        let totalIncome = 0
        let totalExpense = 0
        for (const [category, months] of Object.entries(sums)) {
          const sum = Object.values(months).reduce((s, v) => s + v, 0)
          if (data.sums.income.has(category)) totalIncome += sum
          else totalExpense += Math.abs(sum)
        }
        result.set(year, { totalIncome, totalExpense })
      }
      return ok(result)
    },
  }
}
