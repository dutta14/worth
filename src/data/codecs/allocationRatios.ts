import type { CustomRatio } from '../../api/modules/tools'
import { DecodeError } from '../repositories/fileValueRepository'
import type { ValueCodec } from '../repositories/fileValueRepository'

/** allocation.json is an array of custom ratios. Entries pass through untouched so unknown fields survive. */
export const allocationRatiosCodec: ValueCodec<readonly CustomRatio[]> = {
  decode: raw => {
    if (raw === undefined) return []
    if (!Array.isArray(raw)) throw new DecodeError('allocation.json must hold an array')
    return raw as CustomRatio[]
  },
  encode: value => value,
}
