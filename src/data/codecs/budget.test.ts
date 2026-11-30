import { describe, expect, it } from 'vitest'
import { DecodeError } from '../repositories/fileValueRepository'
import { categoriesCodec, decodeSummary, targetsCodec } from './budget'

describe('categoriesCodec', () => {
  it('reads a missing or non-object file as an empty config', () => {
    expect(categoriesCodec.decode(undefined)).toEqual({ version: 1, years: [], categoryGroups: [] })
    expect(categoriesCodec.decode('nope')).toEqual({ version: 1, years: [], categoryGroups: [] })
  })

  it('reads the legacy incomeCategoryGroups as income groups and merges them with the same id', () => {
    const config = categoriesCodec.decode({
      version: 1,
      years: [2025],
      categoryGroups: [{ id: 'income-others', name: 'Others', categories: ['Salary'] }],
      incomeCategoryGroups: [
        { id: 'income-others', name: 'Work', categories: ['Bonus'] },
        { id: 'side', name: 'Side', categories: ['Gigs'] },
        { id: 3 },
      ],
    })

    expect(config.categoryGroups).toEqual([
      { id: 'income-others', name: 'Work', categories: ['Salary', 'Bonus'], type: 'income' },
      { id: 'side', name: 'Side', categories: ['Gigs'], type: 'income' },
    ])
  })

  it('refuses a years or categoryGroups value that is not a list', () => {
    expect(() => categoriesCodec.decode({ years: 'nope' })).toThrow(DecodeError)
    expect(() => categoriesCodec.decode({ categoryGroups: {} })).toThrow(DecodeError)
  })

  it('writes only version, years and categoryGroups', () => {
    const config = { version: 1, years: [2025], categoryGroups: [] }
    expect(categoriesCodec.encode(config)).toEqual(config)
  })
})

describe('targetsCodec', () => {
  it('reads a missing file as no targets', () => {
    expect(targetsCodec.decode(undefined)).toEqual({ version: 1, groups: {} })
  })

  it.each([
    ['not an object', [1]],
    ['a version this build does not know', { version: 2, groups: {} }],
    ['no groups', { version: 1 }],
  ])('refuses a file that is %s', (_name, raw) => {
    expect(() => targetsCodec.decode(raw)).toThrow(DecodeError)
  })

  it('leaves the entries of the groups for the Domain to validate', () => {
    expect(targetsCodec.decode({ version: 1, groups: { a: 'junk' } }).groups).toEqual({ a: 'junk' })
  })
})

describe('decodeSummary', () => {
  it('reads anything that is not an object as no summary', () => {
    expect(decodeSummary(null)).toBeNull()
    expect(decodeSummary([1])).toBeNull()
    expect(decodeSummary({ saveRate: 5, annualSavings: 1, monthsOfData: 1 })).toEqual({
      saveRate: 5,
      annualSavings: 1,
      monthsOfData: 1,
    })
  })
})
