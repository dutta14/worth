import type { TaxChecklistItem, TaxTemplate, TaxYear } from '../../api/modules/taxes'
import type { ValueCodec } from '../repositories/fileValueRepository'
import { isRecord, joinList, joinRecord, keysOf, splitList, splitRecord } from './extra'
import type { ListExtra, RecordExtra } from './extra'

/** The year files are named `{year}.json`; this is how a folder listing is told apart from other files. */
export const TAX_YEAR_FILE = /^(\d{4})\.json$/

const YEAR_KEYS = keysOf<TaxYear>({ items: true })
const ITEM_KEYS = keysOf<TaxChecklistItem>({
  id: true,
  label: true,
  owner: true,
  category: true,
  accountIds: true,
  files: true,
})
const TEMPLATE_KEYS = keysOf<TaxTemplate>({ id: true, name: true, items: true })

/** What a year file holds beyond its checklist: its own unknown fields, and those of each checklist item. */
export interface TaxYearExtra {
  readonly top: RecordExtra | undefined
  readonly items: ListExtra
}

/**
 * A year that is missing or has no `items` array reads as an empty year, as it always has; whatever else such a file
 * holds is kept and written back. Fields of the year or of an item that this version does not know are kept aside
 * (items by id). The files listed under an item are carried as they are.
 */
export const taxYearCodec: ValueCodec<TaxYear, TaxYearExtra | undefined> = {
  decode: raw => {
    if (!isRecord(raw)) return { known: { items: [] }, extra: undefined }
    if (!Array.isArray(raw.items)) {
      const keys = Object.keys(raw)
      return { known: { items: [] }, extra: { top: { order: keys, fields: { ...raw } }, items: new Map() } }
    }
    const items = splitList<TaxChecklistItem>(raw.items, ITEM_KEYS)
    return { known: { items: items.known }, extra: { top: splitRecord(raw, YEAR_KEYS).extra, items: items.extra } }
  },
  encode: (value, extra) => joinRecord({ items: joinList(value.items, extra?.items) }, extra?.top),
}

/** A templates file that is missing or not a list reads as no templates. Template fields this version does not know are kept aside (by id). */
export const taxTemplatesCodec: ValueCodec<readonly TaxTemplate[], ListExtra | undefined> = {
  decode: raw => (Array.isArray(raw) ? splitList<TaxTemplate>(raw, TEMPLATE_KEYS) : { known: [], extra: undefined }),
  encode: (value, extra) => joinList(value, extra),
}
