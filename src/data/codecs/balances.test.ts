import { describe, expect, it } from 'vitest'
import type { Balance } from '../../api/modules/balances'
import { openVault } from '../../test/golden/vault'
import { parseCSV } from '../../utils/csvUtils'
import { decodeBalanceRows, encodeBalanceYear, groupBalancesByYear } from './balances'

const entry = (month: string, balance = 100, accountId = 1): Balance => ({ accountId, month, balance })

describe('decodeBalanceRows', () => {
  it('reads rows in order and gives nothing an id', () => {
    expect(
      decodeBalanceRows([
        ['month', 'accountId', 'balance'],
        ['2025-02', '2', '20.5'],
        ['2025-01', '1', '10'],
      ]),
    ).toEqual([entry('2025-02', 20.5, 2), entry('2025-01', 10, 1)])
  })

  it('skips the header, short rows and non-finite numbers', () => {
    expect(
      decodeBalanceRows([
        ['month', 'accountId', 'balance'],
        ['garbage-row-without-enough-columns'],
        ['2025-01', 'abc', '5'],
        ['2025-01', '1', 'abc'],
        ['2025-01', '1', 'Infinity'],
        ['2025-03', '1', '7'],
      ]),
    ).toEqual([entry('2025-03', 7, 1)])
  })

  it('reads the corrupt-csv vault like the clean one', async () => {
    const read = async (vault: string) => {
      const store = openVault(vault)
      return decodeBalanceRows(await store.readCSV('balances/2016.csv'))
    }
    await expect(read('corrupt-csv')).resolves.toEqual(await read('legacy-v0'))
  })
})

describe('groupBalancesByYear', () => {
  it('groups by the year in the month key and skips malformed months', () => {
    const grouped = groupBalancesByYear([entry('2025-01'), entry('2026-03'), entry('2025-12'), entry('bad')])
    expect([...grouped.keys()]).toEqual(['2025', '2026'])
    expect(grouped.get('2025')).toHaveLength(2)
  })
})

describe('encodeBalanceYear', () => {
  it('writes a header row then one row per balance, without a trailing newline', () => {
    expect(encodeBalanceYear([entry('2025-01', 10, 7), entry('2025-02', 0.5)])).toBe(
      'month,accountId,balance\n2025-01,7,10\n2025-02,1,0.5',
    )
  })

  it('decodes back to the same balances', () => {
    const entries = [entry('2025-01', -12.25, 3), entry('2025-02', 1e21)]
    expect(decodeBalanceRows(parseCSV(encodeBalanceYear(entries)))).toEqual(entries)
  })
})
