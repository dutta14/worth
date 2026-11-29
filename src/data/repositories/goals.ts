import type { ChangeEvent } from '../../api/events'
import { ok } from '../../api/result'
import type { Result } from '../../api/result'
import type { GoalsData, GoalsPart } from '../../api/modules/goals'
import type { SaveOptions, Snapshot } from '../../api/types'
import type { GoalsStore } from '../../domain/ports/goalsStore'
import { goalsCodec, migrateFinancialGoals, migrateGoalsData } from '../codecs/goals'
import type { RawGoals } from '../codecs/goals'
import { PATHS } from '../format/paths'
import type { StoragePort } from '../storage/port'
import { createFileValueRepository } from './fileValueRepository'
import type { WatchableStore } from './fileValueRepository'

const migrated = (result: Result<Snapshot<RawGoals>>): Result<Snapshot<GoalsData>> =>
  result.ok ? ok({ value: migrateGoalsData(result.value.value), revision: result.value.revision }) : result

/**
 * goals.json is shared by two hooks that save their half independently, so every savePart reads the file, swaps in
 * its own half and writes, one after another. The half that is not being saved is written back exactly as it was
 * read, not migrated, so saving one half never rewrites the other.
 */
export const createGoalsRepository = (deps: {
  storage: StoragePort
  emit: (e: ChangeEvent) => void
}): GoalsStore & Pick<WatchableStore<GoalsData>, 'watch'> => {
  const file = createFileValueRepository<RawGoals>({
    module: 'goals',
    path: PATHS.goals,
    codec: goalsCodec,
    ...deps,
  })

  let queue: Promise<unknown> = Promise.resolve()
  const enqueue = <R>(task: () => Promise<R>): Promise<R> => {
    const next = queue.then(task)
    queue = next.catch(() => undefined)
    return next
  }

  const savePart = (
    part: GoalsPart,
    value: readonly unknown[],
    opts?: SaveOptions,
  ): Promise<Result<Snapshot<GoalsData>>> =>
    enqueue(async () => {
      // An unreadable file reads as empty here; file.save then refuses to overwrite it unless the store keeps the write.
      const current = await file.load()
      const other = current.ok ? current.value.value : { financialGoals: [], gwGoals: [] }
      const next: RawGoals =
        part === 'financial'
          ? { financialGoals: migrateFinancialGoals(value), gwGoals: other.gwGoals }
          : { financialGoals: other.financialGoals, gwGoals: [...value] }
      return migrated(await file.save(next, opts))
    })

  return { load: async () => migrated(await file.load()), savePart, watch: file.watch }
}
