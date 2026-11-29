import type { FISim } from '../../api/modules/tools'
import { DecodeError } from '../repositories/fileValueRepository'
import type { ValueCodec } from '../repositories/fileValueRepository'

/**
 * fi-simulations.json is an array of saved simulations. Entries pass through untouched: older files lack
 * the newer fields and any unknown field must survive a round trip.
 */
export const fiSimulationsCodec: ValueCodec<readonly FISim[]> = {
  decode: raw => {
    if (raw === undefined) return []
    if (!Array.isArray(raw)) throw new DecodeError('fi-simulations.json must hold an array')
    return raw as FISim[]
  },
  encode: value => value,
}
