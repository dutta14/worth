import type { BudgetStore, CategoryGroup } from '../../../api/modules/budget'
import { getExpenseGroups, getIncomeGroups } from './groups'

const updateMergedGroups = (groups: CategoryGroup[], sourceSet: Set<string>, targetName: string): CategoryGroup[] => {
  const targetGroupId = groups.find(g => g.categories.includes(targetName))?.id

  return groups.map(g => {
    const hasSources = g.categories.some(c => sourceSet.has(c))
    const hasTarget = g.categories.includes(targetName)
    if (!hasSources && !hasTarget) return g

    let categories = g.categories.filter(c => !sourceSet.has(c))
    if (hasSources && !hasTarget && !targetGroupId) {
      categories = [...categories, targetName]
    }

    return { ...g, categories: [...new Set(categories)] }
  })
}

/**
 * The store with every source category merged into the target: the category column of every month is rewritten and
 * the sources leave the groups. Null when there is nothing to merge (the target is the only source). The rewrite
 * splits rows on commas, as it always has.
 */
export function mergeCategoriesInStore(
  store: BudgetStore,
  sourceCategories: readonly string[],
  targetName: string,
): BudgetStore | null {
  const sourceSet = new Set(sourceCategories.filter(c => c !== targetName))
  if (sourceSet.size === 0) return null

  // Rewrite CSV texts: replace source category names with target
  const newCsvs = { ...store.csvs }
  Object.entries(newCsvs).forEach(([key, csvData]) => {
    const lines = csvData.csv.split(/\r?\n/)
    if (lines.length < 2) return
    const headers = lines[0]
      .toLowerCase()
      .split(',')
      .map(h => h.trim())
    const catIdx = headers.findIndex(h => h === 'category')
    if (catIdx === -1) return

    let changed = false
    const newLines = [lines[0]]
    for (let i = 1; i < lines.length; i++) {
      const line = lines[i]
      if (!line.trim()) {
        newLines.push(line)
        continue
      }
      // Simple CSV field replacement for the category column
      const parts = line.split(',')
      const cat = parts[catIdx]?.trim().replace(/^"|"$/g, '')
      if (cat && sourceSet.has(cat)) {
        parts[catIdx] = targetName
        changed = true
      }
      newLines.push(parts.join(','))
    }
    if (changed) {
      newCsvs[key] = { ...csvData, csv: newLines.join('\n') }
    }
  })

  // Update groups in both sections: remove source categories; target stays in its original group only
  const expenseGroups = getExpenseGroups(store.categoryGroups || [])
  const incomeGroups = getIncomeGroups(store.categoryGroups || [])

  return {
    ...store,
    csvs: newCsvs,
    categoryGroups: [
      ...updateMergedGroups(expenseGroups, sourceSet, targetName),
      ...updateMergedGroups(incomeGroups, sourceSet, targetName).map(group => ({
        ...group,
        type: 'income' as const,
      })),
    ],
  }
}
