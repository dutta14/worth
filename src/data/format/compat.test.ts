import { describe, expect, it } from 'vitest'
import { MODULE_NAMES } from '../../api/types'
import type { Clock } from '../../domain/ports/clock'
import { MemoryFileStore } from '../../utils/memoryFileStore'
import { FileStoreAdapter } from '../storage/adapters/fileStoreAdapter'
import { StorageError } from '../storage/errors'
import { createVaultGate, evaluateCompat, guardStorage } from './compat'

const clock: Clock = { now: () => new Date('2026-12-01T00:00:00.000Z') }
const bytes = (value: unknown) => new TextEncoder().encode(JSON.stringify(value))

const open = (files: Record<string, unknown> = {}, createManifest = true) => {
  const store = new MemoryFileStore()
  for (const [path, value] of Object.entries(files)) void store.writeJSON(path, value)
  const storage = new FileStoreAdapter(store)
  const gate = createVaultGate({ storage, clock, createManifest })
  return { store, storage, gate }
}

describe('evaluateCompat', () => {
  it('lets a vault without a manifest, or with an unreadable one, be written', () => {
    for (const state of [{ kind: 'absent' }, { kind: 'unreadable' }] as const) {
      const status = evaluateCompat(state)
      expect(status.readOnly).toBe('none')
      expect(Object.values(status.capabilities)).not.toContain('read')
    }
  })

  it('makes every module read-only for a newer major', () => {
    const status = evaluateCompat({
      kind: 'present',
      manifest: { formatVersion: { major: 2, minor: 0 }, modules: {} },
    })
    expect(status.readOnly).toBe('vault')
    expect(MODULE_NAMES.every(name => status.capabilities[name] === 'read')).toBe(true)
  })

  it('makes only the module with a newer version read-only', () => {
    const status = evaluateCompat({
      kind: 'present',
      manifest: { formatVersion: { major: 1, minor: 0 }, modules: { goals: 2, accounts: 1 } },
    })
    expect(status.readOnly).toBe('modules')
    expect(status.capabilities.goals).toBe('read')
    expect(MODULE_NAMES.filter(name => status.capabilities[name] === 'read')).toEqual(['goals'])
  })

  it('accepts a newer minor and an older major', () => {
    for (const formatVersion of [
      { major: 1, minor: 7 },
      { major: 0, minor: 0 },
    ]) {
      expect(evaluateCompat({ kind: 'present', manifest: { formatVersion, modules: {} } }).readOnly).toBe('none')
    }
  })
})

describe('guardStorage', () => {
  it('refuses writes and deletes of a read-only module without touching the store, and still reads', async () => {
    const { store, storage, gate } = open({
      'worth.json': { formatVersion: { major: 1, minor: 0 }, modules: { accounts: 2 } },
      'accounts.json': [{ id: 1 }],
    })
    const accounts = guardStorage(storage, 'accounts', gate)
    await expect(accounts.write('accounts.json', bytes([]))).rejects.toMatchObject({ code: 'UnsupportedVersion' })
    await expect(accounts.delete('accounts.json')).rejects.toBeInstanceOf(StorageError)
    expect(await store.readJSON('accounts.json', null)).toEqual([{ id: 1 }])
    expect(new TextDecoder().decode((await accounts.read('accounts.json')) ?? undefined)).toContain('"id": 1')
  })

  it('leaves other modules writable when only one is newer', async () => {
    const { store, storage, gate } = open({
      'worth.json': { formatVersion: { major: 1, minor: 0 }, modules: { accounts: 2 } },
    })
    await guardStorage(storage, 'goals', gate).write('goals.json', bytes({ ok: true }))
    expect(await store.readJSON('goals.json', null)).toEqual({ ok: true })
  })

  it('hands the write to the store in the same turn once the manifest is known', async () => {
    const { store, storage, gate } = open()
    const goals = guardStorage(storage, 'goals', gate)
    await gate.status()
    const pending = goals.write('goals.json', bytes({ a: 1 }))
    expect(await store.readJSON('goals.json', null)).toEqual({ a: 1 })
    await pending
  })

  it('does not message a path in the refusal', async () => {
    const { storage, gate } = open({ 'worth.json': { formatVersion: { major: 9, minor: 0 } } })
    const refusal = await guardStorage(storage, 'profile', gate)
      .write('profile.json', bytes({}))
      .catch((cause: Error) => cause)
    expect((refusal as Error).message).not.toMatch(/\.json/)
  })
})

describe('the manifest on first write', () => {
  it('is created after the first data write, once', async () => {
    const { store, storage, gate } = open()
    const goals = guardStorage(storage, 'goals', gate)
    expect(await store.readJSON('worth.json', null)).toBeNull()
    await goals.write('goals.json', bytes({}))
    const manifest = await store.readJSON<{ createdAt: string }>('worth.json', null as never)
    expect(manifest).toMatchObject({ formatVersion: { major: 1, minor: 0 }, createdAt: '2026-12-01T00:00:00.000Z' })
    await goals.write('goals.json', bytes({ again: true }))
    expect(await store.readJSON('worth.json', null)).toEqual(manifest)
  })

  it('is created once when writes overlap', async () => {
    const { store, storage, gate } = open()
    let manifestWrites = 0
    const original = store.writeJSON.bind(store)
    store.writeJSON = (path, data) => {
      if (path === 'worth.json') manifestWrites++
      return original(path, data)
    }
    await Promise.all([
      guardStorage(storage, 'goals', gate).write('goals.json', bytes({})),
      guardStorage(storage, 'profile', gate).write('profile.json', bytes({})),
    ])
    expect(manifestWrites).toBe(1)
  })

  it('is not created by a read, a delete, or a write of the derived summary cache', async () => {
    const { store, storage, gate } = open({ 'budget/summary-cache.json': {}, 'accounts.json': [] })
    const budget = guardStorage(storage, 'budget', gate)
    await budget.read('budget/summary-cache.json')
    await budget.write('budget/summary-cache.json', bytes({ x: 1 }))
    await guardStorage(storage, 'accounts', gate).delete('accounts.json')
    expect(await store.readJSON('worth.json', null)).toBeNull()
  })

  it('is not created when the session keeps its vault in memory', async () => {
    const { store, storage, gate } = open({}, false)
    await guardStorage(storage, 'goals', gate).write('goals.json', bytes({}))
    expect(await store.readJSON('worth.json', null)).toBeNull()
  })

  it('is never replaced when one exists, even a damaged one', async () => {
    const store = new MemoryFileStore()
    ;(store as unknown as { files: Map<string, string> }).files.set('worth.json', '{ nope')
    const storage = new FileStoreAdapter(store)
    const gate = createVaultGate({ storage, clock, createManifest: true })
    await guardStorage(storage, 'goals', gate).write('goals.json', bytes({}))
    expect((store as unknown as { files: Map<string, string> }).files.get('worth.json')).toBe('{ nope')
    expect(await store.readJSON('goals.json', null)).toEqual({})
  })

  it('does not fail the data write when the manifest cannot be written', async () => {
    const { store, storage, gate } = open()
    const original = store.writeJSON.bind(store)
    store.writeJSON = (path, data) =>
      path === 'worth.json' ? Promise.reject(new Error('disk full')) : original(path, data)
    await guardStorage(storage, 'goals', gate).write('goals.json', bytes({ a: 1 }))
    expect(await store.readJSON('goals.json', null)).toEqual({ a: 1 })
    store.writeJSON = original
    await guardStorage(storage, 'goals', gate).write('goals.json', bytes({ a: 2 }))
    expect(await store.readJSON('worth.json', null)).not.toBeNull()
  })
})

describe('the gate', () => {
  it('shares one manifest read between concurrent callers and does not remember a failed read', async () => {
    const { storage } = open()
    let reads = 0
    let fail = true
    const flaky = {
      ...storage,
      capabilities: storage.capabilities,
      read: async (path: string) => {
        reads++
        if (fail) throw new Error('offline')
        return storage.read(path)
      },
    } as unknown as FileStoreAdapter
    const gate = createVaultGate({ storage: flaky, clock, createManifest: true })
    await expect(gate.status()).rejects.toThrow('offline')
    expect(gate.peek()).toBeUndefined()
    fail = false
    const [a, b] = await Promise.all([gate.status(), gate.status()])
    expect(a).toBe(b)
    expect(reads).toBe(2)
  })
})
