import type { DriveApi, DriveFile, DriveFolder } from '../../../api/modules/drive'
import { err, ok } from '../../../api/result'
import type { TaxYear } from '../../../api/modules/taxes'
import type { AccountsStore } from '../../ports/accountsStore'
import type { ProfileStore } from '../../ports/profileStore'
import type { TaxStore } from '../../ports/taxStore'
import type { TransactionsStore } from '../../ports/transactionsStore'
import { buildTaxTree } from './taxTree'

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** "2025-05" as "May 2025". */
const monthName = (month: string): string => {
  const [year, m] = month.split('-')
  return `${MONTH_NAMES[parseInt(m, 10) - 1]} ${year}`
}

/** The Budget folder: one folder per year, newest first, each holding its months oldest first. */
export const buildBudgetFolder = (
  months: Readonly<Record<string, { csv: string; uploadedAt: string }>>,
): DriveFolder | null => {
  const byYear = new Map<number, DriveFile[]>()
  for (const [key, month] of Object.entries(months)) {
    const year = parseInt(key.split('-')[0], 10)
    const files = byYear.get(year) ?? []
    files.push({ name: monthName(key), slug: key, ext: 'csv', content: month.csv, uploadedAt: month.uploadedAt })
    byYear.set(year, files)
  }

  const years: DriveFolder[] = []
  for (const [year, files] of byYear) {
    files.sort((a, b) => a.slug.localeCompare(b.slug))
    years.push({ name: String(year), slug: String(year), folders: [], files })
  }
  if (years.length === 0) return null
  years.sort((a, b) => b.slug.localeCompare(a.slug))
  return { name: 'Budget', slug: 'budget', folders: years, files: [] }
}

/**
 * Reads only the budget and tax data (the contract says so, and the Drive page lists nothing else).
 * A budget that cannot be read leaves out the Budget folder, as the old loader's empty fallback did; a year of taxes
 * that cannot be read is skipped; taxes that cannot be listed fail the whole tree.
 */
export const createDriveApi = (deps: {
  transactions: TransactionsStore
  taxes: TaxStore
  accounts: AccountsStore
  profile: ProfileStore
}): DriveApi => ({
  tree: async () => {
    const [budget, years, accounts, profile] = await Promise.all([
      deps.transactions.loadAll(),
      deps.taxes.listYears(),
      deps.accounts.load(),
      deps.profile.load(),
    ])
    if (!years.ok) return err(years.error.code, 'Could not list the tax years', 'taxes')

    const loaded = await Promise.all(years.value.map(async year => [year, await deps.taxes.loadYear(year)] as const))
    const taxYears: Record<number, TaxYear> = {}
    for (const [year, result] of loaded) if (result.ok) taxYears[year] = result.value.value

    const folders: DriveFolder[] = []
    const budgetFolder = budget.ok ? buildBudgetFolder(budget.value.value) : null
    if (budgetFolder) folders.push(budgetFolder)
    const taxFolder = buildTaxTree(
      { years: taxYears },
      accounts.ok ? [...accounts.value.value] : [],
      profile.ok ? profile.value.value : {},
    )
    if (taxFolder.folders.length > 0 || taxFolder.files.length > 0) folders.push(taxFolder)
    return ok({ name: 'Drive', slug: '', folders, files: [] })
  },
})
