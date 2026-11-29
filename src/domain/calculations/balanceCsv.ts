import type { Account } from '../../api/modules/accounts'
import type { Balance } from '../../api/modules/balances'

const parseRow = (line: string): string[] => {
  const result: string[] = []
  let current = ''
  let inQuotes = false
  for (const ch of line) {
    if (ch === '"') {
      inQuotes = !inQuotes
    } else if (ch === ',' && !inQuotes) {
      result.push(current.trim())
      current = ''
    } else {
      current += ch
    }
  }
  result.push(current.trim())
  return result
}

const parseMonth = (raw: string): string => {
  const isoMatch = raw.match(/^(\d{4})-(\d{1,2})/)
  if (isoMatch) return `${isoMatch[1]}-${isoMatch[2].padStart(2, '0')}`

  const slashMatch = raw.match(/^(\d{1,2})\/(\d{4})/)
  if (slashMatch) return `${slashMatch[2]}-${slashMatch[1].padStart(2, '0')}`

  const d = new Date(raw + ' 1')
  if (!isNaN(d.getTime())) return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`

  return ''
}

/**
 * Appends the accounts and balances found in a spreadsheet-style CSV (institution row, account row, then one row
 * per month) to the existing ones. An existing entry for the same account and month is updated in place, so a
 * caller that holds richer entries (the UI's BalanceEntry) keeps its extra fields on them.
 */
export const parseBalanceCsv = (
  text: string,
  existingAccounts: readonly Account[],
  existingBalances: readonly Balance[],
): { accounts: Account[]; balances: Balance[] } => {
  const lines = text.split(/\r?\n/).filter(l => l.trim())
  // Nothing to import: hand back the very arrays that came in, so callers can tell nothing changed.
  const unchanged = {
    accounts: existingAccounts as Account[],
    balances: existingBalances as Balance[],
  }
  if (lines.length < 3) return unchanged

  const institutionRow = parseRow(lines[0])
  const accountRow = parseRow(lines[1])

  const columns: { institution: string; accountName: string }[] = []
  for (let c = 1; c < Math.max(institutionRow.length, accountRow.length); c++) {
    const inst = institutionRow[c] || ''
    const name = accountRow[c] || ''
    if (name) columns.push({ institution: inst, accountName: name })
  }

  if (columns.length === 0) return unchanged

  let nextAccountId = existingAccounts.length > 0 ? Math.max(...existingAccounts.map(a => a.id)) + 1 : 1
  const newAccounts = [...existingAccounts]
  const columnAccountIds: number[] = []

  for (const col of columns) {
    const newAccount: Account = {
      id: nextAccountId++,
      name: col.accountName,
      type: 'retirement',
      owner: 'primary',
      status: 'active',
      goalType: 'fi',
      nature: 'asset',
      allocation: 'cash',
      institution: col.institution || undefined,
    }
    newAccounts.push(newAccount)
    columnAccountIds.push(newAccount.id)
  }

  const newBalances = [...existingBalances]

  for (let r = 2; r < lines.length; r++) {
    const row = parseRow(lines[r])
    const monthRaw = row[0]
    if (!monthRaw) continue

    const ym = parseMonth(monthRaw)
    if (!ym) continue

    for (let c = 0; c < columnAccountIds.length; c++) {
      const val = row[c + 1]
      if (!val || val.trim() === '') continue
      const balance = parseFloat(val.replace(/[$,]/g, ''))
      if (isNaN(balance)) continue

      const accountId = columnAccountIds[c]
      const existingEntry = newBalances.find(b => b.accountId === accountId && b.month === ym)
      if (existingEntry) {
        existingEntry.balance = balance
      } else {
        newBalances.push({ accountId, month: ym, balance })
      }
    }
  }

  return { accounts: newAccounts, balances: newBalances }
}

const escapeCell = (val: string): string =>
  val.includes(',') || val.includes('"') ? `"${val.replace(/"/g, '""')}"` : val

/** The spreadsheet-style CSV for the given data, or '' when there is no account or no month to write. */
export const formatBalanceCsv = (accounts: readonly Account[], balances: readonly Balance[]): string => {
  const allMonths = [...new Set(balances.map(b => b.month))].sort((a, b) => a.localeCompare(b))
  if (accounts.length === 0 || allMonths.length === 0) return ''

  // Row 1: institutions (blank in col 0)
  const institutionRow = ['', ...accounts.map(a => escapeCell(a.institution || ''))]
  // Row 2: account names
  const accountRow = ['', ...accounts.map(a => escapeCell(a.name))]

  const balanceMap = new Map<string, number>()
  for (const b of balances) balanceMap.set(`${b.accountId}:${b.month}`, b.balance)

  // Data rows: month, then each account balance
  const dataRows = allMonths.map(month => {
    const cells = [
      month,
      ...accounts.map(a => {
        const val = balanceMap.get(`${a.id}:${month}`)
        return val !== undefined ? String(val) : ''
      }),
    ]
    return cells.join(',')
  })

  return [institutionRow.join(','), accountRow.join(','), ...dataRows].join('\n')
}
