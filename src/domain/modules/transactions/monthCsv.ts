import type { Transaction } from '../../../api/modules/transactions'

/** The header a month file gets when it is created by adding a transaction. */
export const CANONICAL_HEADER = ['Date', 'Category', 'Amount', 'Description']

/** Splits one CSV line; quotes group a cell and `""` is a literal quote. */
const splitLine = (line: string): string[] => {
  const cells: string[] = []
  let current = ''
  let inQuotes = false
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]
    if (inQuotes) {
      if (ch === '"' && line[i + 1] === '"') {
        current += '"'
        i++
      } else if (ch === '"') {
        inQuotes = false
      } else {
        current += ch
      }
    } else if (ch === '"') {
      inQuotes = true
    } else if (ch === ',') {
      cells.push(current)
      current = ''
    } else {
      current += ch
    }
  }
  cells.push(current)
  return cells
}

const escapeCell = (cell: string): string => (/[",\r\n]/.test(cell) ? `"${cell.replace(/"/g, '""')}"` : cell)

const joinRow = (cells: readonly string[]): string => cells.map(escapeCell).join(',')

const DESCRIPTION_HEADERS = new Set([
  'description',
  'merchant',
  'merchant name',
  'original statement',
  'notes',
  'note',
  'memo',
  'payee',
  'narration',
  'details',
  'transaction description',
  'particulars',
  'reference',
])

interface Columns {
  date: number
  category: number
  amount: number
  description: number
}

/** The columns the budget reads, found the way it finds them; -1 when absent. */
const findColumns = (header: readonly string[]): Columns => {
  const names = header.map(cell => cell.trim().toLowerCase())
  const date = names.indexOf('date')
  const category = names.indexOf('category')
  const amount = names.indexOf('amount')
  let description = names.findIndex(name => DESCRIPTION_HEADERS.has(name))
  // One unnamed extra column in a four column file is the description.
  if (description === -1 && names.length === 4) {
    description = names.findIndex((_, i) => ![date, category, amount].includes(i))
  }
  return { date, category, amount, description }
}

const rowOf = (width: number, at: Columns, tx: Transaction): string => {
  const row = Array.from({ length: width }, () => '')
  row[at.date] = tx.date
  row[at.category] = tx.category
  row[at.amount] = String(tx.amount)
  if (at.description >= 0) row[at.description] = tx.description ?? ''
  return joinRow(row)
}

/**
 * The text of a month file with one more row at the end, in the file's own column order; every existing byte stays
 * as it is. A new (or blank) file gets the canonical header. A file without a description column gets one in its
 * header so the description is not lost (its existing rows simply stay shorter). Null when the file has no Date,
 * Category and Amount header, because the row would then not read back as what was added.
 */
export const appendTransactionRow = (existing: string | null, tx: Transaction): string | null => {
  if (existing === null || existing.trim() === '') {
    return `${joinRow(CANONICAL_HEADER)}\n${rowOf(4, { date: 0, category: 1, amount: 2, description: 3 }, tx)}`
  }

  const headerEnd = existing.search(/\r?\n/)
  const headerLine = headerEnd === -1 ? existing : existing.slice(0, headerEnd)
  const header = splitLine(headerLine)
  const columns = findColumns(header)
  if (columns.date === -1 || columns.category === -1 || columns.amount === -1) return null

  let text = existing
  let width = header.length
  if (columns.description === -1) {
    columns.description = header.length
    width = header.length + 1
    text = `${joinRow([...header, 'Description'])}${headerEnd === -1 ? '' : existing.slice(headerEnd)}`
  }
  return `${text.endsWith('\n') ? text : `${text}\n`}${rowOf(width, columns, tx)}`
}
