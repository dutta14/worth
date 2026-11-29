import type { TaxesApi } from '../../../api/modules/taxes'
import { err, ok } from '../../../api/result'
import type { Clock } from '../../ports/clock'
import type { IdGenerator } from '../../ports/idGenerator'
import type { TaxStore } from '../../ports/taxStore'
import {
  addFile,
  documentDisplayName,
  documentExt,
  MAX_DOCUMENT_BYTES,
  removeFile,
  storedNameOf,
  uniqueTaxFileName,
} from './rules'

/*
 * A document upload writes the bytes first and the year's metadata second, each awaited. If the metadata cannot be
 * written the bytes are removed again (best effort) and the error is returned, so a failed upload leaves no file
 * that no year lists. Removing a document writes the metadata first; the bytes are removed afterwards, best effort.
 */
export const createTaxesApi = ({
  store,
  ids,
  clock,
}: {
  store: TaxStore
  ids: IdGenerator
  clock: Clock
}): TaxesApi => {
  // Item and template ids have always been a counter that starts at the clock; two ids in one millisecond differ.
  let counter = clock.now().getTime()

  return {
    listYears: () => store.listYears(),
    getYear: year => store.loadYear(year),
    saveYear: (year, value, opts) => store.saveYear(year, value, opts),
    deleteYear: year => store.deleteYear(year),
    getTemplates: () => store.loadTemplates(),
    saveTemplates: (templates, opts) => store.saveTemplates(templates, opts),
    nextId: () => String(++counter),

    putDocument: async ({ year, itemId, owner, label, file, ownerName, id }) => {
      if (file.bytes.byteLength > MAX_DOCUMENT_BYTES) {
        return err('Validation', `${file.name} exceeds the 10 MB limit`, 'taxes')
      }
      const name = ownerName === undefined ? file.name : documentDisplayName(owner, ownerName, label, file.name)
      const listed = await store.listFiles(year)
      if (!listed.ok) return listed
      const storedName = uniqueTaxFileName(listed.value, name)

      const written = await store.writeFile(year, storedName, file.bytes)
      if (!written.ok) return written

      const discard = async () => {
        await store.deleteFile(year, storedName).catch(() => undefined)
      }
      const current = await store.loadYear(year)
      if (!current.ok) {
        await discard()
        return current
      }
      if (!current.value.value.items.some(item => item.id === itemId)) {
        await discard()
        return err('NotFound', `The checklist item does not exist in ${year}`, 'taxes')
      }
      const document = {
        id: id ?? ids.unique('f'),
        name,
        content: undefined,
        storedName,
        ext: documentExt(file.name),
        uploadedAt: clock.now().toISOString(),
      }
      const saved = await store.saveYear(year, addFile(current.value.value, itemId, document))
      if (!saved.ok) {
        await discard()
        return saved
      }
      return ok(document)
    },

    readDocument: (year, file) => store.readFile(year, storedNameOf(file)),

    removeDocument: async (year, itemId, fileId) => {
      const current = await store.loadYear(year)
      if (!current.ok) return current
      const target = current.value.value.items.find(item => item.id === itemId)?.files.find(f => f.id === fileId)
      if (!target) return err('NotFound', `The document does not exist in ${year}`, 'taxes')
      const saved = await store.saveYear(year, removeFile(current.value.value, itemId, fileId))
      if (!saved.ok) return saved
      await store.deleteFile(year, storedNameOf(target)).catch(() => undefined)
      return ok(undefined)
    },
  }
}
