import type { Balance } from '../../api/modules/balances'
import type { ValueStore } from './store'

export type BalancesStore = ValueStore<readonly Balance[]>
