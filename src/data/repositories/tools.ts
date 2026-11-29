import type { ChangeEvent } from '../../api/events'
import type { CustomRatio, FISim, LeverageSettings, ManualYearLog, PaydownLoan } from '../../api/modules/tools'
import { fiSimulationsCodec } from '../codecs/fiSimulations'
import { allocationRatiosCodec } from '../codecs/allocationRatios'
import { leverageCodec } from '../codecs/leverage'
import { paydownLoansCodec } from '../codecs/paydownLoans'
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

export const createLeverageRepository = (deps: Deps) =>
  createFileValueRepository<LeverageSettings>({
    module: 'tools',
    scope: 'leverage',
    path: PATHS.leverage,
    codec: leverageCodec,
    ...deps,
  })

export const createPaydownLoansRepository = (deps: Deps) =>
  createFileValueRepository<readonly PaydownLoan[]>({
    module: 'tools',
    scope: 'paydownLoans',
    path: PATHS.paydownLoans,
    codec: paydownLoansCodec,
    ...deps,
  })

export const createAllocationRatiosRepository = (deps: Deps) =>
  createFileValueRepository<readonly CustomRatio[]>({
    module: 'tools',
    scope: 'allocationRatios',
    path: PATHS.allocation,
    codec: allocationRatiosCodec,
    ...deps,
  })
