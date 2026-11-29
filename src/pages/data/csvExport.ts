import { formatBalanceCsv } from '../../app/calculations'
import { Account, BalanceEntry } from './types'

export const exportCsv = (accounts: Account[], balances: BalanceEntry[]): void => {
  const csv = formatBalanceCsv(accounts, balances)
  if (!csv) return
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `finance-data-${new Date().toISOString().slice(0, 10)}.csv`
  a.click()
  URL.revokeObjectURL(url)
}
