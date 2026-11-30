import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Lifecycle } from '../platform/lifecycle'
import { FakeDirectoryHandle, asDirectoryHandle } from '../test/fakeDirectoryHandle'
import { GuardedFileStore } from './middleware/safety/guardedFileStore'
import { FileStoreAdapter } from './storage/adapters/fileStoreAdapter'
import { BrowserFolderAdapter } from './storage/adapters/browserFolder'
import { StorageError } from './storage/errors'

/*
 * Fault injection through the whole stack the app uses: StoragePort (FileStoreAdapter) -> safety middleware ->
 * browser-folder adapter -> a fake directory handle whose writes and permissions can be made to fail.
 */

const encoder = new TextEncoder()
const decoder = new TextDecoder()
const json = (value: unknown): Uint8Array => encoder.encode(JSON.stringify(value))

const settle = () => vi.advanceTimersByTimeAsync(1000)

interface Tab {
  guarded: GuardedFileStore
  port: FileStoreAdapter
  hide: () => void
}

const openTab = async (root: FakeDirectoryHandle): Promise<Tab> => {
  const hideListeners = new Set<() => void>()
  const lifecycle: Lifecycle = {
    onHide: cb => {
      hideListeners.add(cb)
      return () => hideListeners.delete(cb)
    },
    onShow: () => () => {},
    onBeforeUnload: () => () => {},
  }
  const guarded = new GuardedFileStore(new BrowserFolderAdapter(), { lifecycle })
  await guarded.init(asDirectoryHandle(root))
  guarded.configureSafety({ enabled: true })
  return { guarded, port: new FileStoreAdapter(guarded), hide: () => hideListeners.forEach(cb => cb()) }
}

/** Runs a write to the end of its debounce and returns how it ended. */
const writeAndSettle = async (tab: Tab, path: string, value: unknown): Promise<unknown> => {
  const outcome = tab.port.write(path, json(value)).then(
    () => 'saved' as const,
    (error: unknown) => error,
  )
  await settle()
  return outcome
}

const touch = (root: FakeDirectoryHandle, path: string, text: string): void => root.put(path, text)

describe('data safety under faults', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('keeps the edit and reports lost permission when permission goes mid-flush, then saves it once reconnected', async () => {
    const root = new FakeDirectoryHandle()
    touch(root, 'profile.json', '{"name":"Alex"}')
    const tab = await openTab(root)
    await tab.port.read('profile.json')

    root.faults.close = () => {
      throw new DOMException('revoked', 'NotAllowedError')
    }
    const outcome = await writeAndSettle(tab, 'profile.json', { name: 'Sam' })

    expect(outcome).toBeInstanceOf(StorageError)
    expect((outcome as StorageError).code).toBe('PermissionLost')
    expect(tab.guarded.getSafetySnapshot().permissionLost).toBe(true)
    expect(tab.guarded.hasUnsavedWork()).toBe(true)
    expect(root.text('profile.json')).toBe('{"name":"Alex"}')

    root.faults.close = undefined
    const reconnecting = tab.guarded.requestReconnect()
    await settle()
    await reconnecting

    expect(JSON.parse(root.text('profile.json') ?? '')).toEqual({ name: 'Sam' })
    expect(tab.guarded.getSafetySnapshot().permissionLost).toBe(false)
    expect(tab.guarded.hasUnsavedWork()).toBe(false)
  })

  it('reports StorageFull for a quota error, keeps the file as it was and retries the held edit', async () => {
    const root = new FakeDirectoryHandle()
    touch(root, 'goals.json', '[1]')
    const tab = await openTab(root)
    await tab.port.read('goals.json')

    root.faults.close = name => {
      if (name === 'goals.json') throw new DOMException('full', 'QuotaExceededError')
    }
    const outcome = await writeAndSettle(tab, 'goals.json', [1, 2])

    expect((outcome as StorageError).code).toBe('StorageFull')
    expect(root.text('goals.json')).toBe('[1]')
    expect(tab.guarded.getSafetySnapshot().failed).toEqual([{ path: 'goals.json', kind: 'disk-full' }])

    root.faults.close = undefined
    const retrying = tab.guarded.retryFailed()
    await settle()
    await retrying
    expect(JSON.parse(root.text('goals.json') ?? '')).toEqual([1, 2])
    expect(tab.guarded.getSafetySnapshot().failed).toEqual([])
  })

  it('does not hand the edit a path or a generic failure when it cannot be saved', async () => {
    const root = new FakeDirectoryHandle()
    touch(root, 'profile.json', '{}')
    const tab = await openTab(root)
    await tab.port.read('profile.json')
    root.faults.close = () => {
      throw new DOMException('boom', 'InvalidStateError')
    }

    const outcome = await writeAndSettle(tab, 'profile.json', { a: 1 })

    expect((outcome as StorageError).code).toBe('Unavailable')
    expect(tab.guarded.hasUnsavedWork()).toBe(true)
  })

  it('refuses to replace a corrupt file: the write rejects as Corrupt, a copy is kept and the file is untouched', async () => {
    const root = new FakeDirectoryHandle()
    touch(root, 'accounts.json', '{broken')
    const tab = await openTab(root)

    await expect(tab.port.read('accounts.json')).rejects.toMatchObject({ code: 'Corrupt' })
    await settle()
    const outcome = await writeAndSettle(tab, 'accounts.json', [])

    expect(outcome).toBeInstanceOf(StorageError)
    expect((outcome as StorageError).code).toBe('Corrupt')
    expect((outcome as StorageError).message).not.toContain('accounts.json')
    expect(root.text('accounts.json')).toBe('{broken')
    expect([...root.contents.keys()].filter(name => name.startsWith('accounts.json.corrupt-'))).toHaveLength(1)
    expect(tab.guarded.getSafetySnapshot().corrupt).toEqual([expect.objectContaining({ path: 'accounts.json' })])
    expect(tab.guarded.hasUnsavedWork()).toBe(true)
  })

  it('rejects a write to a file that changed on disk as Stale, without a path in the message, and keeps the disk version', async () => {
    const root = new FakeDirectoryHandle()
    touch(root, 'profile.json', '{"name":"Alex"}')
    const tab = await openTab(root)
    await tab.port.read('profile.json')

    touch(root, 'profile.json', '{"name":"Alexandra"}')
    const outcome = await writeAndSettle(tab, 'profile.json', { name: 'Sam' })

    expect(outcome).toBeInstanceOf(StorageError)
    expect((outcome as StorageError).code).toBe('Stale')
    expect((outcome as StorageError).message).not.toContain('profile.json')
    expect(root.text('profile.json')).toBe('{"name":"Alexandra"}')
    expect(tab.guarded.getSafetySnapshot().stale).toEqual([{ path: 'profile.json', deleted: false }])
  })

  it('rejects a delete of a file this tab never loaded', async () => {
    const root = new FakeDirectoryHandle()
    touch(root, 'profile.json', '{}')
    const tab = await openTab(root)

    const outcome = await tab.port.delete('profile.json').catch((error: unknown) => error)

    expect(outcome).toMatchObject({ code: 'Stale' })
    expect((outcome as StorageError).message).not.toContain('profile.json')
    expect(root.text('profile.json')).toBe('{}')
  })

  it('keeps two tabs apart: a tab that edits a file the other changed is held, and files they do not share both save', async () => {
    const root = new FakeDirectoryHandle()
    touch(root, 'profile.json', '{"name":"Alex"}')
    touch(root, 'goals.json', '[]')
    const first = await openTab(root)
    const second = await openTab(root)
    await first.port.read('profile.json')
    await second.port.read('profile.json')
    await second.port.read('goals.json')

    expect(await writeAndSettle(first, 'profile.json', { name: 'First' })).toBe('saved')
    expect(await writeAndSettle(second, 'goals.json', [1])).toBe('saved')
    const held = await writeAndSettle(second, 'profile.json', { name: 'Second' })

    expect((held as StorageError).code).toBe('Stale')
    expect(JSON.parse(root.text('profile.json') ?? '')).toEqual({ name: 'First' })
    expect(JSON.parse(root.text('goals.json') ?? '')).toEqual([1])
    expect(first.guarded.getSafetySnapshot().stale).toEqual([])
  })

  it('writes everything queued when the page is hidden, ten files in a single flush', async () => {
    const root = new FakeDirectoryHandle()
    const tab = await openTab(root)
    const names = Array.from({ length: 10 }, (_, i) => `file-${i}.json`)

    const writes = names.map((name, i) => tab.port.write(name, json({ i })))
    expect(tab.guarded.hasUnsavedWork()).toBe(true)
    expect(names.every(name => root.text(name) === null)).toBe(true)

    tab.hide()
    await vi.advanceTimersByTimeAsync(0)
    await Promise.all(writes)

    names.forEach((name, i) => expect(JSON.parse(root.text(name) ?? '')).toEqual({ i }))
    expect(tab.guarded.hasUnsavedWork()).toBe(false)
  })

  it('has queued the write before it is awaited, so a flush right after the call sees it', async () => {
    const root = new FakeDirectoryHandle()
    const tab = await openTab(root)

    const write = tab.port.write('a.json', json([1]))
    expect(tab.guarded.hasUnsavedWork()).toBe(true)
    await tab.guarded.flush()
    await write

    expect(JSON.parse(root.text('a.json') ?? '')).toEqual([1])
  })

  it('coalesces repeated edits to one file into a single commit', async () => {
    const root = new FakeDirectoryHandle()
    const tab = await openTab(root)
    const commits: string[] = []
    root.faults.close = name => commits.push(name)

    const writes = [1, 2, 3].map(n => tab.port.write('a.json', json([n])))
    await settle()
    await Promise.all(writes)

    expect(commits.filter(name => name === 'a.json')).toHaveLength(1)
    expect(JSON.parse(root.text('a.json') ?? '')).toEqual([3])
  })

  it('does not let a failing backup stop the save', async () => {
    const root = new FakeDirectoryHandle()
    touch(root, 'accounts.json', '[1]')
    const tab = await openTab(root)
    await tab.port.read('accounts.json')
    const backups = await root.getDirectoryHandle('_backups', { create: true })
    backups.faults.createWritable = () => {
      throw new DOMException('no room', 'InvalidStateError')
    }

    const outcome = await writeAndSettle(tab, 'accounts.json', [1, 2])

    expect(outcome).toBe('saved')
    expect(JSON.parse(root.text('accounts.json') ?? '')).toEqual([1, 2])
  })

  it('reads back what was saved through the port', async () => {
    const root = new FakeDirectoryHandle()
    const tab = await openTab(root)

    expect(await writeAndSettle(tab, 'budget/config.json', { years: [2026] })).toBe('saved')

    expect(JSON.parse(decoder.decode((await tab.port.read('budget/config.json')) as Uint8Array))).toEqual({
      years: [2026],
    })
  })
})
