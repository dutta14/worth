import type { CategoryRule } from '../../api/modules/budget'
import { DecodeError, VersionError } from '../repositories/fileValueRepository'
import type { ValueCodec } from '../repositories/fileValueRepository'
import { isRecord, joinList, joinRecord, keysOf, splitList, splitRecord } from './extra'
import type { ListExtra, RecordExtra } from './extra'

/*
 * budget/category-rules.json: { schemaVersion: 1, rules: CategoryRule[] }, in the order they apply. A missing file reads
 * as no rules. The file is refused whole, never read partly: a higher schemaVersion is a VersionError
 * (UnsupportedVersion), anything else that is not what this version writes is a DecodeError (Corrupt). A rule of a type
 * this version does not know is kept as it is, extra keys included, and never applied.
 */

export const RULES_SCHEMA_VERSION = 1

const RULES_KEYS = new Set(['schemaVersion', 'rules'])
const RULE_KEYS = keysOf<CategoryRule>({ id: true, match: true, category: true, enabled: true })

/** What category-rules.json holds that the rules do not: its own unknown fields, and those of each rule (by id). */
export interface RulesExtra {
  readonly top: RecordExtra | undefined
  readonly rules: ListExtra
}

function parseRule(raw: unknown): CategoryRule | null {
  if (!isRecord(raw) || !isRecord(raw.match)) return null
  if (typeof raw.id !== 'string' || raw.id === '' || typeof raw.category !== 'string') return null
  if (typeof raw.enabled !== 'boolean') return null
  const { field, type, value } = raw.match
  if (typeof field !== 'string' || typeof type !== 'string') return null
  if (field === 'description' && type === 'contains' && typeof value !== 'string') return null
  return { ...raw, match: { ...raw.match } } as unknown as CategoryRule
}

export const categoryRulesCodec: ValueCodec<readonly CategoryRule[], RulesExtra | undefined> = {
  decode: raw => {
    if (raw === undefined) return { known: [], extra: undefined }
    if (!isRecord(raw)) throw new DecodeError('the category rules are not an object')
    if (typeof raw.schemaVersion === 'number' && raw.schemaVersion > RULES_SCHEMA_VERSION) {
      throw new VersionError('the category rules are from a newer version')
    }
    if (raw.schemaVersion !== RULES_SCHEMA_VERSION || !Array.isArray(raw.rules)) {
      throw new DecodeError('the category rules are not in the expected shape')
    }
    const rules = splitList<unknown>(raw.rules, RULE_KEYS)
    const known = rules.known.map(entry => {
      const rule = parseRule(entry)
      if (rule === null) throw new DecodeError('a category rule is not in the expected shape')
      return rule
    })
    return { known, extra: { top: splitRecord(raw, RULES_KEYS).extra, rules: rules.extra } }
  },
  encode: (rules, extra) =>
    joinRecord({ schemaVersion: RULES_SCHEMA_VERSION, rules: joinList(rules, extra?.rules) }, extra?.top),
}
