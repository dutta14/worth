import { PATHS } from '../data/format/paths'
import { MemoryAdapter } from '../data/storage/adapters/memory'
import { parseCSV, serializeCSV } from '../utils/csvUtils'

/*
 * The vault the Playwright specs run against. VaultContext loads this module only when localStorage `_e2eMode` is
 * '1', so nothing here ships in a normal session's code path. It is the one place that keeps three test-only seams
 * the frozen e2e specs depend on:
 *
 *  - seeding: files arrive in `window.__e2eSeedData` (or the persisted snapshot) and the store is exposed as
 *    `window.__e2eFileStore`;
 *  - a read-only mirror of the vault into the old localStorage keys (and the tax-files IndexedDB), which several
 *    specs read to check what the app saved;
 *  - the window event 'budget-changed', which e2e/annual-review.spec.ts dispatches to announce a change it made
 *    behind the app's back. It is turned into an announcement of the budget config file, so it reaches the API's
 *    change feed like any external write.
 *
 * Specs may not change in this milestone; the mirror and the event listener go when they move to the Domain API.
 */

const E2E_SNAPSHOT_KEY = '__e2eSeedData'

type E2EWindow = Window &
  typeof globalThis & {
    __e2eSeedData?: Record<string, string>
    __e2eFileStore?: MemoryAdapter
  }

type E2ESnapshotEntry = {
  type: 'text' | 'binary'
  content: string
}

type Snapshot = Record<string, E2ESnapshotEntry>

const encodeBinary = (data: ArrayBuffer): string => {
  const bytes = new Uint8Array(data)
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary)
}

const decodeBinary = (content: string): ArrayBuffer => {
  const binary = atob(content)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return bytes.buffer
}

const loadSnapshot = (e2eWindow: E2EWindow): Snapshot => {
  try {
    const persisted = localStorage.getItem(E2E_SNAPSHOT_KEY)
    if (persisted) {
      const parsed = JSON.parse(persisted) as Snapshot
      if (parsed && typeof parsed === 'object') return parsed
    } else if (e2eWindow.__e2eSeedData) {
      const snapshot: Snapshot = Object.fromEntries(
        Object.entries(e2eWindow.__e2eSeedData).map(([path, content]) => [path, { type: 'text' as const, content }]),
      )
      localStorage.setItem(E2E_SNAPSHOT_KEY, JSON.stringify(snapshot))
      return snapshot
    }
  } catch (error) {
    console.error('Failed to load E2E seed snapshot:', error)
  }
  return {}
}

const syncTaxIndexedDB = (store: {
  years?: Record<string, { items?: Array<{ files?: Array<{ id?: string }> }> }>
}): void => {
  void (async () => {
    try {
      const desiredIds = new Set<string>()
      Object.values(store.years ?? {}).forEach(year => {
        year.items?.forEach(item => item.files?.forEach(file => file.id && desiredIds.add(file.id)))
      })

      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const req = indexedDB.open('finance-tracking-files', 1)
        req.onupgradeneeded = () => {
          const next = req.result
          if (!next.objectStoreNames.contains('tax-files')) next.createObjectStore('tax-files', { keyPath: 'id' })
        }
        req.onsuccess = () => resolve(req.result)
        req.onerror = () => reject(req.error)
      })

      const existingIds = await new Promise<string[]>((resolve, reject) => {
        const tx = db.transaction('tax-files', 'readonly')
        const req = tx.objectStore('tax-files').getAllKeys()
        req.onsuccess = () => resolve(req.result as string[])
        req.onerror = () => reject(req.error)
      })

      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction('tax-files', 'readwrite')
        const storeRef = tx.objectStore('tax-files')
        for (const id of existingIds) {
          if (!desiredIds.has(id)) storeRef.delete(id)
        }
        for (const id of desiredIds) {
          if (!existingIds.includes(id)) storeRef.put({ id, content: '' })
        }
        tx.oncomplete = () => resolve()
        tx.onerror = () => reject(tx.error)
      })

      db.close()
    } catch (error) {
      console.error('Failed to sync E2E tax IndexedDB mirror:', error)
    }
  })()
}

const syncLegacyStorage = (snapshot: Snapshot): void => {
  const readText = (path: string): string | null => {
    const entry = snapshot[path]
    return entry?.type === 'text' ? entry.content : null
  }

  const parseJSONText = <T>(path: string): T | null => {
    const raw = readText(path)
    if (!raw) return null
    try {
      return JSON.parse(raw) as T
    } catch {
      return null
    }
  }

  const writeLegacy = (key: string, value: unknown): void => {
    if (value === null || value === undefined) {
      localStorage.removeItem(key)
      return
    }
    localStorage.setItem(key, typeof value === 'string' ? value : JSON.stringify(value))
  }

  /** The text files of a vault folder whose path below it matches `below`, oldest name first. */
  const filesIn = (dir: string, below: RegExp): Array<[string, E2ESnapshotEntry]> =>
    Object.entries(snapshot)
      .filter(
        ([path, entry]) =>
          entry.type === 'text' && path.startsWith(`${dir}/`) && below.test(path.slice(dir.length + 1)),
      )
      .sort(([a], [b]) => a.localeCompare(b))

  writeLegacy('data-accounts', parseJSONText(PATHS.accounts))
  writeLegacy('user-profile', parseJSONText(PATHS.profile))

  const goals = parseJSONText<{ financialGoals?: unknown[]; gwGoals?: unknown[] }>(PATHS.goals)
  writeLegacy('financialGoals', goals ? (goals.financialGoals ?? []) : null)
  writeLegacy('gw-goals', goals ? (goals.gwGoals ?? []) : null)

  const balanceFiles = filesIn(PATHS.balancesDir, /^\d{4}\.csv$/)
  if (balanceFiles.length > 0) {
    const balances: Array<{ id: number; accountId: number; month: string; balance: number }> = []
    let nextId = 1
    for (const [, entry] of balanceFiles) {
      for (const row of parseCSV(entry.content)) {
        if (row.length < 3 || row[0] === 'month') continue
        const accountId = Number(row[1])
        const balance = Number(row[2])
        if (!Number.isFinite(accountId) || !Number.isFinite(balance)) continue
        balances.push({ id: nextId++, accountId, month: row[0], balance })
      }
    }
    writeLegacy('data-balances', balances)
  } else {
    writeLegacy('data-balances', null)
  }

  const budgetConfig = parseJSONText<{ version?: number; years?: number[]; categoryGroups?: unknown[] }>(
    PATHS.budgetCategories,
  )
  const transactionFiles = filesIn(PATHS.transactionsDir, /^\d{4}\/\d{4}-\d{2}\.csv$/)
  if (transactionFiles.length > 0 || budgetConfig) {
    const csvs: Record<string, { month: string; csv: string; uploadedAt: string }> = {}
    const years = new Set<number>(budgetConfig?.years ?? [])
    for (const [txPath, entry] of transactionFiles) {
      const monthKey = txPath.split('/').pop()!.replace('.csv', '')
      csvs[monthKey] = { month: monthKey, csv: entry.content, uploadedAt: '' }
      years.add(Number(monthKey.slice(0, 4)))
    }
    const orderedYears = [...years].filter(Number.isFinite).sort((a, b) => a - b)
    writeLegacy('budget-store', {
      csvs,
      configs: {},
      years: orderedYears,
      categoryGroups: budgetConfig?.categoryGroups ?? [],
    })
    writeLegacy(
      'budget-config',
      budgetConfig
        ? {
            version: budgetConfig.version ?? 1,
            years: orderedYears,
            categoryGroups: budgetConfig.categoryGroups ?? [],
          }
        : null,
    )
  } else {
    writeLegacy('budget-store', null)
    writeLegacy('budget-config', null)
  }
  writeLegacy('budget-summary', parseJSONText(PATHS.budgetSummaryCache))

  const taxYearFiles = filesIn(PATHS.taxesDir, /^\d{4}\.json$/)
  if (taxYearFiles.length > 0) {
    const years: Record<string, unknown> = {}
    for (const [taxPath] of taxYearFiles) {
      const year = taxPath.match(/\d{4}/)?.[0]
      const data = parseJSONText(taxPath)
      if (year && data) years[year] = data
    }
    const taxStore = { years }
    writeLegacy('tax-store', taxStore)
    syncTaxIndexedDB(taxStore as { years?: Record<string, { items?: Array<{ files?: Array<{ id?: string }> }> }> })
  } else {
    writeLegacy('tax-store', null)
    syncTaxIndexedDB({ years: {} })
  }
  writeLegacy('tax-templates', parseJSONText(PATHS.taxTemplates))
  writeLegacy('allocation-custom-ratios', parseJSONText(PATHS.allocation))
  writeLegacy('fi-simulations', parseJSONText(PATHS.fiSimulations))
  writeLegacy('sgt-overrides', parseJSONText(PATHS.savingsOverrides))
  writeLegacy('leverage', parseJSONText(PATHS.leverage))
}

let stopBridge: (() => void) | null = null

/** Re-announces the budget config file, which the API reports as an external change of the budget and transactions. */
const bridgeBudgetChanged = (memory: MemoryAdapter): void => {
  stopBridge?.()
  const onChanged = (): void => memory.announce(PATHS.budgetCategories)
  window.addEventListener('budget-changed', onChanged)
  stopBridge = () => window.removeEventListener('budget-changed', onChanged)
}

/** A memory store seeded from the e2e snapshot, mirrored into the legacy keys, and exposed as `window.__e2eFileStore`. */
export const openE2eVault = async (): Promise<MemoryAdapter> => {
  const memory = new MemoryAdapter()
  const e2eWindow = window as E2EWindow
  const snapshot = loadSnapshot(e2eWindow)

  for (const [path, entry] of Object.entries(snapshot)) {
    try {
      if (entry.type === 'binary') {
        await memory.writeBinary(path, decodeBinary(entry.content))
      } else if (path.endsWith('.csv')) {
        await memory.writeCSV(path, parseCSV(entry.content))
      } else {
        await memory.writeJSON(path, JSON.parse(entry.content))
      }
    } catch (error) {
      console.error(`Failed to seed E2E file ${path}:`, error)
    }
  }

  const persistSnapshot = (): void => {
    try {
      localStorage.setItem(E2E_SNAPSHOT_KEY, JSON.stringify(snapshot))
    } catch {
      /* ignore */
    }
  }

  syncLegacyStorage(snapshot)

  const writeJSON = memory.writeJSON.bind(memory)
  memory.writeJSON = async (path, data) => {
    await writeJSON(path, data)
    const serialized = JSON.stringify(data, null, 2)
    if (serialized === undefined) return
    snapshot[path] = { type: 'text', content: serialized }
    persistSnapshot()
    syncLegacyStorage(snapshot)
  }

  const writeCSV = memory.writeCSV.bind(memory)
  memory.writeCSV = async (path, rows) => {
    await writeCSV(path, rows)
    snapshot[path] = { type: 'text', content: serializeCSV(rows) }
    persistSnapshot()
    syncLegacyStorage(snapshot)
  }

  const writeBinary = memory.writeBinary.bind(memory)
  memory.writeBinary = async (path, data) => {
    await writeBinary(path, data)
    snapshot[path] = { type: 'binary', content: encodeBinary(data) }
    persistSnapshot()
    syncLegacyStorage(snapshot)
  }

  const remove = memory.delete.bind(memory)
  memory.delete = async path => {
    await remove(path)
    delete snapshot[path]
    persistSnapshot()
    syncLegacyStorage(snapshot)
  }

  e2eWindow.__e2eFileStore = memory
  bridgeBudgetChanged(memory)
  return memory
}
