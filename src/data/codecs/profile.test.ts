import { describe, expect, it } from 'vitest'
import { DecodeError } from '../repositories/fileValueRepository'
import { openVault } from '../../test/golden/vault'
import { EMPTY_PROFILE, profileCodec } from './profile'

describe('profileCodec', () => {
  it('reads a missing file as the empty profile', () => {
    expect(profileCodec.decode(undefined)).toEqual(EMPTY_PROFILE)
  })

  it('keeps unknown fields and an explicit null partner', () => {
    const raw = { name: 'Solo', avatarDataUrl: '', birthday: '1995-01-01', partner: null, future: { a: 1 } }
    expect(profileCodec.decode(raw)).toEqual(raw)
  })

  it('fills the standard fields a partial file lacks', () => {
    expect(profileCodec.decode({ name: 'Jane' })).toEqual({ name: 'Jane', avatarDataUrl: '', birthday: '' })
  })

  it('rejects JSON that is not an object', () => {
    expect(() => profileCodec.decode([])).toThrow(DecodeError)
    expect(() => profileCodec.decode(null)).toThrow(DecodeError)
  })

  it('decodes then encodes a legacy-v0 profile.json to the identical bytes', async () => {
    const text = (await openVault('legacy-v0').readJSON<unknown>('profile.json', null)) as unknown
    const out = JSON.stringify(profileCodec.encode(profileCodec.decode(text)), null, 2)
    expect(out).toBe(JSON.stringify(text, null, 2))
  })
})
