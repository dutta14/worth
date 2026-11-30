import { describe, expect, it } from 'vitest'
import type { FinancialGoal, GwGoal } from '../../api/modules/goals'
import { openVault } from '../../test/golden/vault'
import { goalsCodec, migrateFinancialGoals, migrateGoalsData, migrateGwGoals } from './goals'

const mockGoal: FinancialGoal = {
  id: 1,
  goalName: 'Retire Early',
  createdAt: '2025-01-01',
  birthday: '1990-01-01',
  goalCreatedIn: '2025-01',
  goalEndYear: '2050',
  resetExpenseMonth: false,
  retirementAge: 55,
  expenseMonth: 3,
  expenseValue: 50000,
  monthlyExpenseValue: 4167,
  expenseValueMar2026: 52000,
  expenseValue2047: 80000,
  monthlyExpenseRetirement: 6667,
  safeWithdrawalRate: 4,
  growth: 7,
  retirement: '2045-01',
  fiGoal: 2000000,
  progress: 25,
}

const record = (value: unknown) => value as Record<string, unknown>
const decodeKnown = (raw: unknown) => goalsCodec.decode(raw).known
const roundTrip = (raw: unknown) => {
  const { known, extra } = goalsCodec.decode(raw)
  return goalsCodec.encode(known, extra)
}

describe('goalsCodec', () => {
  it('reads a missing file as two empty halves', () => {
    expect(decodeKnown(undefined)).toEqual({ financialGoals: [], gwGoals: [] })
  })

  it('reads a half that is not an array as empty', () => {
    expect(decodeKnown({ financialGoals: null, gwGoals: 'x' })).toEqual({ financialGoals: [], gwGoals: [] })
    expect(decodeKnown({})).toEqual({ financialGoals: [], gwGoals: [] })
    expect(decodeKnown(null)).toEqual({ financialGoals: [], gwGoals: [] })
  })

  it('does not migrate on decode, so the half that is not being saved is written back as it was read', () => {
    const raw = { financialGoals: [{ id: 1, planName: 'Old' }], gwGoals: [{ id: 2, fiPlanId: 1 }] }
    expect(decodeKnown(raw)).toEqual(raw)
    expect(roundTrip(raw)).toEqual(raw)
  })

  it('writes back unknown top-level keys and unknown goal fields, leaving them out of the value', () => {
    const raw = {
      gwGoals: [{ id: 2, fiGoalId: 1, gwFuture: true }],
      topFuture: { a: 1 },
      financialGoals: [{ ...mockGoal, future: 'x' }],
    }
    const { known, extra } = goalsCodec.decode(raw)
    expect(JSON.stringify(known)).not.toMatch(/future|Future/)
    expect(JSON.stringify(goalsCodec.encode(known, extra))).toBe(JSON.stringify(raw))
  })

  it.each(['legacy-v0', 'legacy-v0-unknown-fields'])(
    'decodes then encodes the %s goals.json to the identical bytes',
    async vault => {
      const text = await openVault(vault).readJSON<unknown>('goals.json', null)
      expect(JSON.stringify(roundTrip(text), null, 2)).toBe(JSON.stringify(text, null, 2))
    },
  )

  it('keeps the legacy-v0 goals unchanged when they are migrated, since they use the current field names', async () => {
    const text = await openVault('legacy-v0').readJSON<unknown>('goals.json', null)
    expect(migrateGoalsData(decodeKnown(text))).toEqual(text)
  })

  it('migrates the legacy-v0 goals back from their old names', async () => {
    const current = await openVault('legacy-v0').readJSON<{ financialGoals: FinancialGoal[]; gwGoals: GwGoal[] }>(
      'goals.json',
      { financialGoals: [], gwGoals: [] },
    )
    const legacy = {
      financialGoals: current.financialGoals.map(goal => {
        const { goalName, goalCreatedIn, goalEndYear, monthlyExpenseRetirement, ...rest } = goal
        return {
          ...rest,
          planName: goalName,
          planCreatedIn: goalCreatedIn,
          planEndYear: goalEndYear,
          monthlyExpense2047: monthlyExpenseRetirement,
        }
      }),
      gwGoals: current.gwGoals.map(gw => {
        const { fiGoalId, ...rest } = gw
        return { ...rest, fiPlanId: fiGoalId }
      }),
    }
    const migrated = migrateGoalsData(decodeKnown(legacy))
    expect(migrated.gwGoals).toEqual(current.gwGoals)
    for (const [i, goal] of migrated.financialGoals.entries()) {
      const expected = current.financialGoals[i]
      expect(goal.goalName).toBe(expected.goalName)
      expect(goal.goalCreatedIn).toBe(expected.goalCreatedIn)
      expect(goal.goalEndYear).toBe(expected.goalEndYear)
      expect(goal.monthlyExpenseRetirement).toBe(expected.monthlyExpenseRetirement)
      expect(record(goal).planName).toBeUndefined()
      expect(record(goal).monthlyExpense2047).toBeUndefined()
    }
  })
})

describe('migrateFinancialGoals', () => {
  it('migrates legacy planName → goalName fields', () => {
    const legacyEntry = { ...mockGoal, planName: 'OldPlan', planCreatedIn: '2024-01', planEndYear: '2049' } as Record<
      string,
      unknown
    >
    delete legacyEntry.goalName
    delete legacyEntry.goalCreatedIn
    delete legacyEntry.goalEndYear
    const result = migrateFinancialGoals([legacyEntry])
    expect(result[0].goalName).toBe('OldPlan')
    expect(result[0].goalCreatedIn).toBe('2024-01')
    expect(result[0].goalEndYear).toBe('2049')
    expect(record(result[0]).planName).toBeUndefined()
  })

  it('renames monthlyExpense2047 to monthlyExpenseRetirement', () => {
    const result = migrateFinancialGoals([{ ...mockGoal, monthlyExpense2047: 1234 }])
    expect(result[0].monthlyExpenseRetirement).toBe(1234)
    expect(record(result[0]).monthlyExpense2047).toBeUndefined()
  })

  it('calculates fiGoal when zero but has expense and SWR data', () => {
    const result = migrateFinancialGoals([{ ...mockGoal, fiGoal: 0, expenseValue2047: 80000, safeWithdrawalRate: 4 }])
    // 80000 / 0.04 = 2000000
    expect(result[0].fiGoal).toBe(2000000)
  })

  it('does not recalculate fiGoal when it is already set', () => {
    expect(migrateFinancialGoals([mockGoal])[0].fiGoal).toBe(2000000)
  })

  it('handles zero SWR gracefully (no division by zero recalc)', () => {
    const goal = { ...mockGoal, fiGoal: 0, expenseValue2047: 80000, safeWithdrawalRate: 0 }
    expect(migrateFinancialGoals([goal])[0].fiGoal).toBe(0)
  })

  it('handles zero expense (no recalc)', () => {
    const goal = { ...mockGoal, fiGoal: 0, expenseValue2047: 0, safeWithdrawalRate: 4 }
    expect(migrateFinancialGoals([goal])[0].fiGoal).toBe(0)
  })

  it('returns empty array for empty input', () => {
    expect(migrateFinancialGoals([])).toEqual([])
  })

  it('is idempotent', () => {
    const once = migrateFinancialGoals([{ ...mockGoal, planName: 'A', fiGoal: 0 }])
    expect(migrateFinancialGoals(once)).toEqual(once)
  })
})

describe('migrateGwGoals', () => {
  it('renames fiPlanId to fiGoalId', () => {
    const result = migrateGwGoals([{ id: 1, fiPlanId: 42, label: 'Test' }])
    expect(result[0].fiGoalId).toBe(42)
    expect(record(result[0]).fiPlanId).toBeUndefined()
  })

  it('leaves fiGoalId untouched if already present', () => {
    expect(migrateGwGoals([{ id: 1, fiGoalId: 42, label: 'Test' }])[0].fiGoalId).toBe(42)
  })

  it('handles empty array', () => {
    expect(migrateGwGoals([])).toEqual([])
  })
})
