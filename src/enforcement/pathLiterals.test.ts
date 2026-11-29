import { describe, expect, it } from 'vitest'
import { PATHS } from '../data/format/paths'
import {
  listSourceFiles,
  readSource,
  reportAgainstBaseline,
  stringLiterals,
  type Violation,
} from '../test/enforcement/scan'

const PATHS_FILE = 'data/format/paths.ts'
const FIXED_FILES = new Set<string>(Object.values(PATHS).filter(p => p.endsWith('.json')))
const PATH_PREFIXES = ['balances/', 'transactions/', 'budget/', 'taxes/', '_backups']

/** True for a string literal that names a vault path (design 10.1). */
export const isVaultPath = (literal: string): boolean =>
  FIXED_FILES.has(literal) || PATH_PREFIXES.some(prefix => literal.startsWith(prefix))

const collect = (): Violation[] =>
  listSourceFiles()
    .filter(file => file !== PATHS_FILE)
    .flatMap(file =>
      stringLiterals(readSource(file))
        .filter(isVaultPath)
        .map(literal => ({ file, detail: JSON.stringify(literal) })),
    )

describe('vault path literals (report mode)', () => {
  it('has no more path literals outside paths.ts than the checked-in baseline', () => {
    const { count, baseline, shouldUpdate } = reportAgainstBaseline('path literals', 'pathLiterals', collect())
    if (!shouldUpdate) expect(count).toBeLessThanOrEqual(baseline)
  })
})

describe('isVaultPath', () => {
  it('matches fixed file names and per-year, per-month and backup locations', () => {
    expect(isVaultPath('accounts.json')).toBe(true)
    expect(isVaultPath('budget/targets.json')).toBe(true)
    expect(isVaultPath('balances/')).toBe(true)
    expect(isVaultPath('taxes/')).toBe(true)
    expect(isVaultPath('_backups')).toBe(true)
  })

  it('ignores unrelated strings', () => {
    expect(isVaultPath('budget')).toBe(false)
    expect(isVaultPath('/budget/overview')).toBe(false)
    expect(isVaultPath('application/json')).toBe(false)
  })
})
