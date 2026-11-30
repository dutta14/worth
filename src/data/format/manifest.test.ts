import { describe, expect, it } from 'vitest'
import { FileStoreAdapter } from '../storage/adapters/fileStoreAdapter'
import { MemoryFileStore } from '../../utils/memoryFileStore'
import { buildManifest, parseManifest, readManifest, writeManifest, SUPPORTED_MODULES } from './manifest'

const open = (files: Record<string, unknown> = {}) => {
  const store = new MemoryFileStore()
  for (const [path, value] of Object.entries(files)) void store.writeJSON(path, value)
  return { store, storage: new FileStoreAdapter(store) }
}

describe('parseManifest', () => {
  it('reads the format version and the module versions it knows', () => {
    const manifest = parseManifest({
      formatVersion: { major: 1, minor: 2 },
      modules: { accounts: 3, nonsense: 9, goals: 'x' },
      createdBy: 'worth-web 1.x',
      createdAt: '2026-01-01T00:00:00.000Z',
    })
    expect(manifest).toEqual({
      formatVersion: { major: 1, minor: 2 },
      modules: { accounts: 3 },
      createdBy: 'worth-web 1.x',
      createdAt: '2026-01-01T00:00:00.000Z',
    })
  })

  it('accepts a manifest with no modules key', () => {
    expect(parseManifest({ formatVersion: { major: 99, minor: 0 } })?.modules).toEqual({})
  })

  it.each([
    ['null', null],
    ['an array', []],
    ['no formatVersion', {}],
    ['a string major', { formatVersion: { major: '1', minor: 0 } }],
    ['a negative major', { formatVersion: { major: -1, minor: 0 } }],
    ['a fractional minor', { formatVersion: { major: 1, minor: 0.5 } }],
  ])('rejects %s', (_label, raw) => {
    expect(parseManifest(raw)).toBeNull()
  })
})

describe('buildManifest', () => {
  it('records format 1.0, every module at version 1 and the time of creation', () => {
    expect(buildManifest(new Date('2026-12-01T00:00:00.000Z'))).toEqual({
      formatVersion: { major: 1, minor: 0 },
      modules: {
        accounts: 1,
        balances: 1,
        budget: 1,
        goals: 1,
        taxes: 1,
        tools: 1,
        profile: 1,
        transactions: 1,
      },
      createdBy: 'worth-web 1.x',
      createdAt: '2026-12-01T00:00:00.000Z',
    })
    expect(SUPPORTED_MODULES.accounts).toBe(1)
  })
})

describe('readManifest and writeManifest', () => {
  it('reads an absent manifest as format 0', async () => {
    expect(await readManifest(open().storage)).toEqual({ kind: 'absent' })
  })

  it('reads back what it wrote', async () => {
    const { storage, store } = open()
    const manifest = buildManifest(new Date('2026-12-01T00:00:00.000Z'))
    await writeManifest(storage, manifest)
    expect(await readManifest(storage)).toEqual({ kind: 'present', manifest })
    expect(await store.readJSON('worth.json', null)).toEqual(manifest)
  })

  it('reads damaged JSON as unreadable, without throwing', async () => {
    const store = new MemoryFileStore()
    ;(store as unknown as { files: Map<string, string> }).files.set('worth.json', '{ nope')
    expect(await readManifest(new FileStoreAdapter(store))).toEqual({ kind: 'unreadable' })
  })

  it('reads JSON that is not a manifest as unreadable', async () => {
    expect(await readManifest(open({ 'worth.json': { hello: 1 } }).storage)).toEqual({ kind: 'unreadable' })
  })

  it('throws when the store cannot be read, because nothing is known about the folder', async () => {
    const { storage } = open()
    const broken = { ...storage, read: () => Promise.reject(new Error('gone')) } as unknown as typeof storage
    await expect(readManifest(broken)).rejects.toThrow('gone')
  })
})
