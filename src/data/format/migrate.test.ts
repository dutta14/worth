import { describe, expect, it } from 'vitest'
import type { Clock } from '../../domain/ports/clock'
import { MemoryFileStore } from '../../utils/memoryFileStore'
import { FileStoreAdapter } from '../storage/adapters/fileStoreAdapter'
import { MIGRATIONS, runMigrations, type Migration } from './migrate'
import { readManifest } from './manifest'

const clock: Clock = { now: () => new Date('2026-12-01T00:00:00.000Z') }
const manifestAt = (major: number) => ({ formatVersion: { major, minor: 0 }, modules: { accounts: 1 } })

const setup = () => {
  const store = new MemoryFileStore()
  void store.writeJSON('accounts.json', [{ id: 1, name: 'old' }])
  void store.writeJSON('goals.json', { financialGoals: [] })
  return { store, storage: new FileStoreAdapter(store) }
}

/** A synthetic migration that exists only in this test: it renames a field of accounts.json. */
const renameName: Migration = {
  from: 1,
  modules: { accounts: 2 },
  touches: async () => ['accounts.json', 'missing.json'],
  apply: async storage => {
    const bytes = await storage.read('accounts.json')
    const rows = JSON.parse(new TextDecoder().decode(bytes!)) as { name: string }[]
    await storage.write(
      'accounts.json',
      new TextEncoder().encode(JSON.stringify(rows.map(({ name, ...rest }) => ({ ...rest, label: name })))),
    )
  },
}

describe('runMigrations', () => {
  it('ships with no migrations', () => {
    expect(MIGRATIONS).toEqual([])
  })

  it('does nothing when the vault is already at the target', async () => {
    const { storage } = setup()
    const result = await runMigrations({
      storage,
      clock,
      manifest: manifestAt(1),
      target: 1,
      backup: () => Promise.reject(new Error('unused')),
    })
    expect(result).toEqual({ ok: true, value: { major: 1, backedUp: [] } })
  })

  it('backs up each touched file before it is changed, applies the step and records the new format', async () => {
    const { storage, store } = setup()
    const order: string[] = []
    const result = await runMigrations({
      storage,
      clock,
      manifest: manifestAt(1),
      target: 2,
      migrations: [{ ...renameName, apply: async s => (order.push('apply'), renameName.apply(s)) }],
      backup: async (path, bytes) => {
        order.push(`backup ${path}`)
        expect(new TextDecoder().decode(bytes)).toContain('"name": "old"')
      },
    })
    expect(result).toEqual({ ok: true, value: { major: 2, backedUp: ['accounts.json'] } })
    expect(order).toEqual(['backup accounts.json', 'apply'])
    expect(await store.readJSON('accounts.json', null)).toEqual([{ id: 1, label: 'old' }])
    const manifest = await readManifest(storage)
    expect(manifest.kind === 'present' && manifest.manifest.formatVersion).toEqual({ major: 2, minor: 0 })
    expect(manifest.kind === 'present' && manifest.manifest.modules.accounts).toBe(2)
  })

  it('changes nothing when a backup cannot be saved', async () => {
    const { storage, store } = setup()
    const result = await runMigrations({
      storage,
      clock,
      manifest: manifestAt(1),
      target: 2,
      migrations: [renameName],
      backup: () => Promise.reject(new Error('disk full')),
    })
    expect(result).toMatchObject({ ok: false, error: { code: 'Unavailable' } })
    expect(await store.readJSON('accounts.json', null)).toEqual([{ id: 1, name: 'old' }])
    expect(await store.readJSON('worth.json', null)).toBeNull()
  })

  it('runs the steps in order from format 0', async () => {
    const { storage } = setup()
    const seen: number[] = []
    const step = (from: number): Migration => ({
      from,
      touches: async () => [],
      apply: async () => void seen.push(from),
    })
    const result = await runMigrations({
      storage,
      clock,
      manifest: manifestAt(0),
      target: 2,
      migrations: [step(1), step(0)],
      backup: async () => {},
    })
    expect(seen).toEqual([0, 1])
    expect(result).toMatchObject({ ok: true, value: { major: 2 } })
  })

  it('stops with an error when a step is missing', async () => {
    const { storage } = setup()
    const result = await runMigrations({
      storage,
      clock,
      manifest: manifestAt(0),
      target: 1,
      backup: async () => {},
    })
    expect(result).toMatchObject({ ok: false, error: { code: 'UnsupportedVersion' } })
  })

  it('reports a failing step without a path in the message and keeps the format it had reached', async () => {
    const { storage } = setup()
    const result = await runMigrations({
      storage,
      clock,
      manifest: manifestAt(1),
      target: 2,
      migrations: [{ ...renameName, apply: () => Promise.reject(new Error('boom accounts.json')) }],
      backup: async () => {},
    })
    expect(result).toMatchObject({ ok: false, error: { code: 'Unavailable' } })
    expect(JSON.stringify(result)).not.toContain('accounts.json')
    expect(await readManifest(storage)).toEqual({ kind: 'absent' })
  })
})
