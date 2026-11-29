import { describe, expect, it } from 'vitest'
import type { Account } from '../../api/modules/accounts'
import type { Balance } from '../../api/modules/balances'
import type { CalculationsDeps } from './calculations'
import { createCalculations } from './calculations'

const account = (id: number, overrides: Partial<Account> = {}): Account => ({
  id,
  name: `Account ${id}`,
  type: 'retirement',
  owner: 'primary',
  status: 'active',
  goalType: 'fi',
  nature: 'asset',
  allocation: 'us-stock',
  ...overrides,
})

// The account and balance calculations never touch the budget or transaction stores.
const calculations = createCalculations({} as CalculationsDeps)

describe('createCalculations account and balance members', () => {
  const accounts = [account(1), account(2, { goalType: 'gw', type: 'liquid' })]
  const balances: Balance[] = [
    { accountId: 1, month: '2025-01', balance: 100 },
    { accountId: 2, month: '2025-01', balance: 50 },
    { accountId: 1, month: '2025-02', balance: 120 },
  ]

  it('netWorth totals every month that has a balance and lists the accounts missing from it', () => {
    const totals = calculations.netWorth(accounts, balances)

    expect(totals.get('2025-01')).toEqual({ total: 150, missing: [] })
    expect(totals.get('2025-02')).toEqual({ total: 120, missing: [{ id: 2, name: 'Account 2' }] })
  })

  it('goalTotals sums the latest month per goal', () => {
    expect(calculations.goalTotals(accounts, balances)).toEqual({ fiTotal: 120, gwTotal: 0 })
  })

  it('monthStatus reports the account that has no balance for the month', () => {
    const status = calculations.monthStatus(accounts, balances, '2025-02', '2025-02')

    expect(status.isPartial).toBe(true)
    expect(status.missing.map(a => a.id)).toEqual([2])
  })

  it('checkInState uses the date it is given', () => {
    expect(calculations.checkInState(accounts, balances, new Date(2025, 1, 15)).kind).toBe('partial')
    expect(calculations.checkInState(accounts, balances, new Date(2026, 1, 15)).kind).toBe('partial')
  })

  it('parseBalanceCsv and formatBalanceCsv are the domain functions', () => {
    const parsed = calculations.parseBalanceCsv(',I\n,Acct\n2025-01,100', [], [])

    expect(calculations.formatBalanceCsv(parsed.accounts, parsed.balances)).toBe(',I\n,Acct\n2025-01,100')
  })
})
