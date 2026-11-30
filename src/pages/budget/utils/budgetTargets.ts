/**
 * Pure calculation core for category budget targets (docs/specs/category-budget-targets.md).
 * No React, no I/O. "Now" is always injected as a month key so results are deterministic.
 */

import type { BudgetTargetsFile, GroupTargetRecord, TargetEntry } from '../../../api/modules/budget'
import {
  MAX_TARGET,
  TARGETS_FILE_VERSION,
  emptyTargetsFile,
  normalizeTargetsFile,
  toCents,
} from '../../../app/budgetRules'

export type { BudgetTargetsFile, GroupTargetRecord, TargetEntry }
export type MonthKey = string // 'YYYY-MM'

export type TargetStatus = 'over' | 'under' | 'on-target'

export interface TargetResult {
  status: TargetStatus
  inProgress: boolean
  /** Absolute difference in whole dollars, the number shown to the user. */
  deltaDollars: number
  targetDollars: number
  spendDollars: number
  monthsCounted: number
  monthsInPeriod: number
}

export type ParsedTarget =
  | { ok: true; value: number | null } // null = clear
  | { ok: false; reason: 'invalid' | 'negative' | 'too-large' }

// The file's validation rules live in the Domain; the calculations below use them through the composition root.
export { TARGETS_FILE_VERSION, MAX_TARGET, emptyTargetsFile, normalizeTargetsFile }

const AMOUNT_INPUT = /^\$?(\d{1,3}(?:,\d{3})+|\d+)(\.\d{1,2})?$/

const dollarFormat = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  maximumFractionDigits: 0,
})

export const formatTargetAmount = (dollars: number): string => dollarFormat.format(dollars)

// Whole dollars from integer cents, half away from zero. Never returns -0.
const centsToDollars = (cents: number): number => {
  const abs = Math.floor((Math.abs(cents) + 50) / 100)
  return cents < 0 && abs > 0 ? -abs : abs
}

export function parseTargetInput(raw: string): ParsedTarget {
  const text = raw.trim()
  if (text === '') return { ok: true, value: null }

  if (text.startsWith('-')) {
    return AMOUNT_INPUT.test(text.slice(1)) ? { ok: false, reason: 'negative' } : { ok: false, reason: 'invalid' }
  }

  const match = AMOUNT_INPUT.exec(text)
  if (!match) return { ok: false, reason: 'invalid' }

  const value = Number(match[1].replace(/,/g, '') + (match[2] ?? ''))
  if (value > MAX_TARGET) return { ok: false, reason: 'too-large' }
  return { ok: true, value }
}

export function monthlyTargetFor(rec: GroupTargetRecord | undefined, month: MonthKey): number | null {
  if (!rec) return null
  let monthly: number | null = null
  for (const entry of rec.history) {
    if (entry.from !== null && entry.from > month) break
    monthly = entry.monthly
  }
  return monthly
}

const dropRepeatedValues = (history: TargetEntry[]): TargetEntry[] =>
  history.filter((entry, i) => i === 0 || entry.monthly !== history[i - 1].monthly)

/**
 * Returns a new file with `value` (null = clear) in effect from `nowMonth` on. Entries before
 * `nowMonth` are kept as they are; the input is never mutated.
 */
export function setGroupTarget(
  file: BudgetTargetsFile,
  groupId: string,
  label: string,
  value: number | null,
  nowMonth: MonthKey,
): BudgetTargetsFile {
  const existing = Object.hasOwn(file.groups, groupId) ? file.groups[groupId] : undefined
  const { [groupId]: _previous, ...others } = file.groups
  const withRecord = (record: GroupTargetRecord): BudgetTargetsFile => ({
    ...file,
    groups: { ...others, [groupId]: record },
  })

  if (!existing || existing.history.length === 0) {
    if (value === null) return { ...file, groups: others }
    return withRecord({ label, history: [{ from: null, monthly: value }] })
  }

  const onlyAlways = existing.history.length === 1 && existing.history[0].from === null
  if (value === null && onlyAlways) return { ...file, groups: others }

  const earlier = existing.history.filter(entry => entry.from === null || entry.from < nowMonth)
  const history = dropRepeatedValues([...earlier, { from: nowMonth, monthly: value }])
  if (history.every(entry => entry.monthly === null)) return { ...file, groups: others }
  return withRecord({ label, history })
}

export function pruneTargets(file: BudgetTargetsFile, validGroupIds: ReadonlySet<string>): BudgetTargetsFile {
  const kept = Object.entries(file.groups).filter(([id]) => validGroupIds.has(id))
  if (kept.length === Object.keys(file.groups).length) return file
  return { ...file, groups: Object.fromEntries(kept) }
}

/**
 * Compares a group's net spend with its target over `monthKeys` (12 for a year, 3 for a quarter,
 * 1 for a month). Only months that have data and an effective target count, on both sides.
 * Returns null when no month counts.
 */
export function evaluatePeriod(args: {
  record: GroupTargetRecord | undefined
  monthKeys: readonly MonthKey[]
  monthsWithData: ReadonlySet<MonthKey>
  signedNetFor: (month: MonthKey) => number
  nowMonth: MonthKey
}): TargetResult | null {
  const { record, monthKeys, monthsWithData, signedNetFor, nowMonth } = args

  let targetCents = 0
  let spendCents = 0
  let monthsCounted = 0
  let inProgress = false

  for (const month of monthKeys) {
    if (!monthsWithData.has(month)) continue
    const monthly = monthlyTargetFor(record, month)
    if (monthly === null) continue
    targetCents += toCents(monthly)
    spendCents += -toCents(signedNetFor(month)) || 0
    monthsCounted += 1
    if (month === nowMonth) inProgress = true
  }

  if (monthsCounted === 0) return null

  const targetDollars = centsToDollars(targetCents)
  const spendDollars = centsToDollars(spendCents)
  const delta = spendDollars - targetDollars
  const status: TargetStatus = delta > 0 ? 'over' : delta < 0 ? 'under' : 'on-target'

  return {
    status,
    inProgress,
    deltaDollars: Math.abs(delta),
    targetDollars,
    spendDollars,
    monthsCounted,
    monthsInPeriod: monthKeys.length,
  }
}

export function formatTargetStatus(r: TargetResult): { text: string; icon: 'up' | 'down' | 'check' } {
  const amount = formatTargetAmount(r.deltaDollars)
  switch (r.status) {
    case 'over':
      return { text: `${amount} over`, icon: 'up' }
    case 'under':
      return { text: `${amount} ${r.inProgress ? 'left' : 'under'}`, icon: 'down' }
    case 'on-target':
      return { text: 'On target', icon: 'check' }
  }
}

export function summarizeGroups(results: ReadonlyArray<TargetResult | null>): { evaluated: number; over: number } {
  let evaluated = 0
  let over = 0
  for (const result of results) {
    if (!result) continue
    evaluated += 1
    if (result.status === 'over') over += 1
  }
  return { evaluated, over }
}

/**
 * A category counts as spending when any month of the year is negative; categories that are positive all
 * year (reimbursements, cashback, misfiled income) are ignored. Shared by the Budget table and the Home
 * line so both compare the same spend with a target.
 */
export const isExpenseCategory = (monthlySums: Readonly<Record<MonthKey, number>> | undefined): boolean =>
  Object.values(monthlySums ?? {}).some(value => value < 0)

/** Signed per-category totals (expenses negative), summed in integer cents. */
export function sumByCategory(
  txs: ReadonlyArray<{ category: string; amount: number }>,
  excluded: ReadonlySet<string>,
): Record<string, number> {
  const cents = new Map<string, number>()
  for (const tx of txs) {
    if (excluded.has(tx.category) || !Number.isFinite(tx.amount)) continue
    cents.set(tx.category, (cents.get(tx.category) ?? 0) + toCents(tx.amount))
  }
  return Object.fromEntries([...cents].map(([category, total]) => [category, total / 100]))
}
