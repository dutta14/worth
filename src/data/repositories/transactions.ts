import type { ChangeEvent } from '../../api/events'
import type { MonthCsv } from '../../api/modules/transactions'
import { err, ok } from '../../api/result'
import type { Result } from '../../api/result'
import type { Month, SaveOptions, Snapshot } from '../../api/types'
import type { TransactionsStore } from '../../domain/ports/transactionsStore'
import { hasRows, MONTH_KEY, monthOfFile, normalizeMonthCsv, YEAR_FOLDER } from '../codecs/transactions'
import { PATHS, transactionsMonthFile } from '../format/paths'
import { storageErrorCode } from '../storage/errors'
import type { StoragePort } from '../storage/port'
import { revisionOf } from './fileValueRepository'

const decoder = new TextDecoder()
const encoder = new TextEncoder()

const messageOf = (cause: unknown): string => (cause instanceof Error ? cause.message : String(cause))

/** Starts the call now, whatever it does: a synchronous throw becomes a rejection instead of escaping. */
const start = <T>(fn: () => Promise<T>): Promise<T> => (async () => fn())()

const ABSENT = 'absent'

/**
 * The revision of some month files: the canonical text of each, by month. The revision of one month is the revision
 * of the family made of just that month, so a snapshot from loadMonth can guard a save of that month.
 */
const revisionOfMonths = (months: readonly (readonly [Month, string])[]): string =>
  months.length === 0
    ? ABSENT
    : revisionOf(
        [...months]
          .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
          .map(([month, text]) => `${month}\n${text}`)
          .join('\n\n'),
      )

const monthCsv = (month: Month, csv: string): MonthCsv => ({ month, csv, uploadedAt: '' })

/*
 * Shape 2 repository over a family of files: transactions/{year}/{yyyy-mm}.csv, one file per month, kept as text
 * because the page, the import and the budget each parse it their own way. Column order and extra columns survive:
 * the text is only normalized the way the stores write CSV (see codecs/transactions).
 * Two behaviors are load bearing and covered by tests:
 *  - every write of saveMonths is started before any is awaited, so a page-hide flush sees all of them, and a failed
 *    month is reported by name while the others still land (legacy saveMonths);
 *  - nothing is announced unless every write succeeded.
 * A save without expectedRevision does not read first (that read would delay the writes).
 * Month files cannot be watched one by one, so a change from outside reaches subscribers when the safety net resolves
 * it (api.health and api.backups announce it with cause 'external' or 'restore') or the category config is rewritten
 * (see budgetConfigWatch).
 */
export const createTransactionsRepository = (deps: {
  storage: StoragePort
  emit: (event: ChangeEvent) => void
  /**
   * Years to read besides the year folders found under transactions/. The in-memory store lists files only, never
   * folders, so the years the budget config names (what the old loader also read) are how it finds the months.
   * TODO(M6.B): the budget repository owns the config; this goes away once nothing relies on a store that cannot list folders.
   */
  extraYears?: () => Promise<readonly number[]>
}): TransactionsStore => {
  const { storage, emit } = deps
  // A store that cannot list folders (the in-memory one) only knows a year once it is named or written here.
  const writtenYears = new Set<number>()
  const unreadable = (cause: unknown): Result<never> =>
    err(storageErrorCode(cause), `Could not read the transactions: ${messageOf(cause)}`, 'transactions')

  const yearsToRead = async (): Promise<string[]> => {
    const found = (await storage.list(PATHS.transactionsDir)).filter(name => YEAR_FOLDER.test(name))
    const named = await (deps.extraYears?.() ?? Promise.resolve([])).catch((): number[] => [])
    return [...new Set([...found.map(Number), ...named.filter(Number.isInteger), ...writtenYears])]
      .sort((a, b) => a - b)
      .map(String)
  }

  /** Every month file, year folders ascending, so a month filed twice reads as the later year's copy (legacy). */
  const readAll = async (): Promise<Map<Month, string>> => {
    const months = new Map<Month, string>()
    const years = await yearsToRead()
    for (const year of years) {
      for (const name of await storage.list(`${PATHS.transactionsDir}/${year}`)) {
        const month = monthOfFile(name)
        if (month === null) continue
        const bytes = await storage.read(`${PATHS.transactionsDir}/${year}/${name}`)
        if (!bytes) continue
        const text = decoder.decode(bytes)
        if (hasRows(text)) months.set(month, text)
      }
    }
    return months
  }

  const listMonths = async (): Promise<Result<readonly Month[]>> => {
    try {
      return ok([...(await readAll()).keys()].sort())
    } catch (cause) {
      return unreadable(cause)
    }
  }

  const loadMonth = async (month: Month): Promise<Result<Snapshot<MonthCsv | null>>> => {
    if (!MONTH_KEY.test(month)) return err('Validation', `"${month}" is not a month`, 'transactions')
    try {
      const bytes = await storage.read(transactionsMonthFile(month))
      const text = bytes ? decoder.decode(bytes) : null
      if (text === null || !hasRows(text)) return ok({ value: null, revision: ABSENT })
      return ok({ value: monthCsv(month, text), revision: revisionOfMonths([[month, text]]) })
    } catch (cause) {
      return unreadable(cause)
    }
  }

  const loadAll = async (): Promise<Result<Snapshot<Record<Month, MonthCsv>>>> => {
    try {
      const months = await readAll()
      const value: Record<Month, MonthCsv> = {}
      for (const [month, text] of months) value[month] = monthCsv(month, text)
      return ok({ value, revision: revisionOfMonths([...months]) })
    } catch (cause) {
      return unreadable(cause)
    }
  }

  const saveMonths = async (months: Record<Month, string>, opts?: SaveOptions): Promise<Result<void>> => {
    const names = Object.keys(months)
    const invalid = names.find(month => !MONTH_KEY.test(month))
    if (invalid !== undefined) return err('Validation', `"${invalid}" is not a month`, 'transactions')

    if (opts?.expectedRevision !== undefined) {
      // The revision of the months being written, as they are now: a loadMonth snapshot for one month, a loadAll one for all.
      const current = await Promise.all(names.map(month => loadMonth(month)))
      const failedRead = current.find(result => !result.ok)
      if (failedRead && !failedRead.ok) {
        return err('Unavailable', `The transactions could not be read (${failedRead.error.code})`, 'transactions')
      }
      const present = current.flatMap(result => (result.ok && result.value.value ? [result.value.value] : []))
      if (opts.expectedRevision !== revisionOfMonths(present.map(m => [m.month, m.csv] as const))) {
        return err('Stale', 'The transactions changed since they were read', 'transactions')
      }
    }

    const texts = names.map(month => [month, normalizeMonthCsv(months[month])] as const)
    const settled = await Promise.allSettled(
      texts.map(([month, text]) => start(() => storage.write(transactionsMonthFile(month), encoder.encode(text)))),
    )
    texts.forEach(([month], i) => {
      if (settled[i].status === 'fulfilled') writtenYears.add(Number(month.slice(0, 4)))
    })
    const failed = texts.filter((_, i) => settled[i].status === 'rejected').map(([month]) => month)
    if (failed.length > 0) {
      const first = settled.find((s): s is PromiseRejectedResult => s.status === 'rejected')
      return err(
        storageErrorCode(first?.reason),
        `Could not write ${failed.join(', ')}: ${messageOf(first?.reason)}`,
        'transactions',
        failed,
      )
    }

    // One event for the whole save, as the page has always seen one change however many months it wrote.
    if (texts.length > 0) {
      const scope = texts.length === 1 ? texts[0][0] : undefined
      emit({ module: 'transactions', scope, cause: 'local', revision: revisionOfMonths(texts) })
    }
    return ok(undefined)
  }

  const deleteMonth = async (month: Month): Promise<Result<void>> => {
    if (!MONTH_KEY.test(month)) return err('Validation', `"${month}" is not a month`, 'transactions')
    try {
      await storage.delete(transactionsMonthFile(month))
    } catch (cause) {
      return err(storageErrorCode(cause), `Could not delete the month: ${messageOf(cause)}`, 'transactions')
    }
    emit({ module: 'transactions', scope: month, cause: 'local', revision: ABSENT })
    return ok(undefined)
  }

  return { listMonths, loadMonth, loadAll, saveMonths, deleteMonth }
}
