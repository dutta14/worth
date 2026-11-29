import { describe, expect, it } from 'vitest'
import type { Account } from '../../api/modules/accounts'
import type { Balance } from '../../api/modules/balances'
import { formatBalanceCsv, parseBalanceCsv } from './balanceCsv'

const account = (id: number, name: string, institution?: string): Account => ({
  id,
  name,
  institution,
  type: 'retirement',
  owner: 'primary',
  status: 'active',
  goalType: 'fi',
  nature: 'asset',
  allocation: 'us-stock',
})

describe('parseBalanceCsv', () => {
  it('adds the accounts and balances of the file after the existing ones, with no balance ids', () => {
    const csv = ',Vanguard,Fidelity\n,401k,IRA\n2025-01,50000,30000\n2025-02,52000,'

    const { accounts, balances } = parseBalanceCsv(
      csv,
      [account(4, 'Old')],
      [{ accountId: 4, month: '2025-01', balance: 1 }],
    )

    expect(accounts.map(a => [a.id, a.name, a.institution])).toEqual([
      [4, 'Old', undefined],
      [5, '401k', 'Vanguard'],
      [6, 'IRA', 'Fidelity'],
    ])
    expect(balances).toEqual([
      { accountId: 4, month: '2025-01', balance: 1 },
      { accountId: 5, month: '2025-01', balance: 50000 },
      { accountId: 6, month: '2025-01', balance: 30000 },
      { accountId: 5, month: '2025-02', balance: 52000 },
    ])
  })

  it('returns the arrays it was given when the file has nothing to import', () => {
    const accounts = [account(1, 'A')]
    const balances: Balance[] = []

    const result = parseBalanceCsv('one,line', accounts, balances)

    expect(result.accounts).toBe(accounts)
    expect(result.balances).toBe(balances)
  })

  it('updates a balance in place, so richer caller entries keep their extra fields', () => {
    const existing = { accountId: 1, month: '2025-01', balance: 1, id: 9 }
    const result = parseBalanceCsv(',I\n,Acct\n2025-01,5', [], [existing])

    expect(result.balances).toEqual([{ accountId: 1, month: '2025-01', balance: 5, id: 9 }])
    expect(result.balances[0]).toBe(existing)
  })
})

describe('formatBalanceCsv', () => {
  it('writes institutions, account names, then one row per month in order', () => {
    const accounts = [account(1, 'Fidelity 401k', 'Fidelity'), account(2, 'Roth, IRA')]
    const balances: Balance[] = [
      { accountId: 2, month: '2025-02', balance: 7 },
      { accountId: 1, month: '2025-01', balance: 50000 },
    ]

    expect(formatBalanceCsv(accounts, balances)).toBe(
      [',Fidelity,', ',Fidelity 401k,"Roth, IRA"', '2025-01,50000,', '2025-02,,7'].join('\n'),
    )
  })

  it('returns an empty string when there is no account or no month', () => {
    expect(formatBalanceCsv([], [{ accountId: 1, month: '2025-01', balance: 1 }])).toBe('')
    expect(formatBalanceCsv([account(1, 'A')], [])).toBe('')
  })

  it('round-trips through parseBalanceCsv', () => {
    const csv = ',Inst\n,Acct\n2025-01,100\n2025-02,200'
    const parsed = parseBalanceCsv(csv, [], [])

    expect(formatBalanceCsv(parsed.accounts, parsed.balances)).toBe(csv)
  })
})
