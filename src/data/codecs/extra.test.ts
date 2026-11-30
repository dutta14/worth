import { describe, expect, it } from 'vitest'
import { joinList, joinMap, joinRecord, keysOf, splitList, splitMap, splitRecord } from './extra'

interface Item {
  id: number
  name: string
}
const KNOWN = keysOf<Item>({ id: true, name: true })

describe('splitRecord and joinRecord', () => {
  it('reports no extra for a record holding only known keys', () => {
    expect(splitRecord({ id: 1, name: 'a' }, KNOWN)).toEqual({ known: { id: 1, name: 'a' }, extra: undefined })
  })

  it('writes a record back with its keys in the order the file had', () => {
    const raw = { z: 1, name: 'a', id: 1, a: 2 }
    const { known, extra } = splitRecord<Item>(raw, KNOWN)
    expect(Object.keys(joinRecord(known, extra))).toEqual(['z', 'name', 'id', 'a'])
  })

  it('lets a known key win over an extra of the same name and puts a key added by the edit last', () => {
    const { extra } = splitRecord<Item>({ id: 1, future: 1 }, KNOWN)
    expect(joinRecord({ id: 2, name: 'new' }, extra)).toEqual({ id: 2, future: 1, name: 'new' })
    expect(Object.keys(joinRecord({ id: 2, name: 'new' }, extra))).toEqual(['id', 'future', 'name'])
  })

  it('keeps a known key the edit removed removed', () => {
    const { extra } = splitRecord<Item>({ id: 1, name: 'a', future: 1 }, KNOWN)
    expect(joinRecord({ id: 1 }, extra)).toEqual({ id: 1, future: 1 })
  })
})

describe('splitList and joinList', () => {
  it('finds the extra of a record again by id after the list is reordered, edited or shortened', () => {
    const { known, extra } = splitList<Item>(
      [
        { id: 1, name: 'a', future: 'x' },
        { id: 2, name: 'b' },
        { id: 3, name: 'c', other: 'y' },
      ],
      KNOWN,
    )
    expect(joinList([known[2], { ...known[0], name: 'a2' }], extra)).toEqual([
      { id: 3, name: 'c', other: 'y' },
      { id: 1, name: 'a2', future: 'x' },
    ])
  })

  it('does not give the extra of one record to a new record', () => {
    const { extra } = splitList<Item>([{ id: 1, name: 'a', future: 'x' }], KNOWN)
    expect(joinList([{ id: 9, name: 'new' }], extra)).toEqual([{ id: 9, name: 'new' }])
  })

  it('does not mistake the string "1" for the number 1', () => {
    const { extra } = splitList<Item>([{ id: 1, name: 'a', future: 'x' }], KNOWN)
    expect(joinList([{ id: '1', name: 'a' }], extra)).toEqual([{ id: '1', name: 'a' }])
  })

  it('matches records that have no id by position and passes non-records through', () => {
    const { known, extra } = splitList<unknown>([{ name: 'a', future: 1 }, 7, null], KNOWN)
    expect(joinList(known, extra)).toEqual([{ name: 'a', future: 1 }, 7, null])
  })

  it('uses the id key it is given', () => {
    const { known, extra } = splitList<{ name: string }>([{ name: 'A', future: 1 }], new Set(['name']), 'name')
    expect(joinList(known, extra, 'name')).toEqual([{ name: 'A', future: 1 }])
  })

  it('gives each of two records with the same id its own extra, once', () => {
    const { known, extra } = splitList<Item>(
      [
        { id: 1, name: 'a', f: 1 },
        { id: 1, name: 'b', f: 2 },
      ],
      KNOWN,
    )
    expect(joinList(known, extra)).toEqual([
      { id: 1, name: 'a', f: 1 },
      { id: 1, name: 'b', f: 2 },
    ])
  })

  it('returns a copy of the list when there is nothing to put back', () => {
    const list = [{ id: 1, name: 'a' }]
    expect(joinList(list, undefined)).toEqual(list)
    expect(joinList(list, undefined)).not.toBe(list)
  })
})

describe('splitMap and joinMap', () => {
  it('puts the extra of each entry back under its key and keeps an entry that is not a record', () => {
    const { known, extra } = splitMap<Item>({ a: { id: 1, name: 'x', future: 1 }, b: 'junk' }, KNOWN)
    expect(known).toEqual({ a: { id: 1, name: 'x' }, b: 'junk' })
    expect(joinMap({ a: { id: 1, name: 'y' }, b: 'junk' }, extra)).toEqual({
      a: { id: 1, name: 'y', future: 1 },
      b: 'junk',
    })
  })

  it('returns the entries as they are when there is no extra', () => {
    const entries = { a: { id: 1 } }
    expect(joinMap(entries, undefined)).toBe(entries)
  })
})
