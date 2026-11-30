import type { FileStore } from '../../data/storage/fileStore'

/*
 * A frozen stand-in for the loaders of the app before M7 (the last commit without worth.json is ed774d0).
 *
 * The real pre-M7 loaders no longer exist: every module now loads through the Domain API, and the API reads the
 * manifest. What an older app does with a folder is simple enough to state in a few lines, and these are those lines:
 * it reads each data file by its name through readJSON/readCSV with its own fallback, it lists the year files it
 * knows, and it has never heard of worth.json, so it never opens it. This file must not learn about the manifest
 * or about unknown fields; if it did, the interop test would stop saying anything about an older app.
 */

const JSON_FILES = [
  'accounts.json',
  'profile.json',
  'goals.json',
  'allocation.json',
  'fi-simulations.json',
  'savings-tracker-overrides.json',
  'paydown-loans.json',
  'leverage.json',
  'budget/categories.json',
  'budget/targets.json',
  'budget/import-formats.json',
  'budget/category-rules.json',
]

const YEARS = Array.from({ length: 21 }, (_, i) => 2015 + i)
const MONTHS = Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, '0'))

/** Everything an older app would show from a folder, keyed by file path; a file it cannot find is left out. */
export async function readLikePreM7(store: FileStore): Promise<Record<string, unknown>> {
  const seen: Record<string, unknown> = {}

  for (const path of JSON_FILES) {
    const data = await store.readJSON<unknown>(path, null)
    if (data !== null) seen[path] = data
  }

  for (const name of (await store.listFiles('balances')).filter(n => /^\d{4}\.csv$/.test(n))) {
    const rows = (await store.readCSV(`balances/${name}`)).filter(row => row.length >= 3 && row[0] !== 'month')
    seen[`balances/${name}`] = rows
      .map(([month, accountId, balance]) => ({ month, accountId: Number(accountId), balance: Number(balance) }))
      .filter(b => Number.isFinite(b.accountId) && Number.isFinite(b.balance))
  }

  for (const name of (await store.listFiles('taxes')).filter(n => /^\d{4}\.json$/.test(n))) {
    seen[`taxes/${name}`] = await store.readJSON<unknown>(`taxes/${name}`, null)
  }
  const templates = await store.readJSON<unknown>('taxes/templates.json', null)
  if (templates !== null) seen['taxes/templates.json'] = templates

  for (const year of YEARS) {
    for (const month of MONTHS) {
      const path = `transactions/${year}/${year}-${month}.csv`
      if (await store.exists(path)) seen[path] = await store.readCSV(path)
    }
  }

  return seen
}
