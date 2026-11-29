import type { ChangeEvent } from '../../api/events'
import type { TaxTemplate, TaxYear } from '../../api/modules/taxes'
import { err, ok } from '../../api/result'
import type { Result } from '../../api/result'
import type { SaveOptions, Snapshot } from '../../api/types'
import type { TaxStore } from '../../domain/ports/taxStore'
import { TAX_YEAR_FILE, taxTemplatesCodec, taxYearCodec } from '../codecs/taxes'
import { PATHS, taxDocumentFile, taxFilesDir, taxYearFile } from '../format/paths'
import { storageErrorCode } from '../storage/errors'
import type { StoragePort } from '../storage/port'
import { createFileValueRepository } from './fileValueRepository'
import type { WatchableStore } from './fileValueRepository'

const messageOf = (cause: unknown): string => (cause instanceof Error ? cause.message : String(cause))

const toBuffer = (bytes: Uint8Array): ArrayBuffer =>
  bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer

/*
 * Shape 1 repositories over a family of files: taxes/{year}.json (one value per year), taxes/templates.json, and the
 * uploaded documents under taxes/{year}/files/, which are bytes and never parsed. Nothing here is watched: the page
 * has never reacted to outside edits of these files.
 * A year file is deleted only after every document it lists was deleted, so a failure never orphans a listed file.
 */
export const createTaxesRepository = (deps: { storage: StoragePort; emit: (event: ChangeEvent) => void }): TaxStore => {
  const { storage, emit } = deps
  const years = new Map<number, WatchableStore<TaxYear>>()
  const yearFile = (year: number): WatchableStore<TaxYear> => {
    let repo = years.get(year)
    if (!repo) {
      repo = createFileValueRepository<TaxYear>({
        module: 'taxes',
        scope: String(year),
        path: taxYearFile(year),
        codec: taxYearCodec,
        storage,
        emit,
      })
      years.set(year, repo)
    }
    return repo
  }
  const templates = createFileValueRepository<readonly TaxTemplate[]>({
    module: 'taxes',
    scope: 'templates',
    path: PATHS.taxTemplates,
    codec: taxTemplatesCodec,
    storage,
    emit,
  })

  const guard = async <T>(what: string, run: () => Promise<T>): Promise<Result<T>> => {
    try {
      return ok(await run())
    } catch (cause) {
      return err(storageErrorCode(cause), `Could not ${what}: ${messageOf(cause)}`, 'taxes')
    }
  }

  const listYears = (): Promise<Result<readonly number[]>> =>
    guard('list the tax years', async () =>
      (await storage.list(PATHS.taxesDir))
        .map(name => TAX_YEAR_FILE.exec(name)?.[1])
        .filter((year): year is string => year !== undefined)
        .map(Number)
        .sort((a, b) => b - a),
    )

  const deleteYear = async (year: number): Promise<Result<void>> => {
    const current = await yearFile(year).load()
    // A year that cannot be read lists no files; its documents stay where they are.
    const known = current.ok ? current.value.value.items.flatMap(item => item.files) : []
    const result = await guard('delete the tax year', async () => {
      for (const file of known) await storage.delete(taxDocumentFile(year, file.storedName || file.name))
      await storage.delete(taxYearFile(year))
    })
    if (result.ok) emit({ module: 'taxes', scope: String(year), cause: 'local', revision: 'absent' })
    return result
  }

  const save = async <T>(repo: WatchableStore<T>, value: T, opts: SaveOptions | undefined): Promise<Result<void>> => {
    const saved = await repo.save(value, opts)
    return saved.ok ? ok(undefined) : saved
  }

  return {
    listYears,
    loadYear: year => yearFile(year).load(),
    saveYear: (year, value, opts) => save(yearFile(year), value, opts),
    deleteYear,
    loadTemplates: (): Promise<Result<Snapshot<readonly TaxTemplate[]>>> => templates.load(),
    saveTemplates: (value, opts) => save(templates, value, opts),
    listFiles: year => guard('list the tax documents', () => storage.list(taxFilesDir(year))),
    writeFile: (year, storedName, bytes) =>
      guard('write the tax document', () => storage.write(taxDocumentFile(year, storedName), new Uint8Array(bytes))),
    readFile: (year, storedName) =>
      guard('read the tax document', async () => {
        const bytes = await storage.read(taxDocumentFile(year, storedName))
        return bytes ? toBuffer(bytes) : null
      }),
    deleteFile: (year, storedName) =>
      guard('delete the tax document', () => storage.delete(taxDocumentFile(year, storedName))),
  }
}
