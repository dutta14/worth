import { describe, expect, it } from 'vitest'
import type { FileStore } from '../../data/storage/fileStore'
import type { DomainApi } from '../../api'
import { loadFormats, saveFormatUpdates, loadRules, saveRules } from '../../pages/budget/import/importStorage'
import { compose } from '../../app/compose'
import { systemClock } from '../../platform/clock'
import { createIdGenerator } from '../../platform/idGenerator'
import { createPreferenceStore } from '../../platform/preferenceStore'
import { diffFiles, openVault, readVaultFiles, snapshotFiles } from './vault'

/** Files that are read and written whole, with no loader of their own beyond readJSON/writeJSON. */
const PLAIN_JSON = [
  'profile.json',
  'paydown-loans.json',
  'leverage.json',
  'fi-simulations.json',
  'savings-tracker-overrides.json',
]

const composeOver = (store: FileStore): DomainApi =>
  compose({
    fileStore: store,
    clock: systemClock,
    ids: createIdGenerator(systemClock),
    prefs: createPreferenceStore(),
    // The vaults here stand in for a real folder, so the first write creates worth.json as it does there.
    createManifest: true,
  })

/** Loads every module with today's loader and saves it back unedited. */
async function roundTrip(store: FileStore): Promise<void> {
  const api = composeOver(store)
  for (const file of PLAIN_JSON) {
    const data = await store.readJSON<unknown>(file, null)
    if (data !== null) await store.writeJSON(file, data)
  }

  // Accounts and balances go back through the Domain API, which is the path the app now writes them by.
  const accounts = await api.accounts.list()
  if (accounts.ok) expect((await api.accounts.replace(accounts.value.value)).ok).toBe(true)
  const balances = await api.balances.list()
  if (balances.ok) expect((await api.balances.replace(balances.value.value)).ok).toBe(true)

  // Goals go back through the Domain API, one part at a time, as the hooks write them.
  const goals = await api.goals.get()
  if (goals.ok) {
    expect((await api.goals.replacePart('financial', goals.value.value.financialGoals)).ok).toBe(true)
    expect((await api.goals.replacePart('gw', goals.value.value.gwGoals)).ok).toBe(true)
  }

  // The months, the category config, the targets and the summary cache go back through the Domain API, which is the
  // path the app now writes them by. The config is saved without months: it writes none of its own here.
  const months = await api.transactions.listMonths()
  for (const month of months.ok ? months.value : []) {
    const loaded = await api.transactions.getMonth(month)
    if (loaded.ok && loaded.value.value) {
      expect((await api.transactions.saveMonth(month, loaded.value.value.csv)).ok).toBe(true)
    }
  }
  const budget = await api.budget.getStore()
  if (budget.ok) expect((await api.budget.saveStore({ ...budget.value.value, csvs: {} })).ok).toBe(true)

  const targets = await api.budget.getTargets()
  if (targets.ok) expect((await api.budget.saveTargets(targets.value.value)).ok).toBe(true)

  const summary = await api.budget.getSummary()
  if (summary.ok && summary.value) expect((await api.budget.saveSummary(summary.value)).ok).toBe(true)

  const formats = await loadFormats(api.budget)
  if (formats.state === 'ready') expect(await saveFormatUpdates(api.budget, [])).toEqual({ ok: true })
  const rules = await loadRules(api.budget)
  if (rules.state === 'ready') expect(await saveRules(api.budget, rules.file.rules)).toEqual({ ok: true })

  // Taxes go back through the Domain API: every year, the templates, and the documents are left as they are.
  const taxYears = await api.taxes.listYears()
  for (const year of taxYears.ok ? taxYears.value : []) {
    const loaded = await api.taxes.getYear(year)
    if (loaded.ok) expect((await api.taxes.saveYear(year, loaded.value.value)).ok).toBe(true)
  }
  const templates = await api.taxes.getTemplates()
  if (templates.ok) expect((await api.taxes.saveTemplates(templates.value.value)).ok).toBe(true)

  // The tools files go back through the Domain API as well, which is the path the app now writes them by.
  const { tools } = api
  const resave = async <T>(api: {
    get(): Promise<{ ok: boolean; value?: { value: T } }>
    replace(value: T): Promise<{ ok: boolean }>
  }) => {
    const read = await api.get()
    if (read.ok && read.value) await api.replace(read.value.value)
  }
  await resave(tools.allocationRatios)
  await resave(tools.fiSimulations)
  await resave(tools.savingsOverrides)
  await resave(tools.leverage)
  await resave(tools.paydownLoans)
}

describe('golden vaults', () => {
  describe('legacy-v0', () => {
    it('contains every kind of file the app writes, plus files the app must not touch', () => {
      const files = [...readVaultFiles('legacy-v0').keys()]
      const expected = [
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
        'budget/summary-cache.json',
        'taxes/templates.json',
        'taxes/2024/files/w2-primary.pdf',
        'notes-from-me.txt',
      ]
      for (const file of expected) expect(files).toContain(file)
      expect(files.some(f => /^balances\/\d{4}\.csv$/.test(f))).toBe(true)
      expect(files.some(f => /^transactions\/\d{4}\/\d{4}-\d{2}\.csv$/.test(f))).toBe(true)
      expect(files.some(f => /^taxes\/\d{4}\.json$/.test(f))).toBe(true)
      expect(files.some(f => f.startsWith('_backups/'))).toBe(true)
    })

    // M7: the manifest is the only new file. Every data file stays byte for byte as it was.
    it('loads and saves every module without changing a byte of any file, and adds only worth.json', async () => {
      const store = openVault('legacy-v0')
      const before = snapshotFiles(store)
      expect(before.has('worth.json')).toBe(false)

      await roundTrip(store)

      expect(diffFiles(before, snapshotFiles(store))).toEqual(['worth.json'])
    })

    it('leaves the documents, backups and the user’s own files alone', async () => {
      const store = openVault('legacy-v0')
      await roundTrip(store)
      const after = snapshotFiles(store)
      for (const file of ['taxes/2024/files/w2-primary.pdf', 'notes-from-me.txt']) {
        expect(after.has(file)).toBe(true)
      }
      expect([...after.keys()].some(f => f.startsWith('_backups/'))).toBe(true)
    })
  })

  describe('legacy-v0-unknown-fields', () => {
    // Every codec keeps the fields it does not know (M7), so a save that edits nothing leaves every data file as it was.
    it('keeps fields and columns this version does not know about', async () => {
      const store = openVault('legacy-v0-unknown-fields')
      const before = snapshotFiles(store)

      await roundTrip(store)

      expect(diffFiles(before, snapshotFiles(store))).toEqual(['worth.json'])
    })
  })

  describe('future-major', () => {
    it('M7: refuse newer major: reads work, every write answers UnsupportedVersion, no file changes', async () => {
      const store = openVault('future-major')
      const before = snapshotFiles(store)
      const api = composeOver(store)

      const goals = await api.goals.get()
      expect(goals.ok).toBe(true)
      const months = await api.transactions.listMonths()
      expect(months.ok && months.value.length).toBeGreaterThan(0)
      const month = months.ok ? months.value[0] : ''
      const loaded = await api.transactions.getMonth(month)
      expect(loaded.ok && loaded.value.value).toBeTruthy()

      const writes = [
        api.goals.replacePart('financial', goals.ok ? goals.value.value.financialGoals : []),
        api.transactions.saveMonth(month, loaded.ok && loaded.value.value ? loaded.value.value.csv : ''),
        api.accounts.replace([]),
        api.profile.update({ name: 'x' }),
        api.tools.leverage.replace({
          target: '',
          scenarios: [],
          mainAllocations: [],
          currentScenarioName: '',
          chartStart: '',
        }),
      ]
      for (const result of await Promise.all(writes)) {
        expect(result.ok).toBe(false)
        if (!result.ok) expect(result.error.code).toBe('UnsupportedVersion')
      }

      expect(diffFiles(before, snapshotFiles(store))).toEqual([])
    })
  })

  describe('corrupt fixtures (today’s behavior)', () => {
    it('corrupt-accounts: readJSON hands back the fallback and does not throw', async () => {
      const store = openVault('corrupt-accounts')
      await expect(store.readJSON('accounts.json', [])).resolves.toEqual([])
    })

    it('corrupt-budget: the budget answers a Corrupt result instead of throwing on an unparseable categories.json', async () => {
      const store = openVault('corrupt-budget')
      const result = await composeOver(store).budget.getStore()
      expect(result.ok).toBe(false)
      if (!result.ok) expect(result.error.code).toBe('Corrupt')
    })

    it('corrupt-csv: garbage rows in a balances file are skipped, the good rows still load', async () => {
      const good = await composeOver(openVault('legacy-v0')).balances.list()
      const withGarbage = await composeOver(openVault('corrupt-csv')).balances.list()
      expect(good.ok && withGarbage.ok).toBe(true)
      if (good.ok && withGarbage.ok) expect(withGarbage.value.value).toEqual(good.value.value)
    })
  })
})
