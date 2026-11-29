import type { Result } from '../result'
import type { SaveOptions, Snapshot } from '../types'

export type TaxDocOwner = 'primary' | 'partner' | 'joint'

export type ChecklistCategory = 'paystub' | 'account' | 'tax-return' | 'custom'

export interface TaxDocFile {
  id: string
  name: string
  /** base64 data URL — undefined once the bytes live in the year's files folder */
  content: string | undefined
  /** File name inside the year's files folder, unique within the year */
  storedName?: string
  ext: string
  uploadedAt: string
}

export interface TaxChecklistItem {
  id: string
  label: string
  owner: TaxDocOwner
  category: ChecklistCategory
  accountIds: number[] // linked Data-page account IDs
  files: TaxDocFile[]
}

export interface TaxYear {
  items: TaxChecklistItem[]
}

export interface TaxTemplateItem {
  label: string
  owner: TaxDocOwner
  category: ChecklistCategory
}

export interface TaxTemplate {
  id: string
  name: string
  items: TaxTemplateItem[]
}

export interface TaxesApi {
  /** Newest first. */
  listYears(): Promise<Result<readonly number[]>>
  /** Missing or malformed reads as `{ items: [] }`. */
  getYear(year: number): Promise<Result<Snapshot<TaxYear>>>
  saveYear(year: number, value: TaxYear, opts?: SaveOptions): Promise<Result<void>>
  /** Removes known item files, then the year file. */
  deleteYear(year: number): Promise<Result<void>>
  getTemplates(): Promise<Result<Snapshot<readonly TaxTemplate[]>>>
  saveTemplates(templates: readonly TaxTemplate[], opts?: SaveOptions): Promise<Result<void>>
  putDocument(input: {
    year: number
    itemId: string
    owner: TaxDocOwner
    label: string
    file: { name: string; bytes: ArrayBuffer }
    /** When given, the document is named `{ownerName}_{label}.{ext}`; otherwise it keeps the file's own name. */
    ownerName?: string
    /** Id for the new document; generated when absent. */
    id?: string
  }): Promise<Result<TaxDocFile>>
  readDocument(year: number, file: TaxDocFile): Promise<Result<ArrayBuffer | null>>
  removeDocument(year: number, itemId: string, fileId: string): Promise<Result<void>>
  /** A fresh id for a checklist item or template; never repeats within a session. */
  nextId(): string
}
