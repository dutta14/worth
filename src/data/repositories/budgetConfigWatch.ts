import type { ChangeEvent } from '../../api/events'
import { PATHS } from '../format/paths'
import type { StoragePort } from '../storage/port'

/**
 * Reports a write of the category config file that this API did not make (another tab, an editor, the end-to-end
 * specs) as an external change of the budget config and of the transactions, even when the bytes are the same: the
 * Budget page has always re-read the months too when the config file was touched, because the config names the years
 * the months live in. The budget repository's own watch stays quiet for a rewrite that changes nothing.
 */
export const watchBudgetConfigFile = (
  storage: Pick<StoragePort, 'watch'>,
  emit: (event: ChangeEvent) => void,
): (() => void) => {
  let count = 0
  return (
    storage.watch?.(PATHS.budgetCategories, () => {
      const revision = `config-${++count}`
      emit({ module: 'budget', scope: 'categories', cause: 'external', revision })
      emit({ module: 'transactions', cause: 'external', revision })
    }) ?? (() => undefined)
  )
}
