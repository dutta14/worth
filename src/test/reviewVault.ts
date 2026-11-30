import type { Account } from '../api/modules/accounts'
import type { Balance } from '../api/modules/balances'
import type { FinancialGoal, GwGoal } from '../api/modules/goals'
import { compose } from '../app/compose'
import { systemClock } from '../platform/clock'
import { createIdGenerator } from '../platform/idGenerator'
import { createPreferenceStore } from '../platform/preferenceStore'
import type { FileStore } from '../data/storage/fileStore'

interface ReviewVault {
  accounts?: Account[]
  balances?: readonly Balance[]
  goals?: FinancialGoal[]
  gwGoals?: GwGoal[]
  birthday?: string
}

/** Writes the data the annual review reads from the API (not from a context) into the store through the Domain API. */
export const seedReviewVault = async (store: FileStore, vault: ReviewVault): Promise<void> => {
  const api = compose({
    fileStore: store,
    clock: systemClock,
    ids: createIdGenerator(systemClock),
    prefs: createPreferenceStore(),
  })
  const results = [
    await api.accounts.replace(vault.accounts ?? []),
    await api.balances.replace(vault.balances ?? []),
    await api.goals.importAll({ financialGoals: vault.goals ?? [], gwGoals: vault.gwGoals ?? [] }),
    await api.profile.update({ birthday: vault.birthday ?? '1990-01' }),
  ]
  for (const result of results) if (!result.ok) throw new Error(result.error.message)
}
