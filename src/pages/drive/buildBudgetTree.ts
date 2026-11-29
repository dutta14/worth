import { loadBudgetStore } from '../budget/utils/budgetStorage'
import { formatMonthKey } from '../budget/utils/csvParser'
import { getEmptyYear, TAXES_DIR, taxYearPath } from '../taxes/types'
import type { TaxStore } from '../taxes/types'
import { buildTaxTree } from '../../app/driveTaxTree'
import type { FileStore } from '../../utils/fileStoreTypes'
import type { DriveFolder, DriveFile } from './types'
import type { Account } from '../data/types'

const YEAR_FILE = /^(\d{4})\.json$/

// TODO(M6): delete. The Drive tree still reads the tax years through the file store; it moves to api.taxes with the Drive.
async function loadTaxStore(fileStore: FileStore): Promise<TaxStore> {
  const store: TaxStore = { years: {} }
  for (const name of await fileStore.listFiles(TAXES_DIR)) {
    const year = YEAR_FILE.exec(name)?.[1]
    if (!year) continue
    const data = await fileStore.readJSON<{ items?: unknown } | null>(taxYearPath(year), null)
    store.years[Number(year)] =
      data && typeof data === 'object' && Array.isArray(data.items)
        ? (data as TaxStore['years'][number])
        : getEmptyYear()
  }
  return store
}

export async function buildDriveTree(
  fileStore: FileStore,
  accounts: Account[],
  profile: { name?: string; partner?: { name?: string } | null },
): Promise<DriveFolder> {
  const [store, taxStore] = await Promise.all([loadBudgetStore(fileStore), loadTaxStore(fileStore)])
  const byYear = new Map<number, DriveFile[]>()

  for (const [key, m] of Object.entries(store.csvs)) {
    const yr = parseInt(key.split('-')[0], 10)
    if (!byYear.has(yr)) byYear.set(yr, [])
    byYear.get(yr)!.push({
      name: formatMonthKey(key),
      slug: key,
      ext: 'csv',
      content: m.csv,
      uploadedAt: m.uploadedAt,
    })
  }

  const yearFolders: DriveFolder[] = []
  for (const [year, files] of byYear) {
    files.sort((a, b) => a.slug.localeCompare(b.slug))
    yearFolders.push({ name: String(year), slug: String(year), folders: [], files })
  }
  yearFolders.sort((a, b) => b.slug.localeCompare(a.slug))

  const topFolders: DriveFolder[] = []
  if (yearFolders.length > 0) {
    topFolders.push({
      name: 'Budget',
      slug: 'budget',
      folders: yearFolders,
      files: [],
    })
  }

  const taxFolder = buildTaxTree(taxStore, accounts, profile)
  if (taxFolder.folders.length > 0 || taxFolder.files.length > 0) {
    topFolders.push(taxFolder)
  }

  return {
    name: 'Drive',
    slug: '',
    folders: topFolders,
    files: [],
  }
}
