import { describe, expect, it, vi } from 'vitest'
import type { DomainApi } from '../../api'
import { compose } from '../../app/compose'
import { systemClock } from '../../platform/clock'
import { createIdGenerator } from '../../platform/idGenerator'
import { createPreferenceStore } from '../../platform/preferenceStore'
import type { FileStore } from '../../data/storage/fileStore'
import { diffFiles, openVault, snapshotFiles } from '../golden/vault'
import { readLikePreM7 } from './preM7Reader'

const composeOver = (store: FileStore): DomainApi =>
  compose({
    fileStore: store,
    clock: systemClock,
    ids: createIdGenerator(systemClock),
    prefs: createPreferenceStore(),
    createManifest: true,
  })

/** The files an older app opens, in whatever way it asks for them. */
const opened = (store: FileStore): string[] => {
  const paths: string[] = []
  for (const method of ['readJSON', 'readCSV', 'readBinary', 'exists', 'listFiles'] as const) {
    const original = store[method].bind(store) as (path: string, ...rest: unknown[]) => Promise<unknown>
    vi.spyOn(store, method).mockImplementation(((path: string, ...rest: unknown[]) => {
      paths.push(path)
      return original(path, ...rest)
    }) as never)
  }
  return paths
}

describe.each(['legacy-v0', 'legacy-v0-unknown-fields'])('older app and the %s vault', vault => {
  it('loads a folder written after M7 exactly as it loaded the folder before, and never opens worth.json', async () => {
    const store = openVault(vault)
    const before = await readLikePreM7(store)
    expect(Object.keys(before).length).toBeGreaterThan(20)

    const api = composeOver(store)
    const accounts = await api.accounts.list()
    if (!accounts.ok) throw new Error(accounts.error.message)
    expect((await api.accounts.replace(accounts.value.value)).ok).toBe(true)
    expect(await store.exists('worth.json')).toBe(true)

    const paths = opened(store)
    expect(await readLikePreM7(store)).toEqual(before)
    expect(paths.some(path => path.includes('worth.json'))).toBe(false)
  })

  it('shows an older app an edit made after M7, and only that edit', async () => {
    const store = openVault(vault)
    const before = await readLikePreM7(store)

    const api = composeOver(store)
    expect((await api.profile.update({ name: 'Renamed' })).ok).toBe(true)

    const after = await readLikePreM7(store)
    expect((after['profile.json'] as { name: string }).name).toBe('Renamed')
    expect({ ...after, 'profile.json': null }).toEqual({ ...before, 'profile.json': null })
  })

  it('lets the new app read what an older app writes into a folder that has worth.json, and keeps the manifest', async () => {
    const store = openVault(vault)
    expect((await composeOver(store).profile.update({ name: 'New app' })).ok).toBe(true)
    const manifest = snapshotFiles(store).get('worth.json')
    expect(typeof manifest).toBe('string')

    // An older app writes the file it knows and does not touch worth.json.
    const profile = await store.readJSON<Record<string, unknown>>('profile.json', {})
    await store.writeJSON('profile.json', { ...profile, name: 'Old app' })

    const fresh = composeOver(store)
    const read = await fresh.profile.get()
    expect(read.ok && read.value.value.name).toBe('Old app')
    expect(snapshotFiles(store).get('worth.json')).toBe(manifest)
  })
})

describe('older app and the legacy-v0 vault, both directions', () => {
  it('goes through the new app and back without a data file changing, worth.json being the only new file', async () => {
    const store = openVault('legacy-v0')
    const before = snapshotFiles(store)
    const seenBefore = await readLikePreM7(store)

    const api = composeOver(store)
    const balances = await api.balances.list()
    if (!balances.ok) throw new Error(balances.error.message)
    expect((await api.balances.replace(balances.value.value)).ok).toBe(true)

    expect(diffFiles(before, snapshotFiles(store))).toEqual(['worth.json'])
    expect(await readLikePreM7(store)).toEqual(seenBefore)
  })
})
