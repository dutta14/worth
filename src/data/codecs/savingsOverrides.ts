import type { ManualYearLog } from '../../api/modules/tools'
import type { ValueCodec } from '../repositories/fileValueRepository'

const FIELDS: (keyof ManualYearLog)[] = ['grossIncome', 'taxes', 'netIncome', 'savings']

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

/**
 * savings-tracker-overrides.json maps a year to the figures typed in by hand. Reading keeps only finite numbers
 * under integer year keys and drops a year left with no figure; anything that is not an object reads as empty.
 * The years are strings in the file and numbers in memory.
 */
export const savingsOverridesCodec: ValueCodec<Record<number, ManualYearLog>> = {
  decode: raw => {
    const result: Record<number, ManualYearLog> = {}
    if (!isRecord(raw)) return result
    for (const [key, value] of Object.entries(raw)) {
      const year = Number(key)
      if (!Number.isInteger(year) || !isRecord(value)) continue
      const log: ManualYearLog = {}
      for (const field of FIELDS) {
        const n = value[field]
        if (typeof n === 'number' && Number.isFinite(n)) log[field] = n
      }
      if (Object.keys(log).length > 0) result[year] = log
    }
    return result
  },
  encode: value => value,
}
