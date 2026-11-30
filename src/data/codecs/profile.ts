import type { Profile } from '../../api/modules/profile'
import { DecodeError } from '../repositories/fileValueRepository'
import type { ValueCodec } from '../repositories/fileValueRepository'
import { isRecord, joinRecord, keysOf, splitRecord } from './extra'
import type { RecordExtra } from './extra'

export const EMPTY_PROFILE: Profile = { name: '', avatarDataUrl: '', birthday: '' }

const KNOWN = keysOf<Profile>({ name: true, avatarDataUrl: true, birthday: true, partner: true })

/**
 * profile.json is one object. A field this version does not know is kept aside and written back with the file. A
 * file that lacks a standard field reads with that field's empty default.
 */
export const profileCodec: ValueCodec<Profile, RecordExtra | undefined> = {
  decode: raw => {
    if (raw === undefined) return { known: { ...EMPTY_PROFILE }, extra: undefined }
    if (!isRecord(raw)) throw new DecodeError('profile.json must hold an object')
    const split = splitRecord<Partial<Profile>>(raw, KNOWN)
    return { known: { ...EMPTY_PROFILE, ...split.known }, extra: split.extra }
  },
  encode: (value, extra) => joinRecord(value, extra),
}
