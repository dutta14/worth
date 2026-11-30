import type { BudgetStore, UndoRecord } from '../../../../api/modules/budget'
import { parseCSV, serializeCSV } from './csv'

/** Month text as a reload would produce it, so it can be compared with the in-memory store. */
export const normalizeCsv = (text: string): string => serializeCSV(parseCSV(text))

/** Undo is offered only while every touched month still holds exactly what the import wrote. */
export function canUndoImport(record: UndoRecord, store: BudgetStore): boolean {
  return Object.entries(record.months).every(([month, { after }]) => {
    const current = store.csvs[month]?.csv
    return current !== undefined && normalizeCsv(current) === after
  })
}
