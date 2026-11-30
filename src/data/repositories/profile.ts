import type { ChangeEvent } from '../../api/events'
import { profileCodec } from '../codecs/profile'
import { PATHS } from '../format/paths'
import type { StoragePort } from '../storage/port'
import { createFileValueRepository } from './fileValueRepository'

export const createProfileRepository = (deps: { storage: StoragePort; emit: (e: ChangeEvent) => void }) =>
  createFileValueRepository({ module: 'profile', path: PATHS.profile, codec: profileCodec, ...deps })
