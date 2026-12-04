/**
 * storage.ts — Typed localStorage access with schema validation.
 *
 * Provides `getStorageItem()` / `setStorageItem()` for non-sensitive keys
 * with type safety, validation, and safe fallbacks.
 *
 * User data (accounts, balances, goals, budgets, taxes) lives in the
 * user-selected data folder via FileStore. This module is only for the
 * small UI-preference keys that stay in plain localStorage.
 *
 * A `storage-schema-version` key is written on first load for future
 * migration support.
 */

// ── Schema version ────────────────────────────────────────────

const SCHEMA_VERSION_KEY = 'storage-schema-version'
const CURRENT_SCHEMA_VERSION = 1

/**
 * Ensure the schema version key is present.
 * Call once at app startup (e.g. in main.tsx).
 */
export function initStorageSchema(): void {
  const stored = Number(localStorage.getItem(SCHEMA_VERSION_KEY) || '0')
  const version = Number.isNaN(stored) ? 0 : stored

  if (version < CURRENT_SCHEMA_VERSION) {
    // Future: run migrations here based on `version`
    localStorage.setItem(SCHEMA_VERSION_KEY, String(CURRENT_SCHEMA_VERSION))
  }
}

// ── Storage schema (non-sensitive keys only) ──────────────────

export interface StorageSchema {
  darkMode: string // '0' | '1'
  accentTheme: string
  fiTheme: string // legacy, migrates to accentTheme
  allowCsvImport: string // '0' | '1'
  'goal-view-mode': string // 'grid' | 'list'
  'home-card-order': number[]
  'sidebar-open-groups': string[]
  'onboarding-dismissed': string // '0' | '1'
  'worth-audience': string // landing page view: 'users' | 'developers'
  'checkin-snooze': { month: string; until: string } | null // month 'YYYY-MM', until local 'YYYY-MM-DD'
  'lab-pdf-to-csv': string // '0' | '1'
  'flag-client-id': string
  'flag-overrides': Record<string, unknown>
  'flag-rollout-cache': { config: unknown; fetchedAt: number } | null
  /** Parsed JSON; the Domain validates and clamps it. */
  'goal-growth-settings': unknown
  [key: `goal-growth-override-${number}`]: unknown
  [key: `gw-growth-override-${number}`]: unknown
}

// ── Validators ────────────────────────────────────────────────

type Validator = (val: unknown) => boolean

function isStringOneOf(...values: string[]): Validator {
  return (v: unknown) => typeof v === 'string' && values.includes(v)
}

function isNonEmptyString(v: unknown): boolean {
  return typeof v === 'string' && v.length > 0
}

function isCardOrder(v: unknown): boolean {
  return Array.isArray(v) && v.length === 5 && v.every((n: unknown) => typeof n === 'number' && n >= 0 && n <= 4)
}

function isCheckInSnooze(v: unknown): boolean {
  if (typeof v !== 'object' || v === null) return false
  const obj = v as Record<string, unknown>
  return (
    typeof obj.month === 'string' &&
    /^\d{4}-(0[1-9]|1[0-2])$/.test(obj.month) &&
    typeof obj.until === 'string' &&
    /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(obj.until)
  )
}

function isStringArray(v: unknown): boolean {
  return Array.isArray(v) && v.every((s: unknown) => typeof s === 'string')
}

function isRecord(v: unknown): boolean {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

function isFlagCache(v: unknown): boolean {
  if (typeof v !== 'object' || v === null) return false
  const obj = v as Record<string, unknown>
  return 'config' in obj && typeof obj.fetchedAt === 'number'
}

const validators: Partial<Record<string, Validator>> = {
  darkMode: isStringOneOf('0', '1'),
  allowCsvImport: isStringOneOf('0', '1'),
  'onboarding-dismissed': isStringOneOf('0', '1'),
  'worth-audience': isStringOneOf('users', 'developers'),
  'lab-pdf-to-csv': isStringOneOf('0', '1'),
  'goal-view-mode': isStringOneOf('grid', 'list'),
  accentTheme: isNonEmptyString,
  fiTheme: isNonEmptyString,
  'home-card-order': isCardOrder,
  'sidebar-open-groups': isStringArray,
  'checkin-snooze': isCheckInSnooze,
  'flag-client-id': isNonEmptyString,
  'flag-overrides': isRecord,
  'flag-rollout-cache': isFlagCache,
  'goal-growth-settings': isRecord,
}

// ── Which keys store JSON vs raw strings ──────────────────────

const JSON_KEYS = new Set<string>([
  'home-card-order',
  'sidebar-open-groups',
  'checkin-snooze',
  'flag-overrides',
  'flag-rollout-cache',
  'goal-growth-settings',
])

const JSON_KEY_PREFIXES = ['goal-growth-override-', 'gw-growth-override-']

function isJsonKey(key: string): boolean {
  return JSON_KEYS.has(key) || JSON_KEY_PREFIXES.some(prefix => key.startsWith(prefix))
}

// ── Public API ────────────────────────────────────────────────

/**
 * Read a non-sensitive key from localStorage with type safety and validation.
 * Returns `fallback` if the key is missing, corrupt, or fails validation.
 */
export function getStorageItem<K extends keyof StorageSchema>(key: K, fallback: StorageSchema[K]): StorageSchema[K] {
  try {
    const raw = localStorage.getItem(key)
    if (raw === null) return fallback

    let parsed: unknown
    if (isJsonKey(key)) {
      parsed = JSON.parse(raw)
    } else {
      parsed = raw
    }

    const validate = validators[key]
    if (validate && !validate(parsed)) {
      console.warn(`[storage] Invalid data for key "${key}", using fallback`)
      return fallback
    }

    return parsed as StorageSchema[K]
  } catch {
    console.warn(`[storage] Failed to parse key "${key}", using fallback`)
    return fallback
  }
}

/**
 * Write a non-sensitive key to localStorage.
 * JSON keys are serialized; string keys are written directly.
 */
export function setStorageItem<K extends keyof StorageSchema>(key: K, value: StorageSchema[K]): void {
  if (isJsonKey(key)) {
    localStorage.setItem(key, JSON.stringify(value))
  } else {
    localStorage.setItem(key, value as string)
  }
}

/**
 * Remove a non-sensitive key from localStorage.
 */
export function removeStorageItem<K extends keyof StorageSchema>(key: K): void {
  localStorage.removeItem(key)
}
