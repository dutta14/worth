import { describe, expect, it } from 'vitest'
import type { GoalContext } from '../../api/modules/calculations'
import { makeAccount, makeBalanceEntry, makeGoal, makeGwGoal } from '../../test/factories'
import { GROWTH_DEFAULTS } from '../modules/tools/growthSettings'
import { goalLifecycle, goalMetrics, requiredMonthlySaving } from './goalMetrics'

const NOW = new Date('2026-01-15T00:00:00Z')
const BIRTHDAY = '1990-06-15'

const goal = (overrides = {}) =>
  makeGoal({
    id: 1,
    goalCreatedIn: '2024-01-01',
    goalEndYear: '2060-01-01',
    retirementAge: 45,
    expenseValue: 60000,
    monthlyExpenseRetirement: 10000,
    projectedFIDateISO: undefined,
    ...overrides,
  })

const context = (overrides: Partial<GoalContext> = {}): GoalContext => ({
  accounts: [
    makeAccount({ id: 1, goalType: 'fi', status: 'active', type: 'retirement', owner: 'primary' }),
    makeAccount({ id: 2, goalType: 'fi', status: 'inactive', type: 'retirement' }),
    makeAccount({ id: 3, goalType: 'gw', status: 'active', type: 'liquid' }),
  ],
  balances: [
    makeBalanceEntry({ id: 1, accountId: 1, month: '2025-12', balance: 1 }),
    makeBalanceEntry({ id: 2, accountId: 1, month: '2026-01', balance: 100000 }),
    makeBalanceEntry({ id: 3, accountId: 2, month: '2026-01', balance: 999999 }),
    makeBalanceEntry({ id: 4, accountId: 3, month: '2026-01', balance: 5000 }),
  ],
  gwGoals: [],
  growth: GROWTH_DEFAULTS,
  now: NOW,
  profileBirthday: BIRTHDAY,
  budget: { annualSavings: 60000, saveRate: 30, monthsOfData: 12, totalIncome: 200000 },
  ...overrides,
})

describe('goalMetrics', () => {
  it('has no goal state when the goal has no expense to fund', () => {
    const metrics = goalMetrics(goal({ expenseValue: 0, monthlyExpenseRetirement: 0 }), context())
    expect(metrics.projectedState).toBe('no-goal')
    expect(metrics.fiTarget).toBe(0)
  })

  it('counts only active FI accounts in the latest month toward progress', () => {
    const metrics = goalMetrics(goal(), context())
    expect(metrics.fiProgress).toBeCloseTo((100000 / metrics.fiTarget) * 100, 6)
  })

  it('reports the retirement year and birth month from the profile birthday', () => {
    const metrics = goalMetrics(goal(), context())
    expect(metrics.retirementYear).toBe(2035)
    expect(metrics.retirementMonth).toBe(6)
  })

  it('reports reached when the balance covers the target', () => {
    const rich = context({
      balances: [makeBalanceEntry({ id: 1, accountId: 1, month: '2026-01', balance: 1e12 })],
    })
    const metrics = goalMetrics(goal(), rich)
    expect(metrics.projectedState).toBe('reached')
    expect(metrics.fiProgress).toBe(100)
  })

  it('asks for budget data when there is no budget summary', () => {
    const metrics = goalMetrics(goal(), context({ budget: null }))
    expect(metrics.projectedState).toBe('no-budget')
    expect(metrics.projectedFILabel).toBe('Add budget data →')
  })

  it('uses the stored projected FI date when the detail page saved one', () => {
    const metrics = goalMetrics(goal({ projectedFIDateISO: '2031-03' }), context())
    expect(metrics.projectedState).toBe('projected')
    expect(metrics.projectedFIDate).toEqual(new Date(2031, 2))
  })

  it('projects from the budget when no date was stored, relative to the injected now', () => {
    const early = goalMetrics(goal(), context({ now: new Date('2026-01-15T00:00:00Z') }))
    const later = goalMetrics(goal(), context({ now: new Date('2030-01-15T00:00:00Z') }))
    expect(early.projectedState).toBe('projected')
    expect(later.projectedState).toBe('projected')
    expect(later.projectedFIDate!.getTime()).toBeGreaterThan(early.projectedFIDate!.getTime())
  })

  it('calls the goal not reachable when savings cannot close the gap', () => {
    const broke = context({
      budget: { annualSavings: 0, saveRate: 0, monthsOfData: 1 },
      balances: [makeBalanceEntry({ id: 1, accountId: 1, month: '2026-01', balance: 0 })],
      growth: GROWTH_DEFAULTS,
    })
    const metrics = goalMetrics(goal(), broke)
    expect(metrics.projectedState).toBe('not-reachable')
    expect(metrics.projectedFILabel).toBe('Not reachable at current rate')
  })

  it('adds GW goals of the goal to the GW target and progress', () => {
    const gw = makeGwGoal({ id: 7, fiGoalId: 1, disburseAge: 50, disburseAmount: 100000, growthRate: 5 })
    const withGw = goalMetrics(goal(), context({ gwGoals: [gw] }))
    const other = goalMetrics(goal(), context({ gwGoals: [{ ...gw, fiGoalId: 99 }] }))
    expect(withGw.gwTotal).toBeGreaterThan(0)
    expect(withGw.gwMonthly).toBeGreaterThan(0)
    expect(other.gwTotal).toBe(0)
  })

  it('has no GW target without a profile birthday', () => {
    const gw = makeGwGoal({ id: 7, fiGoalId: 1 })
    expect(goalMetrics(goal(), context({ gwGoals: [gw], profileBirthday: '' })).gwTotal).toBe(0)
  })

  it('treats a vault without balances as a zero balance', () => {
    const metrics = goalMetrics(goal(), context({ balances: [] }))
    expect(metrics.fiProgress).toBe(0)
    expect(metrics.fiMonthly).toBe(0)
  })
})

describe('requiredMonthlySaving', () => {
  const input = {
    fiTotal: 100000,
    fiGoal: 1000000,
    preBoundaryGrowth: 8,
    latestMonth: '2026-01',
    retirementAge: 45,
    birthday: BIRTHDAY,
  }

  it('is null without a goal amount', () => {
    expect(requiredMonthlySaving({ ...input, fiGoal: 0 })).toBeNull()
  })

  it('is null without any balance month', () => {
    expect(requiredMonthlySaving({ ...input, latestMonth: undefined })).toBeNull()
  })

  it('asks for more saving the further the balance is from the goal', () => {
    const near = requiredMonthlySaving({ ...input, fiTotal: 900000 })!
    const far = requiredMonthlySaving(input)!
    expect(far).toBeGreaterThan(near)
  })
})

describe('goalLifecycle', () => {
  it('is empty when the goal has no end year', () => {
    expect(goalLifecycle(goal({ goalEndYear: undefined }), context())).toEqual([])
  })

  it('starts the projection in the injected current month', () => {
    const rows = goalLifecycle(goal(), context())
    expect(rows.length).toBeGreaterThan(0)
    expect(rows[0].month).toBe('Jan 2026')
  })

  it('uses the budget savings as the contribution', () => {
    const saving = goalLifecycle(goal(), context())
    const none = goalLifecycle(goal(), context({ budget: null }))
    const at = (rows: ReturnType<typeof goalLifecycle>) => rows[Math.min(5, rows.length - 1)].remaining
    expect(at(saving)).toBeGreaterThan(at(none))
  })
})
