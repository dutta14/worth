import { describe, it, expect } from 'vitest'
import { DEFAULT_TEST_GROUPS, containsRule } from '../../../test/importHelpers'
import type { CategoryGroup } from '../types'
import { countRuleImpact, isFallbackCategory, planRecategorize, toImpactRows } from './recategorize'
import { categoryResolver } from '../../../app/importRules'

const groups: CategoryGroup[] = [
  { id: 'food', name: 'Food', categories: ['Dining', 'Groceries'] },
  ...DEFAULT_TEST_GROUPS,
]
const resolve = categoryResolver(groups)

const OCT = [
  'Date,Category,Amount,Description,Notes',
  '2026-10-01,Uncategorized,-4.50,STARBUCKS #1,keep me',
  '2026-10-01,Uncategorized,-4.50,STARBUCKS #1,second',
  '2026-10-02,Dining,-9.00,STARBUCKS #2,',
  '2026-10-03,uncategorized,-30.00,Kroger 55,',
  '2026-10-04,Uncategorized,-1.00,Corner shop,',
].join('\n')
const NOV = 'Date,Category,Amount,Description\n2026-11-01,Uncategorized,-4.00,Starbucks'

const rules = [containsRule('r_01', 'starbucks', 'Dining'), containsRule('r_02', 'kroger', 'Groceries')]

describe('isFallbackCategory', () => {
  it.each(['Uncategorized', ' uncategorized ', 'UNCATEGORIZED INCOME', 'Uncategorized Income'])('accepts %s', name => {
    expect(isFallbackCategory(name)).toBe(true)
  })

  it('rejects a real category', () => {
    expect(isFallbackCategory('Dining')).toBe(false)
  })
})

describe('planRecategorize', () => {
  it('moves only fallback rows, by position, and keeps every other column', () => {
    const plan = planRecategorize({ '2026-10': { csv: OCT }, '2026-11': { csv: NOV } }, rules, resolve)

    expect(plan.changed).toBe(4)
    expect(Object.keys(plan.months)).toEqual(['2026-10', '2026-11'])
    expect(plan.months['2026-10'].changed).toBe(3)
    expect(plan.months['2026-10'].after).toContain('2026-10-01,Dining,-4.50,STARBUCKS #1,keep me')
    expect(plan.months['2026-10'].after).toContain('2026-10-01,Dining,-4.50,STARBUCKS #1,second')
    expect(plan.months['2026-10'].after).toContain('2026-10-03,Groceries,-30.00,Kroger 55')
    expect(plan.months['2026-10'].after).toContain('Corner shop')
    expect(plan.months['2026-10'].after).toContain('Uncategorized,-1.00,Corner shop')
  })

  it('leaves months with no change out of the plan', () => {
    const plan = planRecategorize({ '2026-10': { csv: OCT } }, [containsRule('r', 'zzz', 'Dining')], resolve)
    expect(plan).toEqual({ months: {}, changed: 0, skippedRules: 0 })
  })

  it('restricts the plan to one rule when asked', () => {
    const plan = planRecategorize({ '2026-10': { csv: OCT } }, rules, resolve, 'r_02')
    expect(plan.changed).toBe(1)
    expect(plan.months['2026-10'].after).toContain('Groceries')
    expect(plan.months['2026-10'].after).not.toContain('Dining,-4.50')
  })

  it('counts a rule whose category no longer exists as skipped and leaves the row alone', () => {
    const plan = planRecategorize({ '2026-10': { csv: OCT } }, [containsRule('r_x', 'kroger', 'Gone')], resolve)
    expect(plan.changed).toBe(0)
    expect(plan.skippedRules).toBe(1)
  })

  it('does not change a row whose rule category is already its category', () => {
    const plan = planRecategorize(
      { '2026-10': { csv: OCT } },
      [containsRule('r', 'corner', 'Uncategorized')],
      categoryResolver([...groups, { id: 'x', name: 'X', categories: ['Uncategorized'] }]),
    )
    expect(plan.changed).toBe(0)
  })

  it('skips rows with no date or amount, short files and files without the needed columns', () => {
    const csvs = {
      '2026-10': {
        csv: 'Date,Category,Amount,Description\n,Uncategorized,-4.50,Starbucks\n2026-10-02,Uncategorized,,Starbucks',
      },
      '2026-11': { csv: 'Date,Category,Amount,Description' },
      '2026-12': { csv: 'Foo,Bar\n1,2' },
    }
    expect(planRecategorize(csvs, rules, resolve).changed).toBe(0)
  })

  it('tolerates rows shorter than the header', () => {
    const csv = 'Date,Category,Amount,Description\n2026-10-01,Uncategorized,-4.50'
    expect(planRecategorize({ '2026-10': { csv } }, rules, resolve).changed).toBe(0)
  })
})

describe('countRuleImpact', () => {
  const rows = toImpactRows([
    { description: 'Starbucks #1', category: 'Uncategorized' },
    { description: 'STARBUCKS #2', category: 'Dining' },
    { description: 'Kroger', category: 'Uncategorized Income' },
    { description: undefined, category: 'Uncategorized' },
  ])

  it('counts every match and the uncategorized rows the new rule would move', () => {
    expect(countRuleImpact(rows, [], resolve, { value: 'starbucks', category: 'Dining' })).toEqual({
      matches: 2,
      applicable: 1,
    })
  })

  it('does not count a row an earlier rule already claims', () => {
    const earlier = [containsRule('r_01', 'starbucks', 'Groceries')]
    expect(countRuleImpact(rows, earlier, resolve, { value: 'starbucks', category: 'Dining' })).toEqual({
      matches: 2,
      applicable: 0,
    })
  })

  it('returns zero for a value that is too short', () => {
    expect(countRuleImpact(rows, [], resolve, { value: 's', category: 'Dining' })).toEqual({
      matches: 0,
      applicable: 0,
    })
  })

  it('still counts matches before a category is chosen', () => {
    expect(countRuleImpact(rows, [], resolve, { value: 'kroger', category: '' })).toEqual({
      matches: 1,
      applicable: 1,
    })
  })
})
