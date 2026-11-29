import type { GoalsApi } from '../../../api/modules/goals'
import type { Clock } from '../../ports/clock'
import type { GoalsStore } from '../../ports/goalsStore'
import type { IdGenerator } from '../../ports/idGenerator'

/**
 * Reads migrate legacy field names, and every write goes through savePart, which keeps the other half of the file.
 * importAll saves the financial half first, then the GW half. The GW half is stored as given: reading migrates it
 * either way, so importing it unmigrated can not be told apart from importing it migrated.
 */
export const createGoalsApi = ({
  store,
  ids,
  clock,
}: {
  store: GoalsStore
  ids: IdGenerator
  clock: Clock
}): GoalsApi => ({
  get: () => store.load(),
  replacePart: (part, goals, opts) => store.savePart(part, goals, opts),
  importAll: async data => {
    const financial = await store.savePart('financial', data.financialGoals)
    if (!financial.ok) return financial
    return store.savePart('gw', data.gwGoals)
  },
  nextFinancialId: () => ids.numeric(),
  newGwGoal: goal => ({ ...goal, id: ids.numeric(), createdAt: clock.now().toISOString() }),
})
