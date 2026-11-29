import { describe, expect, it } from 'vitest'
import { openVault } from '../../test/golden/vault'
import { DecodeError } from '../repositories/fileValueRepository'
import { EMPTY_LEVERAGE_SETTINGS, leverageCodec } from './leverage'

describe('leverageCodec', () => {
  it('reads a missing file as the default settings', () => {
    expect(leverageCodec.decode(undefined)).toEqual(EMPTY_LEVERAGE_SETTINGS)
  })

  it.each([[[]], ['text'], [3]])('rejects JSON that is not an object (%j)', raw => {
    expect(() => leverageCodec.decode(raw)).toThrow(DecodeError)
  })

  it('lays a partial file over the defaults and keeps fields it does not know', () => {
    const out = leverageCodec.decode({ target: '5', future: 1 })
    expect(out).toEqual({ ...EMPTY_LEVERAGE_SETTINGS, target: '5', future: 1 })
  })

  it.each(['legacy-v0', 'legacy-v0-unknown-fields'])(
    'decodes then encodes the %s leverage.json to the identical bytes',
    async vault => {
      const text = await openVault(vault).readJSON<unknown>('leverage.json', null)
      const out = JSON.stringify(leverageCodec.encode(leverageCodec.decode(text)), null, 2)
      expect(out).toBe(JSON.stringify(text, null, 2))
    },
  )
})
