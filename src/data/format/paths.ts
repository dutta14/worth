/*
 * Every path in the vault, in one place (design 10.1). Nothing reads these yet: until each module moves behind the
 * Domain API, its old code keeps its own literals, which src/enforcement/pathLiterals.test.ts counts down to zero.
 */

export const PATHS = {
  manifest: 'worth.json',
  profile: 'profile.json',
  accounts: 'accounts.json',
  goals: 'goals.json',
  allocation: 'allocation.json',
  fiSimulations: 'fi-simulations.json',
  savingsOverrides: 'savings-tracker-overrides.json',
  leverage: 'leverage.json',
  paydownLoans: 'paydown-loans.json',
  balancesDir: 'balances',
  transactionsDir: 'transactions',
  budgetDir: 'budget',
  budgetCategories: 'budget/categories.json',
  budgetTargets: 'budget/targets.json',
  budgetImportFormats: 'budget/import-formats.json',
  budgetCategoryRules: 'budget/category-rules.json',
  budgetSummaryCache: 'budget/summary-cache.json',
  taxesDir: 'taxes',
  taxTemplates: 'taxes/templates.json',
  backupsDir: '_backups',
} as const

export const balancesFile = (year: number | string): string => `balances/${year}.csv`

/** `month` is 'YYYY-MM'. */
export const transactionsMonthFile = (month: string): string =>
  `transactions/${parseInt(month.split('-')[0], 10)}/${month}.csv`

export const taxYearFile = (year: number | string): string => `taxes/${year}.json`

export const taxFilesDir = (year: number | string): string => `taxes/${year}/files`

export const taxDocumentFile = (year: number | string, storedName: string): string =>
  `${taxFilesDir(year)}/${storedName}`

export const corruptCopyPath = (path: string, stamp: string): string => `${path}.corrupt-${stamp}`
