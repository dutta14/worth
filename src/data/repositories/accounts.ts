import type { ChangeEvent } from '../../api/events'
import type { Account } from '../../api/modules/accounts'
import { accountsCodec } from '../codecs/accounts'
import { PATHS } from '../format/paths'
import type { StoragePort } from '../storage/port'
import { createFileValueRepository } from './fileValueRepository'

export const createAccountsRepository = (deps: { storage: StoragePort; emit: (e: ChangeEvent) => void }) =>
  createFileValueRepository<readonly Account[]>({
    module: 'accounts',
    path: PATHS.accounts,
    codec: accountsCodec,
    ...deps,
  })
