import type { ChangeEvent } from '../../api/events'
import type { FISim, ManualYearLog } from '../../api/modules/tools'
import { fiSimulationsCodec } from '../codecs/fiSimulations'
import { savingsOverridesCodec } from '../codecs/savingsOverrides'
import { PATHS } from '../format/paths'
import type { StoragePort } from '../storage/port'
import { createFileValueRepository } from './fileValueRepository'

interface Deps {
  storage: StoragePort
  emit: (event: ChangeEvent) => void
}

export const createFiSimulationsRepository = (deps: Deps) =>
  createFileValueRepository<readonly FISim[]>({
    module: 'tools',
    scope: 'fiSimulations',
    path: PATHS.fiSimulations,
    codec: fiSimulationsCodec,
    ...deps,
  })

export const createSavingsOverridesRepository = (deps: Deps) =>
  createFileValueRepository<Record<number, ManualYearLog>>({
    module: 'tools',
    scope: 'savingsOverrides',
    path: PATHS.savingsOverrides,
    codec: savingsOverridesCodec,
    ...deps,
  })
