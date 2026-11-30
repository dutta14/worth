import type { BudgetConfigData, BudgetSummary, BudgetTargetsFile, CategoryGroup } from '../../api/modules/budget'
import { DecodeError } from '../repositories/fileValueRepository'
import type { ValueCodec } from '../repositories/fileValueRepository'

/*
 * budget/categories.json: { version, years, categoryGroups }. A missing file, or one that is not an object, reads as
 * an empty config. The codec only parses: normalizing the groups (fallback groups, no duplicates) is the Domain's job.
 */

const cloneGroup = (group: CategoryGroup): CategoryGroup => {
  const base = { id: group.id, name: group.name, categories: [...group.categories] }
  return group.type === 'income' || group.id === 'income-others' ? { ...base, type: 'income' } : base
}

/** Merges groups with the same id: later names win, income wins over expense, categories are united in order. */
const mergeGroupCollections = (collections: CategoryGroup[][]): CategoryGroup[] => {
  const merged = new Map<string, CategoryGroup>()
  collections.flat().forEach(group => {
    const normalized = cloneGroup(group)
    const existing = merged.get(normalized.id)
    if (existing) {
      merged.set(normalized.id, {
        ...existing,
        name: normalized.name || existing.name,
        type: normalized.type === 'income' ? 'income' : existing.type,
        categories: [...new Set([...existing.categories, ...normalized.categories])],
      })
      return
    }
    merged.set(normalized.id, normalized)
  })
  return [...merged.values()]
}

/** Older files kept the income groups apart in `incomeCategoryGroups`; they are read as income groups. */
const legacyIncomeGroups = (value: unknown): CategoryGroup[] => {
  if (!Array.isArray(value)) return []
  return value.flatMap(group => {
    if (!group || typeof group !== 'object') return []
    const current = group as Partial<CategoryGroup>
    if (typeof current.id !== 'string' || typeof current.name !== 'string' || !Array.isArray(current.categories)) {
      return []
    }
    return [{ id: current.id, name: current.name, categories: current.categories, type: 'income' as const }]
  })
}

const asArray = <T>(value: unknown, what: string): T[] => {
  if (value === undefined || value === null || value === false || value === 0 || value === '') return []
  if (!Array.isArray(value)) throw new DecodeError(`${what} is not a list`)
  return value as T[]
}

export const categoriesCodec: ValueCodec<BudgetConfigData> = {
  decode: raw => {
    if (!raw || typeof raw !== 'object') return { version: 1, years: [], categoryGroups: [] }
    const file = raw as Record<string, unknown>
    return {
      version: (file.version as number) || 1,
      years: asArray<number>(file.years, 'years'),
      categoryGroups: mergeGroupCollections([
        asArray<CategoryGroup>(file.categoryGroups, 'categoryGroups'),
        legacyIncomeGroups(file.incomeCategoryGroups),
      ]),
    }
  },
  encode: config => ({ version: config.version, years: config.years, categoryGroups: config.categoryGroups }),
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/*
 * budget/targets.json: { version: 1, groups: {...} }. The shape is checked here (an object, a version this build
 * knows, a groups object); the Domain drops the malformed entries. A missing file reads as no targets.
 */
export const targetsCodec: ValueCodec<BudgetTargetsFile> = {
  decode: raw => {
    if (raw === undefined) return { version: 1, groups: {} }
    if (!isRecord(raw)) throw new DecodeError('targets are not an object')
    if (raw.version !== undefined && raw.version !== 1)
      throw new DecodeError('targets have a version this build does not know')
    if (!isRecord(raw.groups)) throw new DecodeError('targets have no groups')
    return { version: 1, groups: raw.groups as BudgetTargetsFile['groups'] }
  },
  encode: targets => ({ version: targets.version, groups: targets.groups }),
}

/** budget/summary-cache.json is a derived cache: anything that is not an object reads as no summary. */
export const decodeSummary = (raw: unknown): BudgetSummary | null =>
  isRecord(raw) ? (raw as unknown as BudgetSummary) : null
