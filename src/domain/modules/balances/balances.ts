import type { Balance, BalancesApi } from '../../../api/modules/balances'
import type { Result } from '../../../api/result'
import type { Snapshot } from '../../../api/types'
import type { BalancesStore } from '../../ports/balancesStore'

/**
 * list answers the stored order (years ascending, rows as written): re-saving a list must give back the same files
 * byte for byte, and the stored order is not (month, accountId) in existing vaults.
 * Replaces run one after another, so two quick edits never write in the wrong order.
 */
export const createBalancesApi = (store: BalancesStore): BalancesApi => {
  let queue: Promise<unknown> = Promise.resolve()

  return {
    list: () => store.load(),
    replace: (entries, opts) => {
      const run = queue.then((): Promise<Result<Snapshot<readonly Balance[]>>> => store.save(entries, opts))
      queue = run.catch(() => undefined)
      return run
    },
  }
}
