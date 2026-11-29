import type { Account, AccountsApi } from '../../../api/modules/accounts'
import { err } from '../../../api/result'
import type { Result } from '../../../api/result'
import type { Snapshot } from '../../../api/types'
import type { AccountsStore } from '../../ports/accountsStore'

const TYPES = ['retirement', 'non-retirement', 'liquid', 'illiquid']
const OWNERS = ['primary', 'partner', 'joint']
const STATUSES = ['active', 'inactive']
const GOAL_TYPES = ['fi', 'gw']
const NATURES = ['asset', 'liability']
const ALLOCATIONS = ['cash', 'us-stock', 'intl-stock', 'bonds', 'real-estate', 'others', 'debt']

const checkEnum = (account: Account, field: keyof Account, allowed: string[], optional = false): string | null => {
  const value = account[field]
  if (optional && value === undefined) return null
  return allowed.includes(value as string) ? null : `Account "${account.name}" has an invalid ${field}`
}

/**
 * The first problem with the list, or null. Names may repeat: the UI never forbade it and existing vaults rely on it.
 * `nature` and `allocation` may be absent because the UI has always read a missing value as asset / the default for
 * the nature; refusing to save a vault that holds such an account would be a regression.
 */
export const validateAccounts = (accounts: readonly Account[]): string | null => {
  for (const account of accounts) {
    if (typeof account.name !== 'string' || account.name.trim() === '') return 'An account needs a name'
    const problem =
      checkEnum(account, 'type', TYPES) ??
      checkEnum(account, 'owner', OWNERS) ??
      checkEnum(account, 'status', STATUSES) ??
      checkEnum(account, 'goalType', GOAL_TYPES) ??
      checkEnum(account, 'nature', NATURES, true) ??
      checkEnum(account, 'allocation', ALLOCATIONS, true)
    if (problem) return problem
  }
  return null
}

/** The next free id is the largest existing one plus one, or 1 for an empty list. */
export const nextAccountId = (accounts: readonly Account[]): number =>
  accounts.length === 0 ? 1 : Math.max(...accounts.map(a => a.id)) + 1

/** Replaces run one after another, so two quick edits never write in the wrong order. */
export const createAccountsApi = (store: AccountsStore): AccountsApi => {
  let queue: Promise<unknown> = Promise.resolve()

  return {
    list: () => store.load(),
    replace: (accounts, opts) => {
      const problem = validateAccounts(accounts)
      if (problem !== null) return Promise.resolve(err('Validation', problem, 'accounts'))
      const run = queue.then((): Promise<Result<Snapshot<readonly Account[]>>> => store.save(accounts, opts))
      queue = run.catch(() => undefined)
      return run
    },
    nextId: nextAccountId,
  }
}
