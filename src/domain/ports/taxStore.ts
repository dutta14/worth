import type { TaxTemplate, TaxYear } from '../../api/modules/taxes'
import type { Result } from '../../api/result'
import type { SaveOptions, Snapshot } from '../../api/types'

export interface TaxStore {
  listYears(): Promise<Result<readonly number[]>>
  loadYear(year: number): Promise<Result<Snapshot<TaxYear>>>
  saveYear(year: number, v: TaxYear, o?: SaveOptions): Promise<Result<void>>
  deleteYear(year: number): Promise<Result<void>>
  /** File names in the year's files folder, whether or not the year file lists them. */
  listFiles(year: number): Promise<Result<readonly string[]>>
  loadTemplates(): Promise<Result<Snapshot<readonly TaxTemplate[]>>>
  saveTemplates(t: readonly TaxTemplate[], o?: SaveOptions): Promise<Result<void>>
  writeFile(year: number, storedName: string, bytes: ArrayBuffer): Promise<Result<void>>
  readFile(year: number, storedName: string): Promise<Result<ArrayBuffer | null>>
  deleteFile(year: number, storedName: string): Promise<Result<void>>
}
