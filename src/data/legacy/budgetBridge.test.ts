import { describe, expect, it, vi } from 'vitest'
import { createLegacyBudgetBridge } from './budgetBridge'

const loadConfig = vi.fn(async () => ({
  version: 1,
  years: [2025],
  categoryGroups: [{ id: 'g', name: 'G', categories: ['x'] }],
}))
const loadSummary = vi.fn(async () => ({ annualSavings: 1200, saveRate: 20, monthsOfData: 6 }))

const loadStoreLegacy = vi.fn(async () => ({
  csvs: { '2025-01': { month: '2025-01', csv: 'a', uploadedAt: '' } },
  categoryGroups: [{ id: 'g', name: 'G', categories: ['x'] }],
  configs: {},
  years: [2025],
}))

const { budget, loadStore } = createLegacyBudgetBridge(loadConfig, loadSummary, loadStoreLegacy)

describe('legacy budget bridge', () => {
  it('answers the whole store from the old loader', async () => {
    const result = await loadStore()
    expect(result.ok && Object.keys(result.value.value.csvs)).toEqual(['2025-01'])
  })

  it('reports an unreadable whole store as Unavailable', async () => {
    const failing = createLegacyBudgetBridge(loadConfig, loadSummary, () => Promise.reject(new Error('gone')))
    const result = await failing.loadStore()
    expect(!result.ok && result.error.code).toBe('Unavailable')
  })

  it('answers the saved summary from the old reader', async () => {
    const result = await budget.loadSummary()
    expect(result.ok && result.value).toEqual({ annualSavings: 1200, saveRate: 20, monthsOfData: 6 })
  })

  it('reports an unreadable summary as Unavailable', async () => {
    const failing = createLegacyBudgetBridge(loadConfig, () => Promise.reject(new Error('gone')), loadStoreLegacy)
    const result = await failing.budget.loadSummary()
    expect(!result.ok && result.error.code).toBe('Unavailable')
  })

  it('answers the category config from the old loader', async () => {
    const result = await budget.loadConfig()
    expect(result.ok && result.value.value).toEqual({
      version: 1,
      years: [2025],
      categoryGroups: [{ id: 'g', name: 'G', categories: ['x'] }],
    })
  })

  it('reports an unreadable config as Unavailable', async () => {
    const failing = createLegacyBudgetBridge(() => Promise.reject(new Error('gone')), loadSummary, loadStoreLegacy)
    const result = await failing.budget.loadConfig()
    expect(!result.ok && result.error.code).toBe('Unavailable')
  })

  it.each([
    ['budget.saveConfig', () => budget.saveConfig({ version: 1, years: [], categoryGroups: [] })],
    ['budget.loadTargets', () => budget.loadTargets()],
  ])('%s is not migrated', async (_name, call) => {
    const result = await call()
    expect(!result.ok && result.error.code).toBe('Internal')
  })
})
