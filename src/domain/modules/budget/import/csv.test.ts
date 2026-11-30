import { describe, expect, it } from 'vitest'
import * as data from '../../../../data/codecs/csv'
import { parseCSV, serializeCSV } from './csv'

const SAMPLES = [
  '',
  'a,b,c',
  'a,"b,c",d\r\n1,2,3\n',
  'a,"he said ""hi""",c\n"multi\nline",x,y',
  'a;b;c\n1;2;3',
  ',,\n,x,',
]

describe('the Domain CSV copy', () => {
  it.each(SAMPLES)('parses %j exactly as the Data codec does', sample => {
    expect(parseCSV(sample)).toEqual(data.parseCSV(sample))
    expect(parseCSV(sample, ';')).toEqual(data.parseCSV(sample, ';'))
  })

  it.each(SAMPLES)('serializes the rows of %j exactly as the Data codec does', sample => {
    const rows = data.parseCSV(sample)
    expect(serializeCSV(rows)).toBe(data.serializeCSV(rows))
    expect(serializeCSV(rows, ';')).toBe(data.serializeCSV(rows, ';'))
  })
})
