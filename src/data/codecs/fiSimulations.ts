import type { FISim } from '../../api/modules/tools'
import { DecodeError } from '../repositories/fileValueRepository'
import type { ValueCodec } from '../repositories/fileValueRepository'
import { joinList, keysOf, splitList } from './extra'
import type { ListExtra } from './extra'

const KNOWN = keysOf<FISim>({
  name: true,
  annualExpense: true,
  inflationRate: true,
  growthRate: true,
  postBoundaryGrowth: true,
  boundaryYear: true,
  lastYear: true,
  retireYear: true,
  primary401kYear: true,
  partner401kYear: true,
  includeGwLiquid: true,
  corpusNeeded: true,
  gap: true,
})

/**
 * fi-simulations.json is an array of saved simulations, which have no id: a simulation is identified by its name.
 * Older files lack the newer fields; fields this version does not know are kept aside (by name).
 */
export const fiSimulationsCodec: ValueCodec<readonly FISim[], ListExtra | undefined> = {
  decode: raw => {
    if (raw === undefined) return { known: [], extra: undefined }
    if (!Array.isArray(raw)) throw new DecodeError('fi-simulations.json must hold an array')
    return splitList<FISim>(raw, KNOWN, 'name')
  },
  encode: (value, extra) => joinList(value, extra, 'name'),
}
