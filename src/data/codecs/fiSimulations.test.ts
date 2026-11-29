import { describe, expect, it } from 'vitest'
import { openVault } from '../../test/golden/vault'
import { DecodeError } from '../repositories/fileValueRepository'
import { fiSimulationsCodec } from './fiSimulations'

describe('fiSimulationsCodec', () => {
  it('reads a missing file as no simulations', () => {
    expect(fiSimulationsCodec.decode(undefined)).toEqual([])
  })

  it('rejects JSON that is not an array', () => {
    expect(() => fiSimulationsCodec.decode({})).toThrow(DecodeError)
  })

  it('keeps entries as they are, including fields this version does not know', () => {
    const sims = [{ name: 'A', annualExpense: 1, future: { x: 1 } }]
    expect(fiSimulationsCodec.decode(sims)).toEqual(sims)
  })

  it.each(['legacy-v0', 'legacy-v0-unknown-fields'])(
    'decodes then encodes the %s fi-simulations.json to the identical bytes',
    async vault => {
      const text = await openVault(vault).readJSON<unknown>('fi-simulations.json', null)
      const out = JSON.stringify(fiSimulationsCodec.encode(fiSimulationsCodec.decode(text)), null, 2)
      expect(out).toBe(JSON.stringify(text, null, 2))
    },
  )
})
