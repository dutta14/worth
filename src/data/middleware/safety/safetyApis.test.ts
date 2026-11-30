import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ChangeEvent } from '../../../api/events'
import { EMPTY_SAFETY_SNAPSHOT } from '../../../api/modules/health'
import type { FileRef } from '../../../api/modules/health'
import { FakeDirectoryHandle, asDirectoryHandle } from '../../../test/fakeDirectoryHandle'
import { BrowserFolderAdapter } from '../../storage/adapters/browserFolder'
import { FileStoreAdapter } from '../../storage/adapters/fileStoreAdapter'
import { GuardedFileStore } from './guardedFileStore'
import { createInertSafetyApis, createSafetyApis } from './safetyApis'

const encoder = new TextEncoder()
const json = (value: unknown): Uint8Array => encoder.encode(JSON.stringify(value))
const settle = () => vi.advanceTimersByTimeAsync(1000)

const open = async (root: FakeDirectoryHandle) => {
  const guarded = new GuardedFileStore(new BrowserFolderAdapter(), {
    lifecycle: { onHide: () => () => {}, onShow: () => () => {}, onBeforeUnload: () => () => {} },
  })
  await guarded.init(asDirectoryHandle(root))
  guarded.configureSafety({ enabled: true })
  const events: ChangeEvent[] = []
  const apis = createSafetyApis({ store: guarded, emit: event => events.push(event) })
  const port = new FileStoreAdapter(guarded)
  const write = async (path: string, value: unknown): Promise<void> => {
    const done = port.write(path, json(value)).catch(() => undefined)
    await settle()
    await done
  }
  return { guarded, ...apis, events, port, write }
}

/** What the store reads back for a file, decoded. */
const readBack = async (port: { read(path: string): Promise<Uint8Array | null> }, path: string) => {
  const bytes = await port.read(path)
  return bytes === null ? null : new TextDecoder().decode(bytes)
}

const KEY_LEAKS = /\.json|\.csv|_backups|corrupt-/

describe('safety APIs over the real middleware', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('reports a healthy vault as the shared empty snapshot', async () => {
    const { health } = await open(new FakeDirectoryHandle())
    expect(health.snapshot()).toBe(EMPTY_SAFETY_SNAPSHOT)
  })

  describe('corrupt files', () => {
    const corrupt = async () => {
      const root = new FakeDirectoryHandle()
      root.put('accounts.json', '[{"id":1}]')
      const earlier = await open(root)
      await earlier.port.read('accounts.json')
      await earlier.write('accounts.json', [{ id: 2 }])
      // A tab opened after the file went bad is the one that finds it unreadable.
      root.put('accounts.json', '{broken')
      const tab = await open(root)
      await tab.port.read('accounts.json').catch(() => undefined)
      await settle()
      return { root, ...tab }
    }

    it('names the file by label and an opaque key, and keeps the same snapshot until something changes', async () => {
      const { health } = await corrupt()
      const snapshot = health.snapshot()
      expect(snapshot.corrupt).toEqual([
        { file: { label: 'accounts.json', key: expect.any(String) }, copyLabel: expect.any(String), hasBackup: true },
      ])
      expect(snapshot.corrupt[0].file.key).not.toMatch(KEY_LEAKS)
      expect(health.snapshot()).toBe(snapshot)
    })

    it('restores the latest backup, says which stamp, and announces a restore for the owning module', async () => {
      const { health, events, port } = await corrupt()
      const [{ file }] = health.snapshot().corrupt

      const result = await health.resolveCorrupt(file, 'restore-latest')

      expect(result).toEqual({ ok: true, value: { restoredStamp: expect.stringMatching(/^\d{8}T\d{9}Z$/) } })
      expect(JSON.parse((await readBack(port, 'accounts.json')) ?? '')).toEqual([{ id: 1 }])
      expect(events).toEqual([expect.objectContaining({ module: 'accounts', cause: 'restore' })])
      expect(health.snapshot().corrupt).toEqual([])
    })

    it('starting fresh announces nothing and restores no stamp', async () => {
      const { health, events } = await corrupt()
      const [{ file }] = health.snapshot().corrupt

      await expect(health.resolveCorrupt(file, 'start-fresh')).resolves.toEqual({
        ok: true,
        value: { restoredStamp: null },
      })

      expect(events).toEqual([])
    })

    it('answers NotFound to a ref it never handed out, including a path passed off as a key', async () => {
      const { health, events } = await corrupt()
      const forged: FileRef = { label: 'accounts.json', key: 'accounts.json' }
      const unknown: FileRef = { label: 'accounts.json', key: 'file-999' }

      for (const file of [forged, unknown]) {
        await expect(health.resolveCorrupt(file, 'restore-latest')).resolves.toMatchObject({
          ok: false,
          error: { code: 'NotFound' },
        })
      }
      expect(events).toEqual([])
      expect(health.snapshot().corrupt).toHaveLength(1)
    })

    it('answers NotFound for a real ref once that file is no longer corrupt', async () => {
      const { health } = await corrupt()
      const [{ file }] = health.snapshot().corrupt
      await health.resolveCorrupt(file, 'start-fresh')

      await expect(health.resolveCorrupt(file, 'start-fresh')).resolves.toMatchObject({
        ok: false,
        error: { code: 'NotFound' },
      })
    })

    it('reports a failed restore by code, without a path, and announces nothing', async () => {
      const { health, events, root } = await corrupt()
      const [{ file }] = health.snapshot().corrupt
      root.faults.close = () => {
        throw new DOMException('revoked at accounts.json', 'NotAllowedError')
      }

      const result = await health.resolveCorrupt(file, 'restore-latest')

      expect(result).toMatchObject({ ok: false, error: { code: 'PermissionLost' } })
      if (result.ok) throw new Error('expected a failure')
      expect(result.error.message).not.toMatch(/accounts|\.json/)
      expect(events).toEqual([])
    })
  })

  describe('files that changed on disk', () => {
    const stale = async () => {
      const root = new FakeDirectoryHandle()
      root.put('profile.json', '{"name":"Alex"}')
      const tab = await open(root)
      await tab.port.read('profile.json')
      root.put('profile.json', '{"name":"Alexandra"}')
      await tab.write('profile.json', { name: 'Sam' })
      return { root, ...tab }
    }

    it('lists the file and reloads it from disk, announcing an external change for the owning module', async () => {
      const { health, events } = await stale()
      const [{ file }] = health.snapshot().stale

      await expect(health.resolveExternal(file, 'reload')).resolves.toEqual({ ok: true, value: undefined })

      expect(events).toEqual([expect.objectContaining({ module: 'profile', cause: 'external' })])
      expect(health.snapshot().stale).toEqual([])
    })

    it('keeping this tab’s version overwrites the disk and announces nothing', async () => {
      const { health, events, port } = await stale()
      const [{ file }] = health.snapshot().stale

      await expect(health.resolveExternal(file, 'keep')).resolves.toMatchObject({ ok: true })

      expect(JSON.parse((await readBack(port, 'profile.json')) ?? '')).toEqual({ name: 'Sam' })
      expect(events).toEqual([])
    })

    it('answers NotFound to a forged ref', async () => {
      const { health } = await stale()

      await expect(
        health.resolveExternal({ label: 'profile.json', key: 'profile.json' }, 'reload'),
      ).resolves.toMatchObject({ ok: false, error: { code: 'NotFound' } })
    })

    it('notices an outside change on a focus check', async () => {
      const root = new FakeDirectoryHandle()
      root.put('goals.json', '[]')
      const { health, port } = await open(root)
      await port.read('goals.json')
      root.put('goals.json', '[1]')

      await expect(health.checkExternal()).resolves.toMatchObject({ ok: true })

      expect(health.snapshot().stale).toEqual([
        { file: { label: 'goals.json', key: expect.any(String) }, deleted: false },
      ])
    })
  })

  describe('backups', () => {
    const withBackup = async () => {
      const root = new FakeDirectoryHandle()
      root.put('goals.json', '[1]')
      const tab = await open(root)
      await tab.port.read('goals.json')
      await tab.write('goals.json', [1, 2])
      return { root, ...tab }
    }

    it('lists copies by file ref and copy key, with no path anywhere', async () => {
      const { backups } = await withBackup()
      const listed = await backups.list()
      if (!listed.ok) throw new Error('expected a list')

      expect(listed.value).toEqual([
        {
          file: { label: 'goals.json', key: expect.any(String) },
          key: expect.any(String),
          stamp: expect.any(String),
          unsaved: false,
          size: expect.any(Number),
        },
      ])
      expect(listed.value[0].key).not.toMatch(KEY_LEAKS)
      expect(listed.value[0].file.key).not.toMatch(KEY_LEAKS)
    })

    it('keeps a copy’s key stable across lists, so the UI can find it again', async () => {
      const { backups } = await withBackup()
      const first = await backups.list()
      const second = await backups.list()
      if (!first.ok || !second.ok) throw new Error('expected lists')

      expect(second.value.map(entry => entry.key)).toEqual(first.value.map(entry => entry.key))
    })

    it('restores a listed copy and announces a restore for the file’s module', async () => {
      const { backups, events, port } = await withBackup()
      const listed = await backups.list()
      if (!listed.ok) throw new Error('expected a list')

      const result = await backups.restore(listed.value[0])
      await settle()

      expect(result).toEqual({ ok: true, value: undefined })
      expect(JSON.parse((await readBack(port, 'goals.json')) ?? '')).toEqual([1])
      expect(events).toEqual([expect.objectContaining({ module: 'goals', cause: 'restore' })])
    })

    it('answers NotFound to an entry it never listed and writes nothing', async () => {
      const { backups, events, port } = await withBackup()
      const before = await readBack(port, 'goals.json')

      const result = await backups.restore({
        file: { label: 'goals.json', key: 'file-1' },
        key: '_backups/goals/20260101T000000000Z.json',
        stamp: '20260101T000000000Z',
        unsaved: false,
        size: 1,
      })

      expect(result).toMatchObject({ ok: false, error: { code: 'NotFound' } })
      expect(await readBack(port, 'goals.json')).toBe(before)
      expect(events).toEqual([])
    })

    it('reports a listing failure by code, without a path', async () => {
      const { backups, root } = await withBackup()
      const backupsDir = root.dirs.get('_backups')
      if (!backupsDir) throw new Error('expected a backups folder')
      backupsDir.values = () => {
        throw new DOMException('revoked at _backups', 'NotAllowedError')
      }

      const result = await backups.list()

      expect(result).toMatchObject({ ok: false })
      if (result.ok) throw new Error('expected a failure')
      expect(result.error.message).not.toMatch(/_backups|\.json/)
    })
  })

  describe('a vault without the safety net', () => {
    it('is healthy and empty, and refuses every ref', async () => {
      const { health, backups } = createInertSafetyApis()
      const ref: FileRef = { label: 'a.json', key: 'file-1' }

      expect(health.snapshot()).toBe(EMPTY_SAFETY_SNAPSHOT)
      expect(health.hasUnsavedWork()).toBe(false)
      await expect(health.retryFailed()).resolves.toMatchObject({ ok: true })
      await expect(backups.list()).resolves.toEqual({ ok: true, value: [] })
      await expect(health.resolveCorrupt(ref, 'start-fresh')).resolves.toMatchObject({ ok: false })
      await expect(health.resolveExternal(ref, 'reload')).resolves.toMatchObject({ ok: false })
    })
  })
})
