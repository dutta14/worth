export interface LegacyColumns {
  dateIdx: number
  catIdx: number
  amtIdx: number
  descIdx: number
}

/** Locates the Date, Category, Amount and Description columns of a lowercased, trimmed header row; -1 when absent. */
export function findLegacyColumns(headers: string[]): LegacyColumns {
  const dateIdx = headers.findIndex(h => h === 'date')
  const catIdx = headers.findIndex(h => h === 'category')
  const amtIdx = headers.findIndex(h => h === 'amount')
  let descIdx = headers.findIndex(
    h =>
      h === 'description' ||
      h === 'merchant' ||
      h === 'merchant name' ||
      h === 'original statement' ||
      h === 'notes' ||
      h === 'note' ||
      h === 'memo' ||
      h === 'payee' ||
      h === 'narration' ||
      h === 'details' ||
      h === 'transaction description' ||
      h === 'particulars' ||
      h === 'reference',
  )

  // Fallback: if no recognized description header but exactly one extra column, use it
  if (descIdx === -1 && headers.length === 4) {
    const knownIndices = new Set([dateIdx, catIdx, amtIdx])
    descIdx = headers.findIndex((_h, i) => !knownIndices.has(i))
  }

  return { dateIdx, catIdx, amtIdx, descIdx }
}
