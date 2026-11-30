/*
 * Every path in the vault, in one place (design 10.1). Nothing reads these yet: until each module moves behind the
 * Domain API, its old code keeps its own literals, which src/enforcement/pathLiterals.test.ts counts down to zero.
 */
import type { ModuleName } from '../../api/types'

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

/** The module a vault file belongs to, and the narrower scope its repository announces changes under. */
export interface FileOwner {
  module: ModuleName
  scope?: string
}

const BUDGET_SCOPES: Readonly<Record<string, string>> = {
  [PATHS.budgetCategories]: 'categories',
  [PATHS.budgetTargets]: 'targets',
  [PATHS.budgetImportFormats]: 'formats',
  [PATHS.budgetCategoryRules]: 'rules',
}

const FILE_OWNERS: Readonly<Record<string, FileOwner>> = {
  [PATHS.profile]: { module: 'profile' },
  [PATHS.accounts]: { module: 'accounts' },
  [PATHS.goals]: { module: 'goals' },
  [PATHS.allocation]: { module: 'tools', scope: 'allocationRatios' },
  [PATHS.fiSimulations]: { module: 'tools', scope: 'fiSimulations' },
  [PATHS.savingsOverrides]: { module: 'tools', scope: 'savingsOverrides' },
  [PATHS.leverage]: { module: 'tools', scope: 'leverage' },
  [PATHS.paydownLoans]: { module: 'tools', scope: 'paydownLoans' },
  [PATHS.taxTemplates]: { module: 'taxes', scope: 'templates' },
}

/** Which module's data a file holds, or null for files no module owns (the manifest, backups, copies of corrupt files). */
export const fileOwner = (path: string): FileOwner | null => {
  const known = FILE_OWNERS[path]
  if (known) return known
  const [top, second] = path.split('/')
  if (top === PATHS.balancesDir && path.endsWith('.csv')) return { module: 'balances' }
  if (top === PATHS.transactionsDir && path.endsWith('.csv')) {
    const month = /(\d{4}-\d{2})\.csv$/.exec(path)?.[1]
    return { module: 'transactions', scope: month }
  }
  if (top === PATHS.budgetDir) {
    return path.endsWith('.json') ? { module: 'budget', scope: BUDGET_SCOPES[path] } : null
  }
  if (top === PATHS.taxesDir && second !== undefined) {
    return { module: 'taxes', scope: /^\d{4}/.exec(second)?.[0] }
  }
  return null
}
