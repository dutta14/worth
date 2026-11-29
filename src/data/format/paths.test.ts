import { describe, expect, it } from 'vitest'
import {
  balancesFile,
  corruptCopyPath,
  PATHS,
  taxDocumentFile,
  taxFilesDir,
  taxYearFile,
  transactionsMonthFile,
} from './paths'

describe('vault paths', () => {
  it('builds per-year and per-month files', () => {
    expect(balancesFile(2024)).toBe('balances/2024.csv')
    expect(transactionsMonthFile('2024-03')).toBe('transactions/2024/2024-03.csv')
    expect(taxYearFile(2023)).toBe('taxes/2023.json')
    expect(taxFilesDir(2023)).toBe('taxes/2023/files')
    expect(taxDocumentFile(2023, 'w2.pdf')).toBe('taxes/2023/files/w2.pdf')
  })

  it('names a corrupt copy after the file and a stamp', () => {
    expect(corruptCopyPath('accounts.json', '20240101')).toBe('accounts.json.corrupt-20240101')
  })

  it('keeps the fixed files where the vault format puts them', () => {
    expect(PATHS.profile).toBe('profile.json')
    expect(PATHS.budgetTargets).toBe('budget/targets.json')
  })
})
