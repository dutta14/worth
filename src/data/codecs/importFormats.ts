import type { DateFormat, Delimiter, SavedFormat, SavedFormatColumns } from '../../api/modules/budget'
import { DecodeError, VersionError } from '../repositories/fileValueRepository'
import type { ValueCodec } from '../repositories/fileValueRepository'
import { isRecord, joinList, joinRecord, keysOf, splitList, splitRecord } from './extra'
import type { ListExtra, RecordExtra } from './extra'

/*
 * budget/import-formats.json: { schemaVersion: 1, mappings: SavedFormat[] }. A missing file reads as no formats. The
 * file is refused whole, never read partly: a higher schemaVersion is a VersionError (UnsupportedVersion), anything
 * else that is not exactly what this version writes is a DecodeError (Corrupt). A file that cannot be read is never
 * rewritten from a partial reading.
 */

export const FORMATS_SCHEMA_VERSION = 1

const DELIMITERS: readonly Delimiter[] = [',', ';', '\t', '|']
const COLUMN_KEYS = ['date', 'description', 'amount', 'debit', 'credit', 'category'] as const
const DAY = /^\d{4}-\d{2}-\d{2}$/

// A Record over the closed DateFormat union: adding a format to the contract fails to compile until it is listed here.
const DATE_FORMAT_NAMES: Record<DateFormat, true> = {
  'YYYY-MM-DD': true,
  'YYYY/MM/DD': true,
  'MM/DD/YYYY': true,
  'DD/MM/YYYY': true,
  'MM-DD-YYYY': true,
  'DD-MM-YYYY': true,
  'DD.MM.YYYY': true,
  'MM/DD/YY': true,
  'DD/MM/YY': true,
  'D MMM YYYY': true,
  'MMM D, YYYY': true,
  YYYYMMDD: true,
}

const isDateFormat = (value: unknown): value is DateFormat =>
  typeof value === 'string' && Object.hasOwn(DATE_FORMAT_NAMES, value)

function parseFormat(raw: unknown): SavedFormat | null {
  if (!isRecord(raw) || !isRecord(raw.columns)) return null
  const { id, name, headerSignature, delimiter, hasHeader, amountMode, signConvention, dateFormat, decimalSeparator } =
    raw
  const lastUsed = raw.lastUsed
  if (typeof id !== 'string' || id === '' || typeof name !== 'string' || typeof headerSignature !== 'string')
    return null
  if (!DELIMITERS.includes(delimiter as Delimiter) || typeof hasHeader !== 'boolean') return null
  if (amountMode !== 'single' && amountMode !== 'split') return null
  if (signConvention !== 'negative-is-spending' && signConvention !== 'positive-is-spending') return null
  if (dateFormat !== null && !isDateFormat(dateFormat)) return null
  if (decimalSeparator !== '.' && decimalSeparator !== ',') return null
  if (typeof lastUsed !== 'string' || !DAY.test(lastUsed)) return null

  const columns = {} as SavedFormatColumns
  for (const key of COLUMN_KEYS) {
    const ref = raw.columns[key]
    if (ref !== null && typeof ref !== 'string') return null
    columns[key] = ref
  }
  if (columns.date === null) return null

  return {
    id,
    name,
    headerSignature,
    delimiter: delimiter as Delimiter,
    hasHeader,
    columns,
    amountMode,
    signConvention,
    dateFormat,
    decimalSeparator,
    lastUsed,
  }
}

const FORMATS_KEYS = new Set(['schemaVersion', 'mappings'])
const FORMAT_KEYS = keysOf<SavedFormat>({
  id: true,
  name: true,
  headerSignature: true,
  delimiter: true,
  hasHeader: true,
  columns: true,
  amountMode: true,
  signConvention: true,
  dateFormat: true,
  decimalSeparator: true,
  lastUsed: true,
})

/** What import-formats.json holds that the formats do not: its own unknown fields, and those of each format (by id). */
export interface FormatsExtra {
  readonly top: RecordExtra | undefined
  readonly mappings: ListExtra
}

export const importFormatsCodec: ValueCodec<readonly SavedFormat[], FormatsExtra | undefined> = {
  decode: raw => {
    if (raw === undefined) return { known: [], extra: undefined }
    if (!isRecord(raw)) throw new DecodeError('the saved formats are not an object')
    if (typeof raw.schemaVersion === 'number' && raw.schemaVersion > FORMATS_SCHEMA_VERSION) {
      throw new VersionError('the saved formats are from a newer version')
    }
    if (raw.schemaVersion !== FORMATS_SCHEMA_VERSION || !Array.isArray(raw.mappings)) {
      throw new DecodeError('the saved formats are not in the expected shape')
    }
    const mappings = splitList<unknown>(raw.mappings, FORMAT_KEYS)
    const known = mappings.known.map(entry => {
      const format = parseFormat(entry)
      if (format === null) throw new DecodeError('a saved format is not in the expected shape')
      return format
    })
    return { known, extra: { top: splitRecord(raw, FORMATS_KEYS).extra, mappings: mappings.extra } }
  },
  encode: (mappings, extra) =>
    joinRecord({ schemaVersion: FORMATS_SCHEMA_VERSION, mappings: joinList(mappings, extra?.mappings) }, extra?.top),
}
