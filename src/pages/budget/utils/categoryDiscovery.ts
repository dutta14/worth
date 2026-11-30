import type { BudgetStore } from '../types'
import { getExpenseGroups, getIncomeGroups, updateGlobalCategoryGroups } from './budgetStorage'
import { parseCSVLine } from './csvParser'
import {
  INCOME_OTHERS_GROUP_ID,
  OTHERS_GROUP_ID,
  addCategoriesToGroup,
  discoverCategories,
  mergeGroupsByType,
  type DiscoveryItem,
} from '../../../app/budgetRules'

export {
  INCOME_OTHERS_GROUP_ID,
  OTHERS_GROUP_ID,
  REMOVED_GROUP_ID,
  addCategoriesToGroup,
  discoverCategories,
  mergeGroupsByType,
} from '../../../app/budgetRules'
export type { DiscoveredCategories, DiscoveryItem } from '../../../app/budgetRules'

/*
 * TODO(M6.D): delete with useBudget.uploadCSV. The Domain's own addDiscoveredCategories serves imports; this one stays
 * for the budget page's CSV upload, which still edits the in-memory store with the group rules of budgetStorage.
 */
/** Adds newly discovered categories to the "Others" group of the matching type. */
export function addDiscoveredCategories(
  store: BudgetStore,
  items: DiscoveryItem[],
): { store: BudgetStore; newCategories: string[] } {
  const { expense, income } = discoverCategories(store.categoryGroups || [], items)
  let next = store

  if (expense.length > 0) {
    const expenseGroups = addCategoriesToGroup(getExpenseGroups(next.categoryGroups || []), OTHERS_GROUP_ID, expense)
    next = updateGlobalCategoryGroups(next, mergeGroupsByType(next.categoryGroups || [], expenseGroups, 'expense'))
  }
  if (income.length > 0) {
    const incomeGroups = addCategoriesToGroup(
      getIncomeGroups(store.categoryGroups || []),
      INCOME_OTHERS_GROUP_ID,
      income,
    ).map(group => ({ ...group, type: 'income' as const }))
    next = updateGlobalCategoryGroups(next, mergeGroupsByType(next.categoryGroups || [], incomeGroups, 'income'))
  }

  return { store: next, newCategories: [...expense, ...income] }
}

/** Transaction count per category across every year's CSV; categories without transactions are absent. */
export function countTransactionsByCategory(csvs: BudgetStore['csvs']): Map<string, number> {
  const counts = new Map<string, number>()
  for (const csvData of Object.values(csvs)) {
    const lines = csvData.csv.split(/\r?\n/)
    if (lines.length < 2) continue
    const catIdx = parseCSVLine(lines[0])
      .map(h => h.trim().toLowerCase())
      .findIndex(h => h === 'category')
    if (catIdx === -1) continue
    for (let i = 1; i < lines.length; i++) {
      if (!lines[i].trim()) continue
      const category = parseCSVLine(lines[i])[catIdx]?.trim()
      if (category) counts.set(category, (counts.get(category) ?? 0) + 1)
    }
  }
  return counts
}
