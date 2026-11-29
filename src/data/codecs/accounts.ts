import type { Account } from '../../api/modules/accounts'
import { DecodeError } from '../repositories/fileValueRepository'
import type { ValueCodec } from '../repositories/fileValueRepository'

/**
 * accounts.json is a bare array. Ids, including `linkedAccountId`, are integers on disk and stay integers in the
 * API (M2 kept entity ids as numbers so the re-exported UI types are identical), so no id conversion happens here.
 * Entries pass through untouched so fields this version does not know survive a round trip.
 */
export const accountsCodec: ValueCodec<readonly Account[]> = {
  decode: raw => {
    if (raw === undefined) return []
    if (!Array.isArray(raw)) throw new DecodeError('accounts.json must hold an array')
    return raw as Account[]
  },
  encode: value => value,
}
