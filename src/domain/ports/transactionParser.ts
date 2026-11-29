import type { Transaction } from '../../api/modules/transactions'

/** Turns one month's CSV text into transactions; throws when the CSV has no usable header. */
export type ParseTransactions = (csv: string) => ReadonlyArray<Pick<Transaction, 'category' | 'amount'>>
