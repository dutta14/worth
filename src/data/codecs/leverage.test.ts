import { describe, expect, it } from 'vitest'
import { openVault } from '../../test/golden/vault'
import { DecodeError } from '../repositories/fileValueRepository'
import { EMPTY_LEVERAGE_SETTINGS, leverageCodec } from './leverage'

describe('leverageCodec', () => {
  it('reads a missing file as the default settings', () => {
    expect(leverageCodec.decode(undefined).known).toEqual(EMPTY_LEVERAGE_SETTINGS)
  })

  it.each([[[]], ['text'], [3]])('rejects JSON that is not an object (%j)', raw => {
    expect(() => leverageCodec.decode(raw)).toThrow(DecodeError)
  })

  it('lays a partial file over the defaults and keeps a field it does not know aside', () => {
    const { known, extra } = leverageCodec.decode({ target: '5', future: 1 })
    expect(known).toEqual({ ...EMPTY_LEVERAGE_SETTINGS, target: '5' })
    expect(leverageCodec.encode({ ...known, target: '6' }, extra)).toMatchObject({ target: '6', future: 1 })
  })

  it.each(['legacy-v0', 'legacy-v0-unknown-fields'])(
    'decodes then encodes the %s leverage.json to the identical bytes',
    async vault => {
      const text = await openVault(vault).readJSON<unknown>('leverage.json', null)
      const { known, extra } = leverageCodec.decode(text)
      expect(JSON.stringify(leverageCodec.encode(known, extra), null, 2)).toBe(JSON.stringify(text, null, 2))
    },
  )
})
