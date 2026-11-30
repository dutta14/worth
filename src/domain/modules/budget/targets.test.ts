import { describe, it, expect } from 'vitest'
import { emptyTargetsFile, normalizeTargetsFile } from './targets'
import type { GroupTargetRecord } from '../../../api/modules/budget'

type MonthKey = string

const flat = (monthly: number): GroupTargetRecord => ({ history: [{ from: null, monthly }] })

describe('emptyTargetsFile', () => {
  it('is version 1 with no groups', () => {
    expect(emptyTargetsFile()).toEqual({ version: 1, groups: {} })
  })
})

describe('normalizeTargetsFile', () => {
  it.each([[undefined], [null], ['x'], [42], [[]], [{}], [{ version: 1 }], [{ version: 1, groups: [] }]])(
    'returns null (unreadable) for %j',
    raw => {
      expect(normalizeTargetsFile(raw)).toBeNull()
    },
  )

  it.each([[2], [99], [0], ['1'], [null]])('returns null for version %j', version => {
    expect(normalizeTargetsFile({ version, groups: {} })).toBeNull()
  })

  it('accepts a missing version as version 1', () => {
    expect(normalizeTargetsFile({ groups: {} })).toEqual({ version: 1, groups: {} })
  })

  it('keeps a valid file unchanged', () => {
    const file = {
      version: 1,
      groups: {
        dining: {
          label: 'Dining',
          history: [
            { from: null, monthly: 500 },
            { from: '2026-11', monthly: 600 },
          ],
        },
        travel: {
          history: [
            { from: null, monthly: 300 },
            { from: '2026-09', monthly: null },
          ],
        },
      },
    }
    expect(normalizeTargetsFile(file)).toEqual(file)
  })

  it('drops groups whose record or history is malformed', () => {
    const result = normalizeTargetsFile({
      version: 1,
      groups: {
        ok: flat(10),
        notAnObject: 5,
        noHistory: { label: 'x' },
        historyNotArray: { history: {} },
        emptyHistory: { history: [] },
        allBad: { history: [{ from: 'nope', monthly: 1 }] },
      },
    })
    expect(Object.keys(result!.groups)).toEqual(['ok'])
  })

  it('drops bad entries and keeps the good ones', () => {
    const result = normalizeTargetsFile({
      version: 1,
      groups: {
        g: {
          history: [
            { from: null, monthly: 100 },
            { from: '2026-13', monthly: 1 },
            { from: '2026-1', monthly: 1 },
            { from: 202611, monthly: 1 },
            { from: '2026-02', monthly: -1 },
            { from: '2026-03', monthly: '5' },
            { from: '2026-04', monthly: Infinity },
            { from: '2026-05', monthly: 10_000_000 },
            { from: '2026-06' },
            'junk',
            null,
            { from: '2026-07', monthly: 200 },
          ],
        },
      },
    })
    expect(result!.groups.g.history).toEqual([
      { from: null, monthly: 100 },
      { from: '2026-07', monthly: 200 },
    ])
  })

  it('sorts entries ascending with the null entry first', () => {
    const result = normalizeTargetsFile({
      version: 1,
      groups: {
        g: {
          history: [
            { from: '2026-09', monthly: 3 },
            { from: null, monthly: 1 },
            { from: '2026-03', monthly: 2 },
          ],
        },
      },
    })
    expect(result!.groups.g.history.map(e => e.from)).toEqual([null, '2026-03', '2026-09'])
  })

  it('keeps dated entries in order whether they arrive ascending or descending', () => {
    const history = (froms: MonthKey[]) => froms.map((from, i) => ({ from, monthly: i }))
    const sorted = (froms: MonthKey[]) =>
      normalizeTargetsFile({ version: 1, groups: { g: { history: history(froms) } } })!.groups.g.history.map(
        e => e.from,
      )
    expect(sorted(['2026-01', '2026-03', '2026-09'])).toEqual(['2026-01', '2026-03', '2026-09'])
    expect(sorted(['2026-09', '2026-03', '2026-01'])).toEqual(['2026-01', '2026-03', '2026-09'])
  })

  it('lets the last entry win when a from value is duplicated', () => {
    const result = normalizeTargetsFile({
      version: 1,
      groups: {
        g: {
          history: [
            { from: null, monthly: 1 },
            { from: '2026-03', monthly: 2 },
            { from: null, monthly: 9 },
            { from: '2026-03', monthly: 4 },
          ],
        },
      },
    })
    expect(result!.groups.g.history).toEqual([
      { from: null, monthly: 9 },
      { from: '2026-03', monthly: 4 },
    ])
  })

  it('rounds amounts to cents', () => {
    const result = normalizeTargetsFile({ version: 1, groups: { g: { history: [{ from: null, monthly: 10.004 }] } } })
    expect(result!.groups.g.history[0].monthly).toBe(10)
  })

  it('ignores a non-string label', () => {
    const result = normalizeTargetsFile({
      version: 1,
      groups: { g: { label: 5, history: [{ from: null, monthly: 1 }] } },
    })
    expect(result!.groups.g).toEqual({ history: [{ from: null, monthly: 1 }] })
  })

  it('keeps a group id of __proto__ as an own key without touching the prototype', () => {
    const raw = JSON.parse('{"version":1,"groups":{"__proto__":{"history":[{"from":null,"monthly":1}]}}}')
    const result = normalizeTargetsFile(raw)!
    expect(Object.keys(result.groups)).toEqual(['__proto__'])
    expect(Object.getPrototypeOf(result.groups)).toBe(Object.prototype)
  })

  it('does not mutate its input', () => {
    const raw = {
      version: 1,
      groups: {
        g: {
          history: [
            { from: '2026-09', monthly: 3 },
            { from: null, monthly: 1 },
          ],
        },
      },
    }
    const copy = structuredClone(raw)
    normalizeTargetsFile(raw)
    expect(raw).toEqual(copy)
  })
})
