import type { BudgetConfigData, BudgetStore } from '../../../api/modules/budget'
import { normalizeGroups } from './groups'

const yearOf = (month: string): number => parseInt(month.split('-')[0], 10)

/** The years a store covers: the ones it names plus the ones its months are in, ascending. */
export const allYearsOf = (store: Pick<BudgetStore, 'years' | 'csvs'>): number[] =>
  [...new Set([...store.years, ...Object.keys(store.csvs).map(yearOf)])].sort((a, b) => a - b)

/** What categories.json holds for a store. */
export const configOf = (store: BudgetStore): BudgetConfigData => ({
  version: 1,
  years: allYearsOf(store),
  categoryGroups: normalizeGroups(store.categoryGroups || []),
})
