import { describe, expect, it } from 'vitest'
import type { CategoryGroup } from '../../api/modules/budget'
import { err, ok } from '../../api/result'
import type { BudgetStore } from '../ports/budgetStore'
import type { TransactionsStore } from '../ports/transactionsStore'
import { createBudgetCalculations } from './budgetCalculations'

const groups: CategoryGroup[] = [
  { id: 'income', name: 'Income', categories: ['Paycheck'], type: 'income' },
  { id: 'living', name: 'Living', categories: ['Rent', 'Groceries'], type: 'expense' },
  { id: 'removed', name: 'Removed', categories: ['Ignored'] },
]

// A row is "category,amount"; the parser keeps it as is.
const parse = (csv: string) =>
  csv
    .split('\n')
    .filter(Boolean)
    .map(line => {
      const [category, amount] = line.split(',')
      return { category, amount: Number(amount) }
    }) as never

const build = (csvs: Record<string, string>, opts: { configFails?: boolean } = {}) => {
  const budget = {
    loadConfig: () =>
      Promise.resolve(
        opts.configFails
          ? err('Unavailable', 'x')
          : ok({ value: { version: 1, years: [2025], categoryGroups: groups }, revision: 'r' }),
      ),
  } as unknown as BudgetStore
  const transactions = {
    loadAll: () =>
      Promise.resolve(
        ok({
          value: Object.fromEntries(Object.entries(csvs).map(([m, csv]) => [m, { month: m, csv, uploadedAt: '' }])),
          revision: 'r',
        }),
      ),
  } as unknown as TransactionsStore
  return createBudgetCalculations({ budget, transactions, parse })
}

describe('lastYearExpense', () => {
  it('nets each expense category over the year and ignores income and removed categories', async () => {
    const calc = build({
      '2025-01': 'Rent,-1000\nPaycheck,5000\nIgnored,-9',
      '2025-02': 'Rent,-1000\nGroceries,-200\nGroceries,50',
      '2024-12': 'Rent,-7',
    })
    expect(await calc.lastYearExpense(2025)).toEqual(ok(2150))
  })

  it('is 0 when the budget cannot be read', async () => {
    expect(await build({ '2025-01': 'Rent,-1' }, { configFails: true }).lastYearExpense(2025)).toEqual(ok(0))
  })

  it('is 0 for a year without transactions', async () => {
    expect(await build({ '2025-01': 'Rent,-1' }).lastYearExpense(2023)).toEqual(ok(0))
  })
})

describe('budgetYearTotals', () => {
  it('splits income from expense per year and skips removed categories', async () => {
    const calc = build({ '2025-01': 'Paycheck,5000\nRent,-1000\nIgnored,-5', '2024-03': 'Rent,-40' })
    const result = await calc.budgetYearTotals()
    expect(result.ok && [...result.value.entries()]).toEqual([
      [2025, { totalIncome: 5000, totalExpense: 1000 }],
      [2024, { totalIncome: 0, totalExpense: 40 }],
    ])
  })

  it('leaves out a year whose months have no rows', async () => {
    const result = await build({ '2025-01': '' }).budgetYearTotals()
    expect(result.ok && result.value.size).toBe(0)
  })

  it('is empty when the budget cannot be read', async () => {
    const result = await build({ '2025-01': 'Rent,-1' }, { configFails: true }).budgetYearTotals()
    expect(result.ok && result.value.size).toBe(0)
  })
})
