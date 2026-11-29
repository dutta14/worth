import { describe, expect, it } from 'vitest'
import { CANONICAL_HEADER, hasRows, monthOfFile, normalizeMonthCsv } from './transactions'

describe('transactions codec', () => {
  it('keeps column order and extra columns', () => {
    const text = 'Notes,Date,Amount,Category\n"a, b",2025-01-01,5,Pay'
    expect(normalizeMonthCsv(text)).toBe(text)
  })

  it('writes line ends and quoting the way the stores do', () => {
    expect(normalizeMonthCsv('a,b\r\n"x",y\r\n')).toBe('a,b\nx,y')
  })

  it('has the canonical header the import and manual entry use', () => {
    expect(CANONICAL_HEADER).toBe('Date,Category,Amount,Description')
  })

  it('reads any .csv name as a month and nothing else', () => {
    expect(monthOfFile('2025-01.csv')).toBe('2025-01')
    expect(monthOfFile('notes.txt')).toBeNull()
  })

  it('treats an empty file as having no rows', () => {
    expect(hasRows('')).toBe(false)
    expect(hasRows('a')).toBe(true)
  })
})
