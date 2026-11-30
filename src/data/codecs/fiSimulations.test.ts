import { describe, expect, it } from 'vitest'
import { openVault } from '../../test/golden/vault'
import { DecodeError } from '../repositories/fileValueRepository'
import { fiSimulationsCodec } from './fiSimulations'

describe('fiSimulationsCodec', () => {
  it('reads a missing file as no simulations', () => {
    expect(fiSimulationsCodec.decode(undefined).known).toEqual([])
  })

  it('rejects JSON that is not an array', () => {
    expect(() => fiSimulationsCodec.decode({})).toThrow(DecodeError)
  })

  it('keeps fields this version does not know aside, by simulation name, and writes them back', () => {
    const sims = [
      { name: 'A', annualExpense: 1, future: { x: 1 } },
      { name: 'B', annualExpense: 2 },
    ]
    const { known, extra } = fiSimulationsCodec.decode(sims)
    expect(known).toEqual([
      { name: 'A', annualExpense: 1 },
      { name: 'B', annualExpense: 2 },
    ])
    expect(fiSimulationsCodec.encode([known[1], known[0]], extra)).toEqual([sims[1], sims[0]])
  })

  it.each(['legacy-v0', 'legacy-v0-unknown-fields'])(
    'decodes then encodes the %s fi-simulations.json to the identical bytes',
    async vault => {
      const text = await openVault(vault).readJSON<unknown>('fi-simulations.json', null)
      const { known, extra } = fiSimulationsCodec.decode(text)
      expect(JSON.stringify(fiSimulationsCodec.encode(known, extra), null, 2)).toBe(JSON.stringify(text, null, 2))
    },
  )
})
