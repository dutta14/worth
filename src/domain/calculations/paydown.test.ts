import { describe, expect, it } from 'vitest'
import type { PaydownLoan } from '../../api/modules/tools'
import { buildExpectedSchedule } from './paydown'

const loan = (overrides: Partial<PaydownLoan>): PaydownLoan => ({
  id: 1,
  type: 'loan',
  name: 'Car',
  principal: 1200,
  annualRate: 0,
  termMonths: 12,
  startDate: '2025-01',
  linkedAccountId: 7,
  ...overrides,
})

describe('buildExpectedSchedule', () => {
  it('starts with the principal in the start month', () => {
    expect(buildExpectedSchedule(loan({})).get('2025-01')).toBe(1200)
  })

  it('divides the principal by the term for a loan with no interest', () => {
    const schedule = buildExpectedSchedule(loan({}))

    expect(schedule.get('2025-02')).toBe(1100)
    expect(schedule.get('2025-06')).toBe(700)
    expect(schedule.get('2026-01')).toBe(0)
    expect(schedule.size).toBe(13)
  })

  it('pays a loan with interest down to 0 at the end of its term', () => {
    const schedule = buildExpectedSchedule(loan({ principal: 10_000, annualRate: 6, termMonths: 24 }))

    expect([...schedule.keys()].at(-1)).toBe('2027-01')
    expect(schedule.get('2027-01')).toBeLessThanOrEqual(0.05)
    expect(schedule.get('2025-02')).toBeCloseTo(10_000 * (1 + 0.005) - 443.21, 1)
  })

  it('walks across the year boundary', () => {
    const schedule = buildExpectedSchedule(loan({ startDate: '2025-11', termMonths: 3, principal: 300 }))
    expect([...schedule.keys()]).toEqual(['2025-11', '2025-12', '2026-01', '2026-02'])
  })

  it('pays a credit card the entered payment each month', () => {
    const schedule = buildExpectedSchedule(
      loan({ type: 'credit-card', principal: 1000, annualRate: 12, termMonths: 0, monthlyPayment: 100 }),
    )

    expect(schedule.get('2025-02')).toBe(910)
    expect(schedule.get('2025-03')).toBe(819.1)
  })

  it('runs a credit card with no term for up to 600 months', () => {
    const schedule = buildExpectedSchedule(
      loan({ type: 'credit-card', principal: 1_000_000, annualRate: 0, termMonths: 0, monthlyPayment: 1 }),
    )
    expect(schedule.size).toBe(601)
  })

  it('stops a credit card at its term when it has one', () => {
    const schedule = buildExpectedSchedule(
      loan({ type: 'credit-card', principal: 1_000_000, annualRate: 0, termMonths: 5, monthlyPayment: 1 }),
    )
    expect(schedule.size).toBe(6)
  })

  it('never goes below 0 and stops at 0', () => {
    const schedule = buildExpectedSchedule(
      loan({ type: 'credit-card', principal: 150, annualRate: 0, termMonths: 0, monthlyPayment: 100 }),
    )
    expect([...schedule.values()]).toEqual([150, 50, 0])
  })
})
