import type { Result } from '../../../api/result'
import { err } from '../../../api/result'
import type { FISim, ManualYearLog, ValueApi } from '../../../api/modules/tools'
import type { Snapshot } from '../../../api/types'
import type { ValueStore } from '../../ports/store'

/** A ValueApi that checks the value before the store sees it. */
export const createValueApi = <T>(
  store: ValueStore<T>,
  module: 'tools',
  validate: (value: T) => string | null = () => null,
): ValueApi<T> => ({
  get: () => store.load(),
  replace: (value, opts): Promise<Result<Snapshot<T>>> => {
    const problem = validate(value)
    return problem === null ? store.save(value, opts) : Promise.resolve(err('Validation', problem, module))
  },
})

export const validateFiSimulations = (sims: readonly FISim[]): string | null =>
  sims.some(sim => typeof sim.name !== 'string' || sim.name.trim() === '') ? 'A simulation needs a name' : null

export const validateSavingsOverrides = (overrides: Record<number, ManualYearLog>): string | null => {
  for (const [key, log] of Object.entries(overrides)) {
    if (!Number.isInteger(Number(key))) return `"${key}" is not a year`
    for (const figure of Object.values(log)) {
      if (typeof figure !== 'number' || !Number.isFinite(figure))
        return `Year ${key} holds a figure that is not a number`
    }
  }
  return null
}
