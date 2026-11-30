import { describe, expect, it } from 'vitest'
import type { SavedFormat } from '../../api/modules/budget'
import { DecodeError, VersionError } from '../repositories/fileValueRepository'
import { importFormatsCodec } from './importFormats'

const checking = (): SavedFormat => ({
  id: 'f_01',
  name: 'Checking export',
  headerSignature: 'date|description|debit|credit',
  delimiter: ',',
  hasHeader: true,
  columns: { date: 'Date', description: 'Description', amount: null, debit: 'Debit', credit: 'Credit', category: null },
  amountMode: 'split',
  signConvention: 'negative-is-spending',
  dateFormat: 'MM/DD/YYYY',
  decimalSeparator: '.',
  lastUsed: '2026-11-08',
})

const thrown = (raw: unknown): unknown => {
  try {
    importFormatsCodec.decode(raw)
  } catch (error) {
    return error
  }
  return null
}

describe('importFormatsCodec', () => {
  const valid = () => ({ schemaVersion: 1, mappings: [checking()] })

  it('reads what this version writes', () => {
    expect(importFormatsCodec.decode(JSON.parse(JSON.stringify(valid()))).known).toEqual([checking()])
  })

  it('writes the list under schemaVersion 1', () => {
    expect(importFormatsCodec.encode([checking()], undefined)).toEqual(valid())
  })

  it('reads a missing file and an empty list as no formats', () => {
    expect(importFormatsCodec.decode(undefined).known).toEqual([])
    expect(importFormatsCodec.decode({ schemaVersion: 1, mappings: [] }).known).toEqual([])
  })

  it('writes back the unknown fields of the file and of each format, by format id', () => {
    const raw = { schemaVersion: 1, note: 'n', mappings: [{ ...checking(), bank: 'x' }] }
    const { known, extra } = importFormatsCodec.decode(JSON.parse(JSON.stringify(raw)))
    expect(known).toEqual([checking()])
    expect(JSON.stringify(importFormatsCodec.encode(known, extra))).toBe(JSON.stringify(raw))
  })

  it('reports a newer schema version as a version error, even when its shape is unknown', () => {
    expect(thrown({ schemaVersion: 2, mappings: 'whatever' })).toBeInstanceOf(VersionError)
  })

  it.each([
    ['null', null],
    ['an array', []],
    ['a string', 'text'],
    ['no schemaVersion', { mappings: [] }],
    ['schemaVersion 0', { schemaVersion: 0, mappings: [] }],
    ['mappings not a list', { schemaVersion: 1, mappings: {} }],
  ])('treats %s as corrupt', (_, raw) => {
    expect(thrown(raw)).toBeInstanceOf(DecodeError)
    expect(thrown(raw)).not.toBeInstanceOf(VersionError)
  })

  const broken: [string, (entry: Record<string, unknown>) => void][] = [
    ['a missing id', e => delete e.id],
    ['an empty id', e => (e.id = '')],
    ['a non-string name', e => (e.name = 3)],
    ['a bad delimiter', e => (e.delimiter = 'x')],
    ['a non-boolean hasHeader', e => (e.hasHeader = 'yes')],
    ['a bad amount mode', e => (e.amountMode = 'both')],
    ['a bad sign convention', e => (e.signConvention = 'maybe')],
    ['an unknown date format', e => (e.dateFormat = 'YYYY.DD.MM')],
    ['an inherited property name as the date format', e => (e.dateFormat = 'toString')],
    ['a bad decimal separator', e => (e.decimalSeparator = ';')],
    ['a bad lastUsed', e => (e.lastUsed = 'yesterday')],
    ['a non-string column reference', e => (e.columns = { ...(e.columns as object), amount: 4 })],
    ['no date column', e => (e.columns = { ...(e.columns as object), date: null })],
    ['no columns', e => delete e.columns],
  ]
  it.each(broken)('refuses the whole file for %s', (_, mutate) => {
    const entry = JSON.parse(JSON.stringify(checking())) as Record<string, unknown>
    mutate(entry)
    expect(thrown({ schemaVersion: 1, mappings: [entry] })).toBeInstanceOf(DecodeError)
  })

  it('refuses the whole file when one entry in the list is not an object', () => {
    expect(thrown({ schemaVersion: 1, mappings: [checking(), 7] })).toBeInstanceOf(DecodeError)
  })

  it('allows a null date format', () => {
    const entry = { ...checking(), dateFormat: null }
    expect(importFormatsCodec.decode({ schemaVersion: 1, mappings: [entry] }).known).toEqual([entry])
  })
})
