import type { ManualYearLog } from '../../api/modules/tools'
import type { ValueCodec } from '../repositories/fileValueRepository'
import { isRecord, joinRecord } from './extra'
import type { RecordExtra } from './extra'

const FIELDS: (keyof ManualYearLog)[] = ['grossIncome', 'taxes', 'netIncome', 'savings']

/** What the file holds that the figures do not: see the codec. */
export interface SavingsOverridesExtra {
  /** Entries that are not a year with a figure, kept exactly as they were. */
  readonly orphans: Readonly<Record<string, unknown>>
  /** Per year: the fields this version does not know, and known fields whose value is not a usable number. */
  readonly years: ReadonlyMap<number, RecordExtra>
}

/**
 * savings-tracker-overrides.json maps a year to the figures typed in by hand. Reading keeps only finite numbers
 * under integer year keys; anything that is not an object reads as empty. Everything else the file holds (an entry
 * that is not a year with a figure, a field this version does not know, a figure that is not a number) is kept aside
 * and written back. The years are strings in the file and numbers in memory.
 */
export const savingsOverridesCodec: ValueCodec<Record<number, ManualYearLog>, SavingsOverridesExtra | undefined> = {
  decode: raw => {
    const known: Record<number, ManualYearLog> = {}
    if (!isRecord(raw)) return { known, extra: undefined }
    const orphans: Record<string, unknown> = {}
    const years = new Map<number, RecordExtra>()
    for (const [key, value] of Object.entries(raw)) {
      const year = Number(key)
      if (!Number.isInteger(year) || !isRecord(value)) {
        orphans[key] = value
        continue
      }
      const log: ManualYearLog = {}
      const rest: Record<string, unknown> = {}
      for (const [field, n] of Object.entries(value)) {
        if ((FIELDS as string[]).includes(field) && typeof n === 'number' && Number.isFinite(n)) {
          log[field as keyof ManualYearLog] = n
        } else {
          rest[field] = n
        }
      }
      if (Object.keys(log).length === 0) {
        orphans[key] = value
        continue
      }
      known[year] = log
      if (Object.keys(rest).length > 0) years.set(year, { order: Object.keys(value), fields: rest })
    }
    const hasExtra = Object.keys(orphans).length > 0 || years.size > 0
    return { known, extra: hasExtra ? { orphans, years } : undefined }
  },
  encode: (value, extra) => {
    const result: Record<string, unknown> = { ...extra?.orphans }
    for (const [key, log] of Object.entries(value)) result[key] = joinRecord(log, extra?.years.get(Number(key)))
    return result
  },
}
