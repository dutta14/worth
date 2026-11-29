import type { TaxTemplate, TaxYear } from '../../api/modules/taxes'
import type { ValueCodec } from '../repositories/fileValueRepository'

/** The year files are named `{year}.json`; this is how a folder listing is told apart from other files. */
export const TAX_YEAR_FILE = /^(\d{4})\.json$/

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

/**
 * A year that is missing or has no `items` array reads as an empty year, as it always has. A valid year is returned
 * as stored, so fields this version does not know survive a round trip.
 */
export const taxYearCodec: ValueCodec<TaxYear> = {
  decode: raw => (isRecord(raw) && Array.isArray(raw.items) ? (raw as unknown as TaxYear) : { items: [] }),
  encode: value => value,
}

/** A templates file that is missing or not a list reads as no templates. */
export const taxTemplatesCodec: ValueCodec<readonly TaxTemplate[]> = {
  decode: raw => (Array.isArray(raw) ? (raw as TaxTemplate[]) : []),
  encode: value => value,
}
