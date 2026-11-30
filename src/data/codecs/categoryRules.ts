import type { CategoryRule } from '../../api/modules/budget'
import { DecodeError, VersionError } from '../repositories/fileValueRepository'
import type { ValueCodec } from '../repositories/fileValueRepository'

/*
 * budget/category-rules.json: { schemaVersion: 1, rules: CategoryRule[] }, in the order they apply. A missing file reads
 * as no rules. The file is refused whole, never read partly: a higher schemaVersion is a VersionError
 * (UnsupportedVersion), anything else that is not what this version writes is a DecodeError (Corrupt). A rule of a type
 * this version does not know is kept as it is, extra keys included, and never applied.
 */

export const RULES_SCHEMA_VERSION = 1

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

function parseRule(raw: unknown): CategoryRule | null {
  if (!isRecord(raw) || !isRecord(raw.match)) return null
  if (typeof raw.id !== 'string' || raw.id === '' || typeof raw.category !== 'string') return null
  if (typeof raw.enabled !== 'boolean') return null
  const { field, type, value } = raw.match
  if (typeof field !== 'string' || typeof type !== 'string') return null
  if (field === 'description' && type === 'contains' && typeof value !== 'string') return null
  return { ...raw, match: { ...raw.match } } as unknown as CategoryRule
}

export const categoryRulesCodec: ValueCodec<readonly CategoryRule[]> = {
  decode: raw => {
    if (raw === undefined) return []
    if (!isRecord(raw)) throw new DecodeError('the category rules are not an object')
    if (typeof raw.schemaVersion === 'number' && raw.schemaVersion > RULES_SCHEMA_VERSION) {
      throw new VersionError('the category rules are from a newer version')
    }
    if (raw.schemaVersion !== RULES_SCHEMA_VERSION || !Array.isArray(raw.rules)) {
      throw new DecodeError('the category rules are not in the expected shape')
    }
    return raw.rules.map(entry => {
      const rule = parseRule(entry)
      if (rule === null) throw new DecodeError('a category rule is not in the expected shape')
      return rule
    })
  },
  encode: rules => ({ schemaVersion: RULES_SCHEMA_VERSION, rules }),
}
