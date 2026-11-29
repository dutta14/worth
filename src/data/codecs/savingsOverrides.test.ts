import { describe, it, expect } from 'vitest'
import { openVault } from '../../test/golden/vault'
import { StorageError } from '../storage/errors'
import type { StoragePort } from '../storage/port'
import { createSavingsOverridesRepository } from '../repositories/tools'
import { savingsOverridesCodec } from './savingsOverrides'

describe('savingsOverridesCodec', () => {
  it('reads a missing file as an empty log', () => {
    expect(savingsOverridesCodec.decode(undefined)).toEqual({})
  })

  it('reads every known field per year', () => {
    expect(savingsOverridesCodec.decode({ 2025: { grossIncome: 1, taxes: 2, netIncome: 3, savings: 4 } })).toEqual({
      2025: { grossIncome: 1, taxes: 2, netIncome: 3, savings: 4 },
    })
  })

  it('keeps only finite numbers and drops years left with no fields', () => {
    expect(
      savingsOverridesCodec.decode({
        2024: { netIncome: '5', savings: null, taxes: true },
        2025: { netIncome: 10, savings: 'x', extra: 9 },
        2026: { netIncome: -3.5 },
        abc: { netIncome: 1 },
        2027: 'nope',
        2028: null,
      }),
    ).toEqual({ 2025: { netIncome: 10 }, 2026: { netIncome: -3.5 } })
  })

  it.each([[null], [[1, 2]], ['text'], [42]])('reads a non-object file as an empty log (%j)', raw => {
    expect(savingsOverridesCodec.decode(raw)).toEqual({})
  })

  it('decodes then encodes a legacy-v0 savings-tracker-overrides.json to the identical bytes', async () => {
    const text = await openVault('legacy-v0').readJSON<unknown>('savings-tracker-overrides.json', null)
    const out = JSON.stringify(savingsOverridesCodec.encode(savingsOverridesCodec.decode(text)), null, 2)
    expect(out).toBe(JSON.stringify(text, null, 2))
  })

  it('writes years under string keys and keeps their order', () => {
    const out = JSON.stringify(savingsOverridesCodec.encode({ 2025: { savings: 1 }, 2024: { taxes: 2 } }), null, 2)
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
