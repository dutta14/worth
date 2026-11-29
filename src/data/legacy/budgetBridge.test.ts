import { describe, expect, it, vi } from 'vitest'
import { createLegacyBudgetBridge } from './budgetBridge'

const loadLegacy = vi.fn(async () => ({
  csvs: { '2025-01': { month: '2025-01', csv: 'a', uploadedAt: '' } },
  categoryGroups: [{ id: 'g', name: 'G', categories: ['x'] }],
  configs: {},
  years: [2025],
}))
const loadSummary = vi.fn(async () => ({ annualSavings: 1200, saveRate: 20, monthsOfData: 6 }))

const { budget, transactions, loadStore } = createLegacyBudgetBridge(loadLegacy, loadSummary)

describe('legacy budget bridge', () => {
  it('answers the saved summary from the old reader', async () => {
    const result = await budget.loadSummary()
    expect(result.ok && result.value).toEqual({ annualSavings: 1200, saveRate: 20, monthsOfData: 6 })
  })

  it('reports an unreadable summary as Unavailable', async () => {
    const failing = createLegacyBudgetBridge(loadLegacy, () => Promise.reject(new Error('gone')))
    const result = await failing.budget.loadSummary()
    expect(!result.ok && result.error.code).toBe('Unavailable')
  })

  it('answers the whole store from the old loader', async () => {
    const result = await loadStore()
    expect(result.ok && Object.keys(result.value.value.csvs)).toEqual(['2025-01'])
  })

  it('answers the category config from the old loader', async () => {
    const result = await budget.loadConfig()
    expect(result.ok && result.value.value).toEqual({
      version: 1,
      years: [2025],
      categoryGroups: [{ id: 'g', name: 'G', categories: ['x'] }],
    })
  })

  it('answers every month CSV from the old loader', async () => {
    const result = await transactions.loadAll()
    expect(result.ok && Object.keys(result.value.value)).toEqual(['2025-01'])
  })

  it('shares one old load between calls made together', async () => {
    loadLegacy.mockClear()
    await Promise.all([budget.loadConfig(), transactions.loadAll()])
    expect(loadLegacy).toHaveBeenCalledTimes(1)
  })

  it.each([
    ['budget.saveConfig', () => budget.saveConfig({ version: 1, years: [], categoryGroups: [] })],
    ['budget.loadTargets', () => budget.loadTargets()],
    ['transactions.listMonths', () => transactions.listMonths()],
    ['transactions.deleteMonth', () => transactions.deleteMonth('2025-01')],
  ])('%s is not migrated', async (_name, call) => {
    const result = await call()
    expect(!result.ok && result.error.code).toBe('Internal')
  })
})
