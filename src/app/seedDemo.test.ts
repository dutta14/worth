import { describe, expect, it } from 'vitest'
import type { DomainApi } from '../api'
import { err } from '../api/result'
import type { Clock } from '../domain/ports/clock'
import { systemClock } from '../platform/clock'
import { createIdGenerator } from '../platform/idGenerator'
import { createPreferenceStore } from '../platform/preferenceStore'
import { MemoryFileStore } from '../data/storage/adapters/memory'
import { compose } from './compose'
import { seedDemo, seedDemoData } from './seedDemo'

const fixedClock = (iso: string): Clock => ({ now: () => new Date(iso) })

// A small linear congruential generator: the same seed always draws the same numbers.
const seeded = (seed: number) => () => {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
  return seed / 4294967296
}

const apiOver = (store: MemoryFileStore): DomainApi =>
  compose({ fileStore: store, clock: systemClock, ids: createIdGenerator(systemClock), prefs: createPreferenceStore() })

const seedAt = async (iso: string, random: () => number) => {
  const store = new MemoryFileStore()
  await seedDemo(apiOver(store), { clock: fixedClock(iso), random })
  return store
}

const snapshot = async (store: MemoryFileStore, paths: string[]) =>
  Object.fromEntries(await Promise.all(paths.map(async path => [path, await store.readCSV(path)])))

describe('seedDemo', () => {
  it('writes the full demo dataset through the API', async () => {
    const store = await seedAt('2026-08-27T12:00:00.000Z', () => 0.9)
    const api = apiOver(store)

    await expect(store.readJSON('profile.json', null)).resolves.toEqual(
      expect.objectContaining({ name: 'Alex', partner: expect.objectContaining({ name: 'Sam' }) }),
    )
    await expect(store.readJSON('goals.json', null)).resolves.toEqual(
      expect.objectContaining({
        financialGoals: expect.arrayContaining([expect.objectContaining({ goalName: 'Early Retirement' })]),
      }),
    )
    await expect(store.readJSON('accounts.json', [])).resolves.toHaveLength(5)
    await expect(store.exists('balances/2016.csv')).resolves.toBe(true)
    await expect(store.exists('balances/2026.csv')).resolves.toBe(true)
    await expect(store.exists('transactions/2024/2024-01.csv')).resolves.toBe(true)
    await expect(store.exists('transactions/2026/2026-08.csv')).resolves.toBe(true)
    await expect(store.exists('transactions/2026/2026-09.csv')).resolves.toBe(false)
    const targets = await api.budget.getTargets()
    expect(targets.ok && Object.keys(targets.value.value.groups).sort()).toEqual([
      'food',
      'housing',
      'personal',
      'transport',
    ])
    await expect(store.readJSON('taxes/templates.json', [])).resolves.toEqual(
      expect.arrayContaining([expect.objectContaining({ name: 'Standard Filing' })]),
    )
    await expect(store.exists('taxes/2025.json')).resolves.toBe(true)
    await expect(store.exists('taxes/2026.json')).resolves.toBe(true)
    await expect(store.readJSON('allocation.json', [])).resolves.toHaveLength(2)
    await expect(store.readJSON('fi-simulations.json', [])).resolves.toEqual(
      expect.arrayContaining([expect.objectContaining({ name: 'Base Case', lastYear: 2025 })]),
    )
    await expect(store.readJSON('savings-tracker-overrides.json', null)).resolves.toEqual({})
  })

  it('saves the category groups the way the app does', async () => {
    const store = await seedAt('2026-08-27T12:00:00.000Z', () => 0.9)
    const config = await apiOver(store).budget.getConfig()

    expect(config.ok && config.value.value.years).toEqual([2024, 2025, 2026])
    expect(config.ok && config.value.value.categoryGroups.map(group => group.id)).toEqual(
      expect.arrayContaining(['housing', 'income', 'others', 'removed']),
    )
  })

  it('draws the same dataset for the same seed and another one for another seed', async () => {
    const paths = ['transactions/2025/2025-03.csv', 'balances/2025.csv']
    const first = await snapshot(await seedAt('2026-08-27T12:00:00.000Z', seeded(7)), paths)
    const again = await snapshot(await seedAt('2026-08-27T12:00:00.000Z', seeded(7)), paths)
    const other = await snapshot(await seedAt('2026-08-27T12:00:00.000Z', seeded(8)), paths)

    expect(first['transactions/2025/2025-03.csv'].length).toBeGreaterThan(5)
    expect(again).toEqual(first)
    expect(other).not.toEqual(first)
  })

  it('also seeds valid data when the optional random branches are skipped', async () => {
    const store = await seedAt('2026-02-14T12:00:00.000Z', () => 0.1)

    const january = await store.readCSV('transactions/2024/2024-01.csv')
    const current = await store.readCSV('transactions/2026/2026-02.csv')
    const taxes2026 = await store.readJSON<Record<string, unknown>>('taxes/2026.json', {})

    expect(january[0]).toEqual(['Date', 'Category', 'Amount'])
    expect(current.length).toBeGreaterThan(5)
    expect(Object.keys(taxes2026)).toContain('items')
  })

  it('stops with a message when the API refuses a write', async () => {
    const api = apiOver(new MemoryFileStore())
    const refusing = {
      ...api,
      profile: { ...api.profile, update: async () => err('Validation', 'not today', 'profile') },
    } as DomainApi

    await expect(seedDemo(refusing, { clock: systemClock, random: () => 0.5 })).rejects.toThrow(
      'Demo seeding failed: not today',
    )
  })
})

describe('seedDemoData', () => {
  it('seeds a store from the given random function', async () => {
    const store = new MemoryFileStore()

    await seedDemoData(store, () => 0.5)

    await expect(store.readJSON('accounts.json', [])).resolves.toHaveLength(5)
    await expect(store.exists('budget/targets.json')).resolves.toBe(true)
  })
})
