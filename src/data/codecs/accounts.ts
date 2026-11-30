import type { Account } from '../../api/modules/accounts'
import { DecodeError } from '../repositories/fileValueRepository'
import type { ValueCodec } from '../repositories/fileValueRepository'
import { joinList, keysOf, splitList } from './extra'
import type { ListExtra } from './extra'

const KNOWN = keysOf<Account>({
  id: true,
  name: true,
  type: true,
  owner: true,
  status: true,
  goalType: true,
  nature: true,
  allocation: true,
  institution: true,
  group: true,
  linkedAccountId: true,
})

/**
 * accounts.json is a bare array. Ids, including `linkedAccountId`, are integers on disk and stay integers in the
 * API (M2 kept entity ids as numbers so the re-exported UI types are identical), so no id conversion happens here.
 * Fields of an account this version does not know are kept aside (by account id) and written back with it.
 */
export const accountsCodec: ValueCodec<readonly Account[], ListExtra | undefined> = {
  decode: raw => {
    if (raw === undefined) return { known: [], extra: undefined }
    if (!Array.isArray(raw)) throw new DecodeError('accounts.json must hold an array')
    return splitList<Account>(raw, KNOWN)
  },
  encode: (value, extra) => joinList(value, extra),
}
