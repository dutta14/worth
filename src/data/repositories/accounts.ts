import type { ChangeEvent } from '../../api/events'
import { accountsCodec } from '../codecs/accounts'
import { PATHS } from '../format/paths'
import type { StoragePort } from '../storage/port'
import { createFileValueRepository } from './fileValueRepository'

export const createAccountsRepository = (deps: { storage: StoragePort; emit: (e: ChangeEvent) => void }) =>
  createFileValueRepository({
    module: 'accounts',
    path: PATHS.accounts,
    codec: accountsCodec,
    ...deps,
  })
