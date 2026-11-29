import type { Account } from '../../api/modules/accounts'
import type { ValueStore } from './store'

export type AccountsStore = ValueStore<readonly Account[]>
