import { describe, expect, it, vi } from 'vitest'
import type { ChangeEvent } from '../../api/events'
import { MemoryFileStore } from '../../utils/memoryFileStore'
import { openVault, snapshotFiles } from '../../test/golden/vault'
import { FileStoreAdapter } from '../storage/adapters/fileStoreAdapter'
import {
  createFileValueRepository,
  DecodeError,
  revisionOf,
  VersionError,
  type ValueCodec,
} from './fileValueRepository'

interface Doc {
  items: string[]
}

const codec: ValueCodec<Doc> = {
  decode: raw => {
    if (raw === undefined) return { known: { items: [] }, extra: undefined }
    if (typeof raw !== 'object' || raw === null || !Array.isArray((raw as Doc).items)) throw new DecodeError('bad doc')
    return { known: raw as Doc, extra: undefined }
  },
  encode: value => value,
}

const setup = (store = new MemoryFileStore()) => {
  const events: ChangeEvent[] = []
  const repo = createFileValueRepository({
    module: 'tools',
    scope: 'doc',
    path: 'doc.json',
    storage: new FileStoreAdapter(store),
    emit: e => events.push(e),
    codec,
  })
  return { store, repo, events }
}

const flush = () => new Promise(resolve => setTimeout(resolve, 0))

describe('createFileValueRepository', () => {
  it('reads a missing file as the default with the absent revision', async () => {
    const { repo } = setup()
    const result = await repo.load()
    expect(result).toEqual({ ok: true, value: { value: { items: [] }, revision: 'absent' } })
  })

  it('writes the value as pretty JSON and answers the revision of that text', async () => {
    const { repo, store, events } = setup()
    const result = await repo.save({ items: ['a'] })
    expect(result.ok).toBe(true)
    const text = JSON.stringify({ items: ['a'] }, null, 2)
    expect(result.ok && result.value.revision).toBe(revisionOf(text))
    expect(snapshotFiles(store).get('doc.json')).toBe(text)
    expect(events).toEqual([{ module: 'tools', scope: 'doc', cause: 'local', revision: revisionOf(text) }])
  })

  it('answers Corrupt for an unparseable file and Unavailable for a save, leaving the bytes alone', async () => {
    const store = openVault('corrupt-tools')
    const repo = createFileValueRepository({
      module: 'tools',
      path: 'leverage.json',
      storage: new FileStoreAdapter(store),
      emit: vi.fn(),
      codec,
    })
    const before = snapshotFiles(store).get('leverage.json')
    const loaded = await repo.load()
    expect(!loaded.ok && loaded.error.code).toBe('Corrupt')
    const saved = await repo.save({ items: ['x'] })
    expect(!saved.ok && saved.error.code).toBe('Unavailable')
    expect(snapshotFiles(store).get('leverage.json')).toBe(before)
  })

  it('hands the write to a store that holds failed writes, even when the file cannot be read', async () => {
    const store = openVault('corrupt-tools')
    const storage = new FileStoreAdapter(store)
    const write = vi.spyOn(storage, 'write').mockResolvedValue()
    Object.assign(storage.capabilities, { holdsFailedWrites: true })
    const repo = createFileValueRepository({
      module: 'tools',
      path: 'leverage.json',
      storage,
      emit: vi.fn(),
      codec,
    })

    const saved = await repo.save({ items: ['x'] })

    expect(saved.ok).toBe(true)
    expect(write).toHaveBeenCalledTimes(1)
  })

  it('answers UnsupportedVersion when the codec reports a newer file, without a path in the message', async () => {
    const store = new MemoryFileStore()
    await store.writeJSON('doc.json', { items: [] })
    const repo = createFileValueRepository({
      module: 'tools',
      path: 'doc.json',
      storage: new FileStoreAdapter(store),
      emit: vi.fn(),
      codec: {
        decode: () => {
          throw new VersionError('from the future')
        },
        encode: value => value,
      },
    })

    const result = await repo.load()

    expect(!result.ok && result.error.code).toBe('UnsupportedVersion')
    expect(!result.ok && result.error.message).not.toContain('doc.json')
  })

  it('with keepUnreadable, refuses a file it cannot read with the read error, even on a store that holds writes', async () => {
    const store = openVault('corrupt-tools')
    const storage = new FileStoreAdapter(store)
    Object.assign(storage.capabilities, { holdsFailedWrites: true })
    const write = vi.spyOn(storage, 'write').mockResolvedValue()
    const repo = createFileValueRepository({
      module: 'tools',
      path: 'leverage.json',
      storage,
      emit: vi.fn(),
      codec,
      keepUnreadable: true,
    })

    const saved = await repo.save({ items: ['x'] })

    expect(!saved.ok && saved.error.code).toBe('Corrupt')
    expect(write).not.toHaveBeenCalled()
  })

  it('answers Corrupt when the JSON parses but the codec rejects it', async () => {
    const store = new MemoryFileStore()
    await store.writeJSON('doc.json', { nope: true })
    const { repo } = setup(store)
    const result = await repo.load()
    expect(!result.ok && result.error.code).toBe('Corrupt')
  })

  it('answers Stale and does not write when expectedRevision no longer matches', async () => {
    const { repo, store, events } = setup()
    const first = await repo.save({ items: ['a'] })
    await store.writeJSON('doc.json', { items: ['changed elsewhere'] })
    events.length = 0
    const result = await repo.save({ items: ['b'] }, { expectedRevision: first.ok ? first.value.revision : '' })
    expect(!result.ok && result.error.code).toBe('Stale')
    expect(await store.readJSON('doc.json', null)).toEqual({ items: ['changed elsewhere'] })
    expect(events).toEqual([])
  })

  it('accepts a save whose expectedRevision matches', async () => {
    const { repo } = setup()
    const first = await repo.save({ items: ['a'] })
    const revision = first.ok ? first.value.revision : ''
    const second = await repo.save({ items: ['b'] }, { expectedRevision: revision })
    expect(second.ok).toBe(true)
  })

  it('reports a write failure with its code and does not announce a change', async () => {
    const { repo, store, events } = setup()
    vi.spyOn(store, 'writeJSON').mockRejectedValue(Object.assign(new Error('held'), { code: 'corrupt-blocked' }))
    const result = await repo.save({ items: ['a'] })
    expect(!result.ok && result.error.code).toBe('Corrupt')
    expect(events).toEqual([])
  })

  describe('watch', () => {
    it('announces one external change per distinct file content', async () => {
      const { repo, store, events } = setup()
      await repo.load()
      const stop = repo.watch()
      await store.writeJSON('doc.json', { items: ['other tab'] })
      await flush()
      await store.writeJSON('doc.json', { items: ['other tab'] })
      await flush()
      expect(events.map(e => e.cause)).toEqual(['external'])
      stop()
    })

    it('does not announce its own saves a second time', async () => {
      const { repo, events } = setup()
      const stop = repo.watch()
      await repo.save({ items: ['mine'] })
      await flush()
      expect(events.map(e => e.cause)).toEqual(['local'])
      stop()
    })

    it('stops announcing after the watcher is stopped', async () => {
      const { repo, store, events } = setup()
      repo.watch()()
      await store.writeJSON('doc.json', { items: ['x'] })
      await flush()
      expect(events).toEqual([])
    })
  })
})
