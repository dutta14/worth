/**
 * Generates the golden vault fixtures under `fixtures/vaults/`.
 *
 * Run once with `npm run golden:generate` and commit the output. Do not run it in CI: the fixtures are the
 * reference for "files written by the app do not change", so regenerating them silently would defeat the test.
 *
 * `legacy-v0` is what the current app writes for the demo dataset (Math.random and Date are pinned), plus the
 * file kinds the demo does not create (documents, backups, a user's own file). The other vaults are derived
 * from it with small, explicit edits.
 */
import fs from 'node:fs'
import path from 'node:path'
import { MemoryFileStore } from '../src/utils/memoryFileStore'
import { seedDemoData } from '../src/pages/settings/demoMode'
import { emptyFormatsFile } from '../src/pages/budget/import/savedFormats'
import { RULES_SCHEMA_VERSION } from '../src/pages/budget/import/rules'
import { loadBudgetStoreStrict, saveBudgetStore } from '../src/pages/budget/utils/budgetStorage'

const OUT = path.resolve(import.meta.dirname, '../fixtures/vaults')
const FROZEN_NOW = '2026-01-15T12:00:00Z'

type Entry = string | ArrayBuffer

const mulberry32 = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}

const bytes = (text: string): ArrayBuffer => new TextEncoder().encode(text).buffer as ArrayBuffer

async function seedLegacyV0(): Promise<Map<string, Entry>> {
  const RealDate = Date
  const realRandom = Math.random
  const frozen = new RealDate(FROZEN_NOW).getTime()
  class FrozenDate extends RealDate {
    constructor(...args: ConstructorParameters<typeof Date>) {
      if (args.length === 0) super(frozen)
      else super(...args)
    }
    static now() {
      return frozen
    }
  }
  globalThis.Date = FrozenDate as DateConstructor
  Math.random = mulberry32(20260115)
  const store = new MemoryFileStore()
  try {
    await seedDemoData(store)
  } finally {
    globalThis.Date = RealDate
    Math.random = realRandom
  }

  // The demo seed writes categories.json un-normalized; the app rewrites it normalized on its first budget save
  // (group order, "Others" groups). A golden vault is one the app has already saved, so apply that step here.
  ;(globalThis as { window?: unknown }).window = { dispatchEvent: () => true }
  await saveBudgetStore(store, await loadBudgetStoreStrict(store))

  // File kinds the demo seed does not create.
  await store.writeJSON('paydown-loans.json', [
    {
      id: 1,
      type: 'loan',
      name: 'Car loan',
      principal: 18000,
      annualRate: 5.9,
      termMonths: 60,
      startDate: '2024-03-01',
      linkedAccountId: 1,
      monthlyPayment: 347,
    },
  ])
  await store.writeJSON('leverage.json', {
    target: '300000',
    scenarios: [],
    mainAllocations: [],
    currentScenarioName: 'Current plan',
    chartStart: '2025-01',
  })
  await store.writeJSON('budget/import-formats.json', emptyFormatsFile())
  await store.writeJSON('budget/category-rules.json', {
    schemaVersion: RULES_SCHEMA_VERSION,
    rules: [],
  })
  await store.writeJSON('budget/summary-cache.json', {
    annualSavings: 52000,
    saveRate: 31.5,
    monthsOfData: 13,
    totalIncome: 165000,
    totalExpense: 113000,
  })
  // A tiny stand-in for an uploaded tax document, and the user's own files the app must never touch.
  await store.writeBinary('taxes/2024/files/w2-primary.pdf', bytes('%PDF-1.4 golden vault stand-in\n%%EOF\n'))
  await store.writeBinary('notes-from-me.txt', bytes('Not an app file. The app must leave this alone.\n'))
  await store.writeBinary('_backups/accounts/20260114T090000000Z.json', bytes('[]\n'))

  const files = (store as unknown as { files: Map<string, Entry> }).files
  return new Map(files)
}

const write = (vault: string, files: Map<string, Entry>) => {
  const root = path.join(OUT, vault)
  fs.rmSync(root, { recursive: true, force: true })
  for (const [rel, entry] of files) {
    const target = path.join(root, rel)
    fs.mkdirSync(path.dirname(target), { recursive: true })
    fs.writeFileSync(target, typeof entry === 'string' ? entry : Buffer.from(entry))
  }
  console.log(`${vault}: ${files.size} files`)
}

const text = (files: Map<string, Entry>, rel: string): string => {
  const entry = files.get(rel)
  if (typeof entry !== 'string') throw new Error(`${rel} is not a text file in the vault`)
  return entry
}

const editJSON = (files: Map<string, Entry>, rel: string, edit: (data: any) => void) => {
  const data = JSON.parse(text(files, rel))
  edit(data)
  files.set(rel, JSON.stringify(data, null, 2))
}

const legacy = await seedLegacyV0()
write('legacy-v0', legacy)

// Unknown fields: one per record kind, plus an extra column in a transaction CSV.
const unknown = new Map(legacy)
editJSON(unknown, 'accounts.json', data => {
  data[0].futureField = 'x'
})
editJSON(unknown, 'goals.json', data => {
  data.financialGoals[0].futureField = 'x'
})
editJSON(unknown, 'paydown-loans.json', data => {
  data[0].futureField = 'x'
})
const taxYear = [...unknown.keys()].find(k => /^taxes\/\d{4}\.json$/.test(k))!
editJSON(unknown, taxYear, data => {
  data.items[0].futureField = 'x'
})
const txCsv = [...unknown.keys()].find(k => /^transactions\/\d{4}\/.*\.csv$/.test(k))!
unknown.set(
  txCsv,
  text(unknown, txCsv)
    .split('\n')
    .map((line, i) => (line === '' ? line : `${line},${i === 0 ? 'futureColumn' : 'x'}`))
    .join('\n'),
)
write('legacy-v0-unknown-fields', unknown)

const future = new Map(legacy)
future.set('worth.json', JSON.stringify({ formatVersion: { major: 99, minor: 0 } }, null, 2))
write('future-major', future)

const corruptAccounts = new Map(legacy)
corruptAccounts.set('accounts.json', text(legacy, 'accounts.json').slice(0, 40))
write('corrupt-accounts', corruptAccounts)

const corruptBudget = new Map(legacy)
corruptBudget.set('budget/categories.json', '{ "version": 1, "years": [2025, "categoryGroups": ')
write('corrupt-budget', corruptBudget)

const corruptCsv = new Map(legacy)
const balanceFile = [...corruptCsv.keys()].find(k => /^balances\/\d{4}\.csv$/.test(k))!
corruptCsv.set(
  balanceFile,
  text(legacy, balanceFile).replace(/\n?$/, '\n') + 'garbage-row-without-enough-columns\nnot-a-month,abc,def\n',
)
write('corrupt-csv', corruptCsv)
