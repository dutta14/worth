import type {
  ChecklistCategory,
  TaxChecklistItem,
  TaxDocFile,
  TaxDocOwner,
  TaxTemplate,
  TaxTemplateItem,
  TaxYear,
} from '../../api/modules/taxes'

export type { ChecklistCategory, TaxChecklistItem, TaxDocFile, TaxDocOwner, TaxTemplate, TaxTemplateItem, TaxYear }

export interface TaxStore {
  years: Record<number, TaxYear>
}

export const EMPTY_STORE: TaxStore = { years: {} }

export const getEmptyYear = (): TaxYear => ({ items: [] })

/* ── Storage paths ──────────────────────────────────────────── */

// TODO(M6): delete. Only the tests and the Drive tree still name these files; the page reaches them through api.taxes.
export const TAXES_DIR = 'taxes'

export const taxYearPath = (year: number | string): string => `${TAXES_DIR}/${year}.json`

export const taxFilePath = (year: number | string, fileName: string): string => `${TAXES_DIR}/${year}/files/${fileName}`
