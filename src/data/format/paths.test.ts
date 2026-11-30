import { describe, expect, it } from 'vitest'
import {
  balancesFile,
  corruptCopyPath,
  fileOwner,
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

  describe('fileOwner', () => {
    it.each([
      ['profile.json', { module: 'profile' }],
      ['accounts.json', { module: 'accounts' }],
      ['goals.json', { module: 'goals' }],
      ['balances/2026.csv', { module: 'balances' }],
      ['transactions/2026/2026-03.csv', { module: 'transactions', scope: '2026-03' }],
      ['taxes/2025.json', { module: 'taxes', scope: '2025' }],
      ['taxes/2025/files/w2.pdf', { module: 'taxes', scope: '2025' }],
      [PATHS.budgetCategories, { module: 'budget', scope: 'categories' }],
      [PATHS.budgetTargets, { module: 'budget', scope: 'targets' }],
      [PATHS.savingsOverrides, { module: 'tools', scope: 'savingsOverrides' }],
    ])('maps %s to its module and scope', (path, owner) => {
      expect(fileOwner(path)).toEqual(owner)
    })

    it.each([
      'manifest.json',
      '_backups/accounts/20260101T000000000Z.json',
      'accounts.json.corrupt-20260101',
      'notes.txt',
    ])('leaves %s to no module', path => {
      expect(fileOwner(path)).toBeNull()
    })
  })
})
