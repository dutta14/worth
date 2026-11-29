import { describe, expect, it } from 'vitest'
import type { Account } from '../../api/modules/accounts'
import type { Balance } from '../../api/modules/balances'
import type { RatioGoal } from '../../api/modules/tools'
import {
  ageOn,
  allocationAccountsForClass,
  allocationClassHistory,
  buildAllocationByScope,
  goalPercentages,
} from './allocation'

const account = (over: Partial<Account> & { id: number }): Account => ({
  name: `Account ${over.id}`,
  type: 'non-retirement',
  owner: 'primary',
  status: 'active',
  goalType: 'fi',
  nature: 'asset',
  allocation: 'us-stock',
  ...over,
})

const balance = (accountId: number, value: number, month = '2025-06'): Balance => ({ accountId, month, balance: value })

describe('goalPercentages', () => {
  const gradual: RatioGoal = {
    type: 'gradual',
    owner: 'primary',
    startAge: 30,
    endAge: 60,
    startPcts: [90, 10],
    endPcts: [30, 70],
  }

  it('returns a constant goal as it is when it fits the groups', () => {
    expect(goalPercentages({ type: 'constant', pcts: [60, 40] }, 2, null)).toEqual([60, 40])
  })

  it('returns null for a constant goal with the wrong number of groups', () => {
    expect(goalPercentages({ type: 'constant', pcts: [60, 40] }, 3, null)).toBeNull()
  })

  it('returns null for a gradual goal when the age is unknown', () => {
    expect(goalPercentages(gradual, 2, null)).toBeNull()
  })

  it('returns null for a gradual goal that does not fit the groups', () => {
    expect(goalPercentages(gradual, 3, 40)).toBeNull()
  })

  it('holds the start percentages at and before the start age', () => {
    expect(goalPercentages(gradual, 2, 30)).toEqual([90, 10])
    expect(goalPercentages(gradual, 2, 18)).toEqual([90, 10])
  })

  it('holds the end percentages at and after the end age', () => {
    expect(goalPercentages(gradual, 2, 60)).toEqual([30, 70])
    expect(goalPercentages(gradual, 2, 75)).toEqual([30, 70])
  })

  it('moves in a straight line between the ages and rounds to whole numbers', () => {
    expect(goalPercentages(gradual, 2, 45)).toEqual([60, 40])
    expect(goalPercentages(gradual, 2, 31)).toEqual([88, 12])
  })
})

describe('ageOn', () => {
  const now = new Date(2026, 3, 17)

  it('counts the birthday only once it has passed this year', () => {
    expect(ageOn('1990-04-17', now)).toBe(36)
    expect(ageOn('1990-04-18', now)).toBe(35)
    expect(ageOn('1990-05-01', now)).toBe(35)
  })

  it('returns null for a missing or unparseable birthday', () => {
    expect(ageOn(undefined, now)).toBeNull()
    expect(ageOn('', now)).toBeNull()
    expect(ageOn('not a date', now)).toBeNull()
  })
})

describe('buildAllocationByScope', () => {
  it('is empty without balances', () => {
    expect(buildAllocationByScope([account({ id: 1 })], []).size).toBe(0)
  })

  it('subtracts a linked liability from its linked account class and adds an unlinked one to its own', () => {
    const accounts = [
      account({ id: 1, allocation: 'real-estate' }),
      account({ id: 2, nature: 'liability', allocation: 'debt', linkedAccountId: 1 }),
      account({ id: 3, nature: 'liability', allocation: 'debt' }),
    ]
    const byScope = buildAllocationByScope(accounts, [balance(1, 500), balance(2, -200), balance(3, -50)])
    expect(byScope.get('total')?.get('real-estate')).toBe(300)
    expect(byScope.get('total')?.get('debt')).toBe(50)
  })

  it('splits by goal type and uses only the latest month', () => {
    const accounts = [account({ id: 1, goalType: 'fi' }), account({ id: 2, goalType: 'gw', allocation: 'cash' })]
    const byScope = buildAllocationByScope(accounts, [balance(1, 100, '2025-05'), balance(1, 120), balance(2, 30)])
    expect(byScope.get('fi')?.get('us-stock')).toBe(120)
    expect(byScope.get('fi')?.has('cash')).toBe(false)
    expect(byScope.get('gw')?.get('cash')).toBe(30)
    expect(byScope.get('total')?.get('us-stock')).toBe(120)
  })
})

describe('allocationAccountsForClass', () => {
  it('lists the accounts of a class largest first with owner names', () => {
    const accounts = [
      account({ id: 1, owner: 'partner' }),
      account({ id: 2, owner: 'joint' }),
      account({ id: 3, owner: 'primary' }),
      account({ id: 4, status: 'inactive' }),
    ]
    const rows = allocationAccountsForClass(
      accounts,
      [balance(1, 10), balance(2, 30), balance(3, 20), balance(4, 99)],
      'total',
      'us-stock',
      { primary: 'Ana', partner: 'Raj' },
    )
    expect(rows.map(r => [r.id, r.ownerName, r.value])).toEqual([
      [2, 'Joint', 30],
      [3, 'Ana', 20],
      [1, 'Raj', 10],
    ])
  })
})

describe('allocationClassHistory', () => {
  it('gives the class value in every month, with a linked liability subtracting', () => {
    const accounts = [
      account({ id: 1, allocation: 'real-estate' }),
      account({ id: 2, nature: 'liability', allocation: 'debt', linkedAccountId: 1 }),
    ]
    const history = allocationClassHistory(
      accounts,
      [balance(1, 500, '2025-01'), balance(2, -200, '2025-01'), balance(1, 520, '2025-02')],
      'total',
      'real-estate',
    )
    expect(history).toEqual([
      { month: '2025-01', value: 300 },
      { month: '2025-02', value: 520 },
    ])
  })
})
