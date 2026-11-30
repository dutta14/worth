import type { CustomRatio } from '../../api/modules/tools'
import { DecodeError } from '../repositories/fileValueRepository'
import type { ValueCodec } from '../repositories/fileValueRepository'
import { joinList, keysOf, splitList } from './extra'
import type { ListExtra } from './extra'

const KNOWN = keysOf<CustomRatio>({ id: true, name: true, scope: true, groups: true, goals: true })

/** allocation.json is an array of custom ratios. Fields of a ratio this version does not know are kept aside (by id). */
export const allocationRatiosCodec: ValueCodec<readonly CustomRatio[], ListExtra | undefined> = {
  decode: raw => {
    if (raw === undefined) return { known: [], extra: undefined }
    if (!Array.isArray(raw)) throw new DecodeError('allocation.json must hold an array')
    return splitList<CustomRatio>(raw, KNOWN)
  },
  encode: (value, extra) => joinList(value, extra),
}
