import type { ChangeEvent } from '../../api/events'
import type { Balance } from '../../api/modules/balances'
import { err, ok } from '../../api/result'
import type { Result } from '../../api/result'
import type { Snapshot } from '../../api/types'
import type { SaveOptions } from '../../domain/ports/store'
import { parseCSV } from '../../utils/csvUtils'
import { decodeBalanceRows, encodeBalanceYear, groupBalancesByYear, YEAR_FILE } from '../codecs/balances'
import { balancesFile, PATHS } from '../format/paths'
import { storageErrorCode } from '../storage/errors'
import type { StoragePort } from '../storage/port'
import type { WatchableStore } from './fileValueRepository'
import { revisionOf } from './fileValueRepository'

const decoder = new TextDecoder()
const encoder = new TextEncoder()

const messageOf = (cause: unknown): string => (cause instanceof Error ? cause.message : String(cause))

/** Starts the call now, whatever it does: a synchronous throw becomes a rejection instead of escaping. */
const start = <T>(fn: () => Promise<T>): Promise<T> => (async () => fn())()

/** The revision of a family of year files: the canonical text of each, by file name. */
const revisionOfFiles = (files: readonly (readonly [string, string])[]): string =>
  files.length === 0 ? 'absent' : revisionOf(files.map(([name, text]) => `${name}\n${text}`).join('\n\n'))

/*
 * Shape 1 repository over a family of files: balances/{year}.csv. The value is every balance of every year file,
 * years ascending and rows in file order. Two behaviors are load bearing and covered by tests:
 *  - every write is started before anything is awaited, so a page-hide flush sees all years, not only the first;
 *  - a year file that no longer has rows is deleted only after every write succeeded.
 * A save without expectedRevision does not read first (that read would delay the writes); balances are rewritten whole.
 * The folder cannot be watched file by file, so outside changes arrive as legacy `data-changed` events (see app/legacyEvents).
 */
export const createBalancesRepository = (deps: {
  storage: StoragePort
  emit: (event: ChangeEvent) => void
}): WatchableStore<readonly Balance[]> => {
  const { storage, emit } = deps

  const load = async (): Promise<Result<Snapshot<readonly Balance[]>>> => {
    const files: [string, string][] = []
    try {
      const names = (await storage.list(PATHS.balancesDir)).filter(name => YEAR_FILE.test(name)).sort()
      for (const name of names) {
        const bytes = await storage.read(`${PATHS.balancesDir}/${name}`)
        if (bytes) files.push([name, decoder.decode(bytes)])
      }
    } catch (cause) {
      return err(storageErrorCode(cause), `Could not read the balances: ${messageOf(cause)}`, 'balances')
    }
    const value = files.flatMap(([, text]) => decodeBalanceRows(parseCSV(text)))
    return ok({ value, revision: revisionOfFiles(files) })
  }

  const save = async (
    entries: readonly Balance[],
    opts?: SaveOptions,
  ): Promise<Result<Snapshot<readonly Balance[]>>> => {
    if (opts?.expectedRevision !== undefined) {
      const current = await load()
      if (!current.ok) return err('Unavailable', `The balances could not be read (${current.error.code})`, 'balances')
      if (opts.expectedRevision !== current.value.revision) {
        return err('Stale', 'The balances changed since they were read', 'balances')
      }
    }

    const byYear = new Map([...groupBalancesByYear(entries)].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
    const listing = start(() => storage.list(PATHS.balancesDir))
    // A failed write returns below; keep a failed listing from also surfacing as unhandled.
    listing.catch(() => undefined)

    const written = [...byYear].map(([year, rows]) => [`${year}.csv`, encodeBalanceYear(rows)] as const)
    const writes = written.map(([name, text]) =>
      start(() => storage.write(`${PATHS.balancesDir}/${name}`, encoder.encode(text))),
    )

    try {
      await Promise.all(writes)
      for (const name of (await listing).filter(n => YEAR_FILE.test(n))) {
        const year = name.replace('.csv', '')
        if (!byYear.has(year)) await storage.delete(balancesFile(year))
      }
    } catch (cause) {
      return err(storageErrorCode(cause), `Could not write the balances: ${messageOf(cause)}`, 'balances')
    }

    const revision = revisionOfFiles(written)
    emit({ module: 'balances', cause: 'local', revision })
    const saved = [...byYear.values()].flatMap(rows => decodeBalanceRows(parseCSV(encodeBalanceYear(rows))))
    return ok({ value: saved, revision })
  }

  return { load, save, watch: () => () => undefined }
}
