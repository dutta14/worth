/*
 * Unknown-field preservation (design 10.2, rule 1). A codec decodes a file into the fields this version knows (the
 * value the Domain works with) and an `extra` holding everything else, and encodes the two back together. The extra
 * never reaches the Domain, so no edit path can drop what it never saw.
 *
 * Only the keys a record has are read: a key the record lacks is not added, and the keys keep the order the file had,
 * so a record nobody edited is written back byte for byte.
 */

/** What one record carried beyond the known keys, and the order all of its keys had in the file. */
export interface RecordExtra {
  readonly order: readonly string[]
  readonly fields: Readonly<Record<string, unknown>>
}

/** The extras of the records of a list, found again by each record's id (or by position when it has none). */
export type ListExtra = ReadonlyMap<string, readonly RecordExtra[]>

export const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/**
 * The keys of a record type, checked against the type: a key missing from the type or left out of the list fails to
 * compile, so a field added to the contract cannot silently become an "unknown" one.
 */
export const keysOf = <T>(keys: Record<keyof T, true>): ReadonlySet<string> => new Set(Object.keys(keys))

/** Splits one record. `extra` is undefined when the record holds nothing unknown. */
export const splitRecord = <T>(
  raw: Record<string, unknown>,
  known: ReadonlySet<string>,
): { known: T; extra: RecordExtra | undefined } => {
  const knownFields: Record<string, unknown> = {}
  const extraFields: Record<string, unknown> = {}
  let hasExtra = false
  for (const [key, value] of Object.entries(raw)) {
    if (known.has(key)) {
      knownFields[key] = value
    } else {
      extraFields[key] = value
      hasExtra = true
    }
  }
  return {
    known: knownFields as T,
    extra: hasExtra ? { order: Object.keys(raw), fields: extraFields } : undefined,
  }
}

/**
 * Puts the extra back next to the known fields, in the order the file had. A known key the edit removed stays
 * removed; a key the edit added goes last. A known key always wins over an extra of the same name.
 */
export const joinRecord = (known: object, extra: RecordExtra | undefined): Record<string, unknown> => {
  const base = known as Record<string, unknown>
  if (!extra) return base
  const result: Record<string, unknown> = {}
  for (const key of extra.order) {
    if (key in base) result[key] = base[key]
    else if (key in extra.fields) result[key] = extra.fields[key]
  }
  for (const key of Object.keys(base)) if (!(key in result)) result[key] = base[key]
  return result
}

/** The extras of the records of an object that maps a key to a record, found again by that key. */
export type MapExtra = ReadonlyMap<string, RecordExtra>

/** Splits an object that maps a key to a record. An entry that is not a record is kept as it is. */
export const splitMap = <T>(
  raw: Record<string, unknown>,
  known: ReadonlySet<string>,
): { known: Record<string, T>; extra: MapExtra } => {
  const items: Record<string, T> = {}
  const extras = new Map<string, RecordExtra>()
  for (const [key, entry] of Object.entries(raw)) {
    if (!isRecord(entry)) {
      items[key] = entry as T
      continue
    }
    const split = splitRecord<T>(entry, known)
    items[key] = split.known
    if (split.extra) extras.set(key, split.extra)
  }
  return { known: items, extra: extras }
}

/** The inverse of splitMap. */
export const joinMap = (known: Record<string, unknown>, extra: MapExtra | undefined): Record<string, unknown> => {
  if (!extra || extra.size === 0) return known
  const result: Record<string, unknown> = {}
  for (const [key, entry] of Object.entries(known)) {
    const found = extra.get(key)
    result[key] = found && isRecord(entry) ? joinRecord(entry, found) : entry
  }
  return result
}

const keyOf = (record: unknown, index: number, idKey: string): string => {
  const id = isRecord(record) ? record[idKey] : undefined
  return typeof id === 'string' || typeof id === 'number' ? `${typeof id}:${id}` : `#${index}`
}

/**
 * Splits a list of records. An entry that is not a record is kept as it is and has no extra. Extras are found again
 * by `idKey`, which is what stays the same when a record is edited, moved or the list around it changes.
 */
export const splitList = <T>(
  raw: readonly unknown[],
  known: ReadonlySet<string>,
  idKey = 'id',
): { known: T[]; extra: ListExtra } => {
  const extras = new Map<string, RecordExtra[]>()
  const items = raw.map((entry, index) => {
    if (!isRecord(entry)) return entry as T
    const split = splitRecord<T>(entry, known)
    if (split.extra) {
      const key = keyOf(entry, index, idKey)
      extras.set(key, [...(extras.get(key) ?? []), split.extra])
    }
    return split.known
  })
  return { known: items, extra: extras }
}

/** The inverse of splitList; each extra is used once, so a record that appears twice under one id gets it once. */
export const joinList = (known: readonly unknown[], extra: ListExtra | undefined, idKey = 'id'): unknown[] => {
  if (!extra || extra.size === 0) return [...known]
  const remaining = new Map([...extra].map(([key, list]) => [key, [...list]]))
  return known.map((entry, index) => {
    if (!isRecord(entry)) return entry
    const found = remaining.get(keyOf(entry, index, idKey))?.shift()
    return found ? joinRecord(entry, found) : entry
  })
}
