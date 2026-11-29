import { describe, it, expect } from 'vitest'
import { makeDefaultRatio } from './utils'

describe('makeDefaultRatio', () => {
  it('returns a ratio with the given id, name, and two groups', () => {
    const r = makeDefaultRatio('abc')
    expect(r.id).toBe('abc')
    expect(r.name).toBe('New Ratio')
    expect(r.scope).toBe('total')
    expect(r.groups).toHaveLength(2)
    expect(r.groups[0].label).toBe('Group A')
    expect(r.groups[1].label).toBe('Group B')
    expect(r.groups[0].classes).toEqual([])
    expect(r.groups[1].classes).toEqual([])
  })

  it('does not share group arrays between calls', () => {
    const a = makeDefaultRatio('a')
    const b = makeDefaultRatio('b')
    expect(a.groups).not.toBe(b.groups)
    expect(a.groups[0].classes).not.toBe(b.groups[0].classes)
  })
})
