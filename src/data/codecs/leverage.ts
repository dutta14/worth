import type { LeverageSettings } from '../../api/modules/tools'
import { DecodeError } from '../repositories/fileValueRepository'
import type { ValueCodec } from '../repositories/fileValueRepository'
import { isRecord, joinRecord, keysOf, splitRecord } from './extra'
import type { RecordExtra } from './extra'

export const EMPTY_LEVERAGE_SETTINGS: LeverageSettings = {
  target: '',
  scenarios: [],
  mainAllocations: [],
  currentScenarioName: 'Current plan',
  chartStart: '',
}

const KNOWN = keysOf<LeverageSettings>({
  target: true,
  scenarios: true,
  mainAllocations: true,
  currentScenarioName: true,
  chartStart: true,
})

/**
 * leverage.json is one object. Older files lack some fields, so what is read is laid over the defaults; fields this
 * version does not know are kept aside and written back with the file.
 */
export const leverageCodec: ValueCodec<LeverageSettings, RecordExtra | undefined> = {
  decode: raw => {
    if (raw === undefined) return { known: { ...EMPTY_LEVERAGE_SETTINGS }, extra: undefined }
    if (!isRecord(raw)) throw new DecodeError('leverage.json must hold an object')
    const split = splitRecord<Partial<LeverageSettings>>(raw, KNOWN)
    return { known: { ...EMPTY_LEVERAGE_SETTINGS, ...split.known }, extra: split.extra }
  },
  encode: (value, extra) => joinRecord(value, extra),
}
