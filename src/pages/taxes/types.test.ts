import { describe, it, expect } from 'vitest'
import { EMPTY_STORE, getEmptyYear, taxFilePath, taxYearPath } from './types'

// The year and template file handling, and the unique document names, are tested where they now live:
// src/data/repositories/taxes.test.ts and src/domain/modules/taxes.

describe('constants', () => {
  it('EMPTY_STORE has empty years object', () => {
    expect(EMPTY_STORE).toEqual({ years: {} })
  })

  it('getEmptyYear returns object with empty items array', () => {
    expect(getEmptyYear()).toEqual({ items: [] })
  })

  it('getEmptyYear returns a new object each call', () => {
    expect(getEmptyYear()).not.toBe(getEmptyYear())
  })
})

describe('paths', () => {
  it('builds the per-year JSON path', () => {
    expect(taxYearPath(2024)).toBe('taxes/2024.json')
  })

  it('builds the per-document path', () => {
    expect(taxFilePath(2024, 'W-2.pdf')).toBe('taxes/2024/files/W-2.pdf')
  })
})
