import { describe, expect, it } from 'vitest'
import type { CategoryRule } from '../../api/modules/budget'
import { DecodeError, VersionError } from '../repositories/fileValueRepository'
import { categoryRulesCodec } from './categoryRules'

const rule: CategoryRule = {
  id: 'r_01',
  match: { field: 'description', type: 'contains', value: 'STARBUCKS' },
  category: 'Dining',
  enabled: true,
}

const thrown = (raw: unknown): unknown => {
  try {
    categoryRulesCodec.decode(raw)
  } catch (error) {
    return error
  }
  return null
}

describe('categoryRulesCodec', () => {
  it('reads what this version writes', () => {
    expect(categoryRulesCodec.decode({ schemaVersion: 1, rules: [rule] }).known).toEqual([rule])
  })

  it('writes the ordered list under schemaVersion 1', () => {
    expect(categoryRulesCodec.encode([rule], undefined)).toEqual({ schemaVersion: 1, rules: [rule] })
  })

  it('reads a missing file as no rules', () => {
    expect(categoryRulesCodec.decode(undefined).known).toEqual([])
  })

  it('keeps the extra keys of a rule, of a type this version does not know, aside and writes them back with it', () => {
    const future = {
      id: 'r_02',
      match: { field: 'amount', type: 'between', value: [1, 2] },
      category: 'Gas',
      enabled: true,
      note: 'x',
    }
    const raw = { schemaVersion: 1, topNote: 1, rules: [future] }
    const { known, extra } = categoryRulesCodec.decode(raw)
    expect(known).toEqual([{ id: 'r_02', match: future.match, category: 'Gas', enabled: true }])
    expect(JSON.stringify(categoryRulesCodec.encode(known, extra))).toBe(JSON.stringify(raw))
  })

  it('reports a newer schema version as a version error and everything else unusable as corrupt', () => {
    expect(thrown({ schemaVersion: 2, rules: [] })).toBeInstanceOf(VersionError)
    for (const raw of [null, [], { schemaVersion: 1 }, { schemaVersion: 0, rules: [] }]) {
      expect(thrown(raw)).toBeInstanceOf(DecodeError)
      expect(thrown(raw)).not.toBeInstanceOf(VersionError)
    }
  })

  it.each([
    ['not an object', 'x'],
    ['no match', { id: 'a', category: 'C', enabled: true }],
    [
      'empty id',
      { id: '', match: { field: 'description', type: 'contains', value: 'ab' }, category: 'C', enabled: true },
    ],
    [
      'bad category',
      { id: 'a', match: { field: 'description', type: 'contains', value: 'ab' }, category: 1, enabled: true },
    ],
    [
      'bad enabled',
      { id: 'a', match: { field: 'description', type: 'contains', value: 'ab' }, category: 'C', enabled: 'yes' },
    ],
    ['bad field', { id: 'a', match: { field: 1, type: 'contains', value: 'ab' }, category: 'C', enabled: true }],
    [
      'contains without a text value',
      { id: 'a', match: { field: 'description', type: 'contains', value: 4 }, category: 'C', enabled: true },
    ],
  ])('treats the whole file as corrupt when a rule is invalid: %s', (_, bad) => {
    expect(thrown({ schemaVersion: 1, rules: [rule, bad] })).toBeInstanceOf(DecodeError)
  })
})
