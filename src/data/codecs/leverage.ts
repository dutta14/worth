import type { LeverageSettings } from '../../api/modules/tools'
import { DecodeError } from '../repositories/fileValueRepository'
import type { ValueCodec } from '../repositories/fileValueRepository'

export const EMPTY_LEVERAGE_SETTINGS: LeverageSettings = {
  target: '',
  scenarios: [],
  mainAllocations: [],
  currentScenarioName: 'Current plan',
  chartStart: '',
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

/**
 * leverage.json is one object. Older files lack some fields, so what is read is laid over the defaults; fields
 * this version does not know survive a round trip.
 */
export const leverageCodec: ValueCodec<LeverageSettings> = {
  decode: raw => {
    if (raw === undefined) return { ...EMPTY_LEVERAGE_SETTINGS }
    if (!isRecord(raw)) throw new DecodeError('leverage.json must hold an object')
    return { ...EMPTY_LEVERAGE_SETTINGS, ...raw } as LeverageSettings
  },
  encode: value => value,
}
