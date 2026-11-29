import type { Transaction, TransactionsApi } from '../../../api/modules/transactions'
import { err, ok } from '../../../api/result'
import type { Result } from '../../../api/result'
import type { TransactionsStore } from '../../ports/transactionsStore'
import { appendTransactionRow } from './monthCsv'

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/
const DAY = /^(\d{4}-(?:0[1-9]|1[0-2]))-(0[1-9]|[12]\d|3[01])$/

/**
 * addTransaction and renameMonth read a month and write it back, so they run one after another: two quick
 * additions to the same month must both land. Plain saves and deletes go straight to the store, which starts its
 * writes at once (a page-hide flush cannot wait behind another call).
 */
export const createTransactionsApi = (store: TransactionsStore): TransactionsApi => {
  let queue: Promise<unknown> = Promise.resolve()
  const inOrder = <T>(job: () => Promise<Result<T>>): Promise<Result<T>> => {
    const run = queue.then(job)
    queue = run.catch(() => undefined)
    return run
  }

  const addTransaction = async (tx: Transaction): Promise<Result<void>> => {
    const month = DAY.exec(tx.date)?.[1]
    if (!month) return err('Validation', 'A transaction needs a date as yyyy-mm-dd', 'transactions')
    if (tx.category.trim() === '') return err('Validation', 'A transaction needs a category', 'transactions')
    if (!Number.isFinite(tx.amount)) return err('Validation', 'A transaction needs an amount', 'transactions')

    const current = await store.loadMonth(month)
    if (!current.ok) return current
    const text = appendTransactionRow(current.value.value?.csv ?? null, tx)
    if (text === null) {
      return err('Validation', `The ${month} file has no Date, Category and Amount columns`, 'transactions')
    }
    return store.saveMonths({ [month]: text })
  }

  const renameMonth = async (from: string, to: string, opts: { replace: boolean }): Promise<Result<void>> => {
    if (!MONTH.test(from) || !MONTH.test(to)) return err('Validation', 'A month looks like 2025-05', 'transactions')
    if (from === to) return ok(undefined)

    const source = await store.loadMonth(from)
    if (!source.ok) return source
    if (!source.value.value) return err('NotFound', `There is no data for ${from}`, 'transactions')
    const target = await store.loadMonth(to)
    if (!target.ok) return target
    if (target.value.value && !opts.replace) return err('Conflict', `${to} already has data`, 'transactions')

    // The new month is written before the old one is removed, so a failure never loses the data.
    const written = await store.saveMonths({ [to]: source.value.value.csv })
    if (!written.ok) return written
    return store.deleteMonth(from)
  }

  return {
    listMonths: () => store.listMonths(),
    getMonth: month => store.loadMonth(month),
    saveMonth: (month, csv, opts) => store.saveMonths({ [month]: csv }, opts),
    deleteMonth: month => store.deleteMonth(month),
    addTransaction: tx => inOrder(() => addTransaction(tx)),
    renameMonth: (from, to, opts) => inOrder(() => renameMonth(from, to, opts)),
  }
}
