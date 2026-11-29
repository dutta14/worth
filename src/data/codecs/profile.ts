import type { Profile } from '../../api/modules/profile'
import { DecodeError } from '../repositories/fileValueRepository'
import type { ValueCodec } from '../repositories/fileValueRepository'

export const EMPTY_PROFILE: Profile = { name: '', avatarDataUrl: '', birthday: '' }

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

/**
 * profile.json is one object. Every field the file holds, including ones this version does not know, survives
 * a round trip. A file that lacks a standard field reads with that field's empty default.
 */
export const profileCodec: ValueCodec<Profile> = {
  decode: raw => {
    if (raw === undefined) return { ...EMPTY_PROFILE }
    if (!isRecord(raw)) throw new DecodeError('profile.json must hold an object')
    return { ...EMPTY_PROFILE, ...raw } as Profile
  },
  encode: value => value,
}
