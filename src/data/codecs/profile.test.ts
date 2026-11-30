import { describe, expect, it } from 'vitest'
import { DecodeError } from '../repositories/fileValueRepository'
import { openVault } from '../../test/golden/vault'
import { EMPTY_PROFILE, profileCodec } from './profile'

describe('profileCodec', () => {
  const roundTrip = (raw: unknown) => {
    const { known, extra } = profileCodec.decode(raw)
    return profileCodec.encode(known, extra)
  }

  it('reads a missing file as the empty profile', () => {
    expect(profileCodec.decode(undefined).known).toEqual(EMPTY_PROFILE)
  })

  it('keeps an explicit null partner, and writes unknown fields back in their place', () => {
    const raw = { name: 'Solo', avatarDataUrl: '', birthday: '1995-01-01', partner: null, future: { a: 1 } }
    const { known, extra } = profileCodec.decode(raw)
    expect(known).toEqual({ name: 'Solo', avatarDataUrl: '', birthday: '1995-01-01', partner: null })
    expect(JSON.stringify(profileCodec.encode(known, extra))).toBe(JSON.stringify(raw))
  })

  it('keeps an unknown field through an edit of a known one', () => {
    const { known, extra } = profileCodec.decode({ name: 'Jane', future: [1] })
    expect(profileCodec.encode({ ...known, name: 'Janet' }, extra)).toEqual({
      name: 'Janet',
      avatarDataUrl: '',
      birthday: '',
      future: [1],
    })
  })

  it('fills the standard fields a partial file lacks', () => {
    expect(profileCodec.decode({ name: 'Jane' }).known).toEqual({ name: 'Jane', avatarDataUrl: '', birthday: '' })
  })

  it('rejects JSON that is not an object', () => {
    expect(() => profileCodec.decode([])).toThrow(DecodeError)
    expect(() => profileCodec.decode(null)).toThrow(DecodeError)
  })

  it('decodes then encodes a legacy-v0 profile.json to the identical bytes', async () => {
    const text = (await openVault('legacy-v0').readJSON<unknown>('profile.json', null)) as unknown
    expect(JSON.stringify(roundTrip(text), null, 2)).toBe(JSON.stringify(text, null, 2))
  })
})
