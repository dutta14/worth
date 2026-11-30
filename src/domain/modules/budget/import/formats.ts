import type { FormatUpdate, SavedFormat } from '../../../../api/modules/budget'

export const FORMATS_SCHEMA_VERSION = 1
export const MAX_SAVED_FORMATS = 50

export interface FormatsFile {
  schemaVersion: typeof FORMATS_SCHEMA_VERSION
  mappings: SavedFormat[]
}

export const emptyFormatsFile = (): FormatsFile => ({ schemaVersion: FORMATS_SCHEMA_VERSION, mappings: [] })

const nextId = (mappings: SavedFormat[]): string => {
  const used = new Set(mappings.map(f => f.id))
  let n = mappings.length + 1
  while (used.has(`f_${String(n).padStart(2, '0')}`)) n++
  return `f_${String(n).padStart(2, '0')}`
}

/**
 * Applies saves and "used again" updates to the file as it is now on disk. A save replaces the entry it came
 * from (or one with the same header signature) and otherwise adds one. Over 50 entries, the least recently
 * used ones go, never the ones just written.
 */
export function applyFormatUpdates(file: FormatsFile, updates: readonly FormatUpdate[], today: string): FormatsFile {
  let mappings = file.mappings.map(f => ({ ...f }))
  const touched = new Set<string>()

  for (const update of updates) {
    if (update.kind === 'touch') {
      const target = mappings.find(f => f.id === update.id)
      if (target) {
        target.lastUsed = today
        touched.add(target.id)
      }
      continue
    }
    const { content } = update
    const existing =
      mappings.find(f => f.id === update.replaceId) ??
      mappings.find(
        f =>
          f.headerSignature === content.headerSignature &&
          f.delimiter === content.delimiter &&
          f.hasHeader === content.hasHeader,
      )
    if (existing) {
      Object.assign(existing, content, { lastUsed: today })
      touched.add(existing.id)
    } else {
      const id = nextId(mappings)
      mappings.push({ ...content, id, lastUsed: today })
      touched.add(id)
    }
  }

  while (mappings.length > MAX_SAVED_FORMATS) {
    let oldest = -1
    mappings.forEach((f, i) => {
      if (!touched.has(f.id) && (oldest === -1 || f.lastUsed < mappings[oldest].lastUsed)) oldest = i
    })
    if (oldest === -1) break
    mappings = mappings.filter((_, i) => i !== oldest)
  }
  return { schemaVersion: FORMATS_SCHEMA_VERSION, mappings }
}
