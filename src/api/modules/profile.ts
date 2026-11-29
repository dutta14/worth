import type { Result } from '../result'
import type { SaveOptions, Snapshot } from '../types'

export interface Profile {
  name: string
  avatarDataUrl: string
  birthday: string
  partner?: {
    name: string
    avatarDataUrl: string
    birthday: string
  } | null
}

export interface ProfileApi {
  /** A missing file reads as the default `{ name: '', avatarDataUrl: '', birthday: '' }`. */
  get(): Promise<Result<Snapshot<Profile>>>
  /** Merges the patch, then writes the whole object. */
  update(patch: Partial<Profile>, opts?: SaveOptions): Promise<Result<Snapshot<Profile>>>
}
