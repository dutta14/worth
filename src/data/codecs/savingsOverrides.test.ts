import { describe, it, expect } from 'vitest'
import { openVault } from '../../test/golden/vault'
import { StorageError } from '../storage/errors'
import type { StoragePort } from '../storage/port'
import { createSavingsOverridesRepository } from '../repositories/tools'
import { savingsOverridesCodec } from './savingsOverrides'

describe('savingsOverridesCodec', () => {
  const decodeKnown = (raw: unknown) => savingsOverridesCodec.decode(raw).known
  const roundTrip = (raw: unknown) => {
    const { known, extra } = savingsOverridesCodec.decode(raw)
    return savingsOverridesCodec.encode(known, extra)
  }

  it('reads a missing file as an empty log', () => {
    expect(decodeKnown(undefined)).toEqual({})
  })

  it('reads every known field per year', () => {
    expect(decodeKnown({ 2025: { grossIncome: 1, taxes: 2, netIncome: 3, savings: 4 } })).toEqual({
      2025: { grossIncome: 1, taxes: 2, netIncome: 3, savings: 4 },
    })
  })

  it('reads only finite numbers and leaves years with no figure out of the value', () => {
    expect(
      decodeKnown({
        2024: { netIncome: '5', savings: null, taxes: true },
        2025: { netIncome: 10, savings: 'x', extra: 9 },
        2026: { netIncome: -3.5 },
        abc: { netIncome: 1 },
        2027: 'nope',
        2028: null,
      }),
    ).toEqual({ 2025: { netIncome: 10 }, 2026: { netIncome: -3.5 } })
  })

  it('writes back what it could not read, and the unknown fields of a year, with the year', () => {
    const raw = {
      '2024': { netIncome: '5', savings: null },
      '2025': { netIncome: 10, savings: 'x', extra: 9 },
      '2027': 'nope',
      abc: { netIncome: 1 },
    }
    const { known, extra } = savingsOverridesCodec.decode(raw)
    expect(savingsOverridesCodec.encode({ ...known, 2025: { netIncome: 11 } }, extra)).toEqual({
      ...raw,
      '2025': { netIncome: 11, savings: 'x', extra: 9 },
    })
  })

  it.each([[null], [[1, 2]], ['text'], [42]])('reads a non-object file as an empty log (%j)', raw => {
    expect(decodeKnown(raw)).toEqual({})
  })

  it('decodes then encodes a legacy-v0 savings-tracker-overrides.json to the identical bytes', async () => {
    const text = await openVault('legacy-v0').readJSON<unknown>('savings-tracker-overrides.json', null)
    expect(JSON.stringify(roundTrip(text), null, 2)).toBe(JSON.stringify(text, null, 2))
  })

  it('writes years under string keys and keeps their order', () => {
    const out = JSON.stringify(
      savingsOverridesCodec.encode({ 2025: { savings: 1 }, 2024: { taxes: 2 } }, undefined),
      null,
      2,
    )
    expect(out).toBe(JSON.stringify({ '2024': { taxes: 2 }, '2025': { savings: 1 } }, null, 2))
  })
})

describe('savings overrides repository', () => {
  it('lets a read error reach the caller instead of reading as an empty log', async () => {
    const storage: StoragePort = {
      capabilities: {
        atomicReplace: false,
        modifiedTime: false,
        contentVersion: false,
        conditionalWrite: false,
        watch: false,
        locking: false,
        caseSensitive: true,
      },
      read: () => Promise.reject(new StorageError('Unavailable', 'disk')),
      write: () => Promise.resolve(),
      delete: () => Promise.resolve(),
      list: () => Promise.resolve([]),
      stat: () => Promise.resolve(null),
    }
    const result = await createSavingsOverridesRepository({ storage, emit: () => undefined }).load()
    expect(result.ok).toBe(false)
  })
})
