import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, render, renderHook, screen } from '@testing-library/react'
import { useEffect } from 'react'
import type { FC, ReactNode } from 'react'
import { SafetyNetProvider, useSafetyNet } from './SafetyNetContext'
import { FileStoreContext } from './FileStoreContext'
import { DomainApiProvider, useApi } from '../app/ApiContext'
import type { ChangeEvent } from '../api'
import { MemoryFileStore } from '../utils/memoryFileStore'
import { EMPTY_SAFETY_SNAPSHOT as EMPTY_STORED_SNAPSHOT } from '../utils/safetyNet'
import type { BackupEntry as StoredBackup, CorruptAction, ExternalAction, SafetySnapshot } from '../utils/safetyNet'
import { EMPTY_SAFETY_SNAPSHOT } from '../api'
import type { BackupEntry } from '../api'
import { makeFileStoreValue } from '../test/fileStoreTestUtils'
import type { FileStore } from '../utils/fileStoreTypes'

/** A stand-in for FileSystemFileStore that exposes the safety API with controllable state. */
const makeFakeStore = (hasHandle = true) => {
  let snapshot: SafetySnapshot = EMPTY_STORED_SNAPSHOT
  const subscribers = new Set<() => void>()
  const store = Object.assign(new MemoryFileStore(), {
    getHandle: () => (hasHandle ? ({} as FileSystemDirectoryHandle) : null),
    configureSafety: vi.fn(),
    getSafetySnapshot: () => snapshot,
    subscribeSafety: (cb: () => void) => {
      subscribers.add(cb)
      return () => subscribers.delete(cb)
    },
    flush: vi.fn(async () => {}),
    hasUnsavedWork: vi.fn(() => false),
    retryFailed: vi.fn(async () => {}),
    checkPermission: vi.fn(async () => {}),
    checkExternalChanges: vi.fn(async () => {}),
    resolveExternal: vi.fn<(path: string, action: ExternalAction) => Promise<void>>(async () => {}),
    requestReconnect: vi.fn<() => Promise<PermissionState>>(async () => 'granted'),
    listBackups: vi.fn<() => Promise<StoredBackup[]>>(async () => []),
    restoreBackup: vi.fn<(entry: StoredBackup) => Promise<void>>(async () => {}),
    resolveCorrupt: vi.fn<(path: string, action: CorruptAction) => Promise<StoredBackup | null>>(async () => null),
  })
  const setSnapshot = (next: SafetySnapshot) => {
    snapshot = next
    subscribers.forEach(cb => cb())
  }
  return { store, setSnapshot, subscribers }
}

const makeWrapper = (store: FileStore, pickFolder = vi.fn(async () => {})) => {
  const events: ChangeEvent[] = []
  const Tap: FC = () => {
    const api = useApi()
    useEffect(() => api.subscribe(event => events.push(event)), [api])
    return null
  }
  const Wrapper: FC<{ children: ReactNode }> = ({ children }) => (
    <FileStoreContext.Provider value={{ ...makeFileStoreValue(store), pickFolder }}>
      <DomainApiProvider fileStore={store}>
        <Tap />
        <SafetyNetProvider>{children}</SafetyNetProvider>
      </DomainApiProvider>
    </FileStoreContext.Provider>
  )
  return { Wrapper, pickFolder, events }
}

const stored = (path: string, backupPath: string, stamp: string): StoredBackup => ({
  path,
  backupPath,
  stamp,
  unsaved: false,
  size: 12,
})

/** Events a restore or resolution caused, leaving out whatever the watchers announce on their own. */
const of = (events: ChangeEvent[], cause: ChangeEvent['cause']) => events.filter(event => event.cause === cause)

beforeEach(() => {
  localStorage.clear()
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.useRealTimers()
})

describe('SafetyNetProvider', () => {
  it('provides an inert default without a provider', () => {
    const { result } = renderHook(() => useSafetyNet())
    expect(result.current.enabled).toBe(false)
    expect(result.current.snapshot).toBe(EMPTY_SAFETY_SNAPSHOT)
    return expect(
      Promise.all([result.current.retryFailed(), result.current.reconnect(), result.current.chooseFolderAgain()]),
    ).resolves.toBeDefined()
  })

  describe('stays inert', () => {
    it('for a memory store (demo and e2e modes)', () => {
      const addSpy = vi.spyOn(window, 'addEventListener')
      const { Wrapper } = makeWrapper(new MemoryFileStore())
      const { result } = renderHook(() => useSafetyNet(), { wrapper: Wrapper })
      expect(result.current.enabled).toBe(false)
      expect(addSpy).not.toHaveBeenCalledWith('pagehide', expect.anything())
      expect(addSpy).not.toHaveBeenCalledWith('beforeunload', expect.anything())
    })

    it('before a folder is connected', () => {
      const { store } = makeFakeStore(false)
      const { Wrapper } = makeWrapper(store)
      const { result } = renderHook(() => useSafetyNet(), { wrapper: Wrapper })
      expect(result.current.enabled).toBe(false)
      expect(store.configureSafety).not.toHaveBeenCalled()
    })

    it('while demo mode is active', () => {
      localStorage.setItem('_demoMode', '1')
      const { store } = makeFakeStore()
      const { Wrapper } = makeWrapper(store)
      const { result } = renderHook(() => useSafetyNet(), { wrapper: Wrapper })
      expect(result.current.enabled).toBe(false)
      expect(store.configureSafety).not.toHaveBeenCalled()
    })
  })

  describe('when enabled', () => {
    it('turns the safety net on and off with the provider lifecycle', () => {
      const { store } = makeFakeStore()
      const { Wrapper } = makeWrapper(store)
      const { result, unmount } = renderHook(() => useSafetyNet(), { wrapper: Wrapper })
      expect(result.current.enabled).toBe(true)
      expect(store.configureSafety).toHaveBeenCalledTimes(1)
      expect(store.configureSafety).toHaveBeenLastCalledWith({ enabled: true })
      unmount()
      expect(store.configureSafety).toHaveBeenLastCalledWith({ enabled: false })
    })

    it('flushes pending writes on pagehide', () => {
      const { store } = makeFakeStore()
      const { Wrapper } = makeWrapper(store)
      renderHook(() => useSafetyNet(), { wrapper: Wrapper })
      window.dispatchEvent(new Event('pagehide'))
      expect(store.flush).toHaveBeenCalledTimes(1)
    })

    it('re-renders consumers when the store snapshot changes', () => {
      const { store, setSnapshot } = makeFakeStore()
      const { Wrapper } = makeWrapper(store)
      const { result } = renderHook(() => useSafetyNet(), { wrapper: Wrapper })
      expect(result.current.snapshot).toBe(EMPTY_SAFETY_SNAPSHOT)
      const failed: SafetySnapshot = {
        failed: [{ path: 'a.json', kind: 'other' }],
        corrupt: [],
        stale: [],
        permissionLost: false,
        backupsHealthy: true,
      }
      act(() => setSnapshot(failed))
      expect(result.current.snapshot).toEqual({
        failed: [{ file: { label: 'a.json', key: expect.any(String) }, kind: 'other' }],
        corrupt: [],
        stale: [],
        permissionLost: false,
        backupsHealthy: true,
      })
    })

    it('unsubscribes from the store on unmount', () => {
      const { store, subscribers } = makeFakeStore()
      const { Wrapper } = makeWrapper(store)
      const { unmount } = renderHook(() => useSafetyNet(), { wrapper: Wrapper })
      expect(subscribers.size).toBe(1)
      unmount()
      expect(subscribers.size).toBe(0)
    })

    it('renders its children', () => {
      const { store } = makeFakeStore()
      const { Wrapper } = makeWrapper(store)
      render(<div>child content</div>, { wrapper: Wrapper })
      expect(screen.getByText('child content')).toBeInTheDocument()
    })

    it('delegates retryFailed to the store', async () => {
      const { store } = makeFakeStore()
      const { Wrapper } = makeWrapper(store)
      const { result } = renderHook(() => useSafetyNet(), { wrapper: Wrapper })
      await act(() => result.current.retryFailed())
      expect(store.retryFailed).toHaveBeenCalledTimes(1)
    })

    it('reports whether anything still fails after the retry', async () => {
      const { store, setSnapshot } = makeFakeStore()
      const { Wrapper } = makeWrapper(store)
      const { result } = renderHook(() => useSafetyNet(), { wrapper: Wrapper })
      await expect(result.current.retryFailed()).resolves.toBe(false)
      act(() =>
        setSnapshot({
          failed: [{ path: 'a.json', kind: 'other' }],
          corrupt: [],
          stale: [],
          permissionLost: false,
          backupsHealthy: true,
        }),
      )
      await expect(result.current.retryFailed()).resolves.toBe(true)
    })
  })

  describe('backups', () => {
    const copy = stored('balances/2026.csv', '_backups/balances/2026/20261101T090000000Z.csv', '20261101T090000000Z')

    const listed = async (result: { current: ReturnType<typeof useSafetyNet> }): Promise<BackupEntry> => {
      const [entry] = await result.current.listBackups()
      return entry
    }

    it('lists the copies the store reports, without any path', async () => {
      const { store } = makeFakeStore()
      store.listBackups.mockResolvedValue([copy])
      const { Wrapper } = makeWrapper(store)
      const { result } = renderHook(() => useSafetyNet(), { wrapper: Wrapper })
      const entry = await listed(result)
      expect(entry).toEqual({
        file: { label: 'balances/2026.csv', key: expect.any(String) },
        key: expect.any(String),
        stamp: '20261101T090000000Z',
        unsaved: false,
        size: 12,
      })
      expect(JSON.stringify(entry)).not.toContain('_backups')
    })

    it('restores through the store, then announces a restore on the change feed', async () => {
      const { store } = makeFakeStore()
      store.listBackups.mockResolvedValue([copy])
      const { Wrapper, events } = makeWrapper(store)
      const { result } = renderHook(() => useSafetyNet(), { wrapper: Wrapper })
      const entry = await listed(result)

      await act(() => result.current.restoreBackup(entry))

      expect(store.restoreBackup).toHaveBeenCalledWith(copy)
      expect(of(events, 'restore')).toEqual([expect.objectContaining({ module: 'balances', cause: 'restore' })])
    })

    it('does not announce anything when the restore fails', async () => {
      const { store } = makeFakeStore()
      store.listBackups.mockResolvedValue([copy])
      store.restoreBackup.mockRejectedValue(new Error('disk gone at balances/2026.csv'))
      const { Wrapper, events } = makeWrapper(store)
      const { result } = renderHook(() => useSafetyNet(), { wrapper: Wrapper })
      const entry = await listed(result)

      const failure = await result.current.restoreBackup(entry).catch((error: Error) => error)

      expect(failure).toBeInstanceOf(Error)
      expect((failure as Error).message).not.toContain('balances/2026.csv')
      expect(of(events, 'restore')).toEqual([])
    })

    it('is inert when the net is off', async () => {
      const { store } = makeFakeStore(false)
      const { Wrapper, events } = makeWrapper(store)
      const { result } = renderHook(() => useSafetyNet(), { wrapper: Wrapper })
      const entry: BackupEntry = {
        file: { label: 'balances/2026.csv', key: 'file-1' },
        key: 'copy-1',
        stamp: copy.stamp,
        unsaved: false,
        size: 12,
      }

      await expect(result.current.listBackups()).resolves.toEqual([])
      await result.current.restoreBackup(entry)

      expect(store.listBackups).not.toHaveBeenCalled()
      expect(store.restoreBackup).not.toHaveBeenCalled()
      expect(of(events, 'restore')).toEqual([])
    })

    it('has an inert default without a provider', async () => {
      const { result } = renderHook(() => useSafetyNet())
      await expect(result.current.listBackups()).resolves.toEqual([])
      await expect(
        result.current.restoreBackup({
          file: { label: 'a.json', key: 'file-1' },
          key: 'copy-1',
          stamp: copy.stamp,
          unsaved: false,
          size: 1,
        }),
      ).resolves.toBeUndefined()
      await expect(
        result.current.resolveCorrupt({ label: 'accounts.json', key: 'file-1' }, 'start-fresh'),
      ).resolves.toEqual({ restoredStamp: null })
    })
  })

  describe('resolveCorrupt', () => {
    const corruptSnapshot: SafetySnapshot = {
      ...EMPTY_STORED_SNAPSHOT,
      corrupt: [{ path: 'accounts.json', copyPath: 'accounts.json.corrupt-x', hasBackup: true }],
    }
    const backup = stored('accounts.json', '_backups/accounts/20261108T120000000Z.json', '20261108T120000000Z')

    const corruptRef = (result: { current: ReturnType<typeof useSafetyNet> }) => result.current.snapshot.corrupt[0].file

    it('restoring a backup announces a restore on the change feed', async () => {
      const { store, setSnapshot } = makeFakeStore()
      store.resolveCorrupt.mockResolvedValue(backup)
      const { Wrapper, events } = makeWrapper(store)
      const { result } = renderHook(() => useSafetyNet(), { wrapper: Wrapper })
      act(() => setSnapshot(corruptSnapshot))

      await expect(result.current.resolveCorrupt(corruptRef(result), 'restore-latest')).resolves.toEqual({
        restoredStamp: '20261108T120000000Z',
      })

      expect(store.resolveCorrupt).toHaveBeenCalledWith('accounts.json', 'restore-latest')
      expect(of(events, 'restore')).toEqual([expect.objectContaining({ module: 'accounts', cause: 'restore' })])
    })

    it('starting fresh needs no refresh', async () => {
      const { store, setSnapshot } = makeFakeStore()
      const { Wrapper, events } = makeWrapper(store)
      const { result } = renderHook(() => useSafetyNet(), { wrapper: Wrapper })
      act(() => setSnapshot(corruptSnapshot))

      await expect(result.current.resolveCorrupt(corruptRef(result), 'start-fresh')).resolves.toEqual({
        restoredStamp: null,
      })

      expect(of(events, 'restore')).toEqual([])
    })

    it('passes a failure on to the caller without refreshing', async () => {
      const { store, setSnapshot } = makeFakeStore()
      store.resolveCorrupt.mockRejectedValue(new Error('disk gone'))
      const { Wrapper, events } = makeWrapper(store)
      const { result } = renderHook(() => useSafetyNet(), { wrapper: Wrapper })
      act(() => setSnapshot(corruptSnapshot))

      await expect(result.current.resolveCorrupt(corruptRef(result), 'restore-latest')).rejects.toThrow(
        /could not be resolved/,
      )

      expect(of(events, 'restore')).toEqual([])
    })

    it('is inert when the net is off', async () => {
      const { store } = makeFakeStore(false)
      const { Wrapper } = makeWrapper(store)
      const { result } = renderHook(() => useSafetyNet(), { wrapper: Wrapper })

      await expect(
        result.current.resolveCorrupt({ label: 'accounts.json', key: 'file-1' }, 'restore-latest'),
      ).resolves.toEqual({ restoredStamp: null })

      expect(store.resolveCorrupt).not.toHaveBeenCalled()
    })
  })

  describe('focus permission check', () => {
    beforeEach(() => {
      vi.useFakeTimers()
      vi.setSystemTime(new Date('2026-11-08T12:00:00Z'))
    })

    const setup = () => {
      const fake = makeFakeStore()
      const { Wrapper } = makeWrapper(fake.store)
      const view = renderHook(() => useSafetyNet(), { wrapper: Wrapper })
      return { ...fake, ...view }
    }

    it('checks permission when the window gains focus', () => {
      const { store } = setup()
      window.dispatchEvent(new Event('focus'))
      expect(store.checkPermission).toHaveBeenCalledTimes(1)
    })

    it('checks permission when the tab becomes visible', () => {
      const { store } = setup()
      document.dispatchEvent(new Event('visibilitychange'))
      expect(store.checkPermission).toHaveBeenCalledTimes(1)
    })

    it('skips the check while the document is hidden', () => {
      const { store } = setup()
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' })
      window.dispatchEvent(new Event('focus'))
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' })
      expect(store.checkPermission).not.toHaveBeenCalled()
    })

    it('throttles checks to one every five seconds', () => {
      const { store } = setup()
      window.dispatchEvent(new Event('focus'))
      vi.setSystemTime(Date.now() + 4999)
      window.dispatchEvent(new Event('focus'))
      expect(store.checkPermission).toHaveBeenCalledTimes(1)
      vi.setSystemTime(Date.now() + 1)
      window.dispatchEvent(new Event('focus'))
      expect(store.checkPermission).toHaveBeenCalledTimes(2)
    })

    it('checks for external changes together with permission', () => {
      const { store } = setup()
      window.dispatchEvent(new Event('focus'))
      expect(store.checkExternalChanges).toHaveBeenCalledTimes(1)
    })

    it('logs a failed external change check instead of throwing, without naming a file', async () => {
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
      const { store } = setup()
      store.checkExternalChanges.mockRejectedValueOnce(new Error('nope'))
      window.dispatchEvent(new Event('focus'))
      await vi.waitFor(() => expect(errorSpy).toHaveBeenCalledWith('Focus check failed:', expect.any(Error)))
    })

    it('logs a failed permission check instead of throwing', async () => {
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
      const { store } = setup()
      store.checkPermission.mockRejectedValueOnce(new Error('nope'))
      window.dispatchEvent(new Event('focus'))
      await vi.waitFor(() => expect(errorSpy).toHaveBeenCalledWith('Focus check failed:', expect.any(Error)))
    })

    it('stops listening on unmount', () => {
      const { store, unmount } = setup()
      unmount()
      window.dispatchEvent(new Event('focus'))
      expect(store.checkPermission).not.toHaveBeenCalled()
    })
  })

  describe('reconnect', () => {
    const permissionLost: SafetySnapshot = {
      failed: [],
      corrupt: [],
      stale: [],
      permissionLost: true,
      backupsHealthy: true,
    }

    it('requests permission and stays not-denied when granted', async () => {
      const { store, setSnapshot } = makeFakeStore()
      const { Wrapper } = makeWrapper(store)
      const { result } = renderHook(() => useSafetyNet(), { wrapper: Wrapper })
      act(() => setSnapshot(permissionLost))
      await act(() => result.current.reconnect())
      expect(store.requestReconnect).toHaveBeenCalledTimes(1)
      expect(result.current.reconnectDenied).toBe(false)
    })

    it('marks reconnect as denied when the user declines, and resets once access returns', async () => {
      const { store, setSnapshot } = makeFakeStore()
      store.requestReconnect.mockResolvedValue('denied')
      const { Wrapper } = makeWrapper(store)
      const { result } = renderHook(() => useSafetyNet(), { wrapper: Wrapper })
      act(() => setSnapshot(permissionLost))
      await act(() => result.current.reconnect())
      expect(result.current.reconnectDenied).toBe(true)
      act(() => setSnapshot(EMPTY_STORED_SNAPSHOT))
      expect(result.current.reconnectDenied).toBe(false)
    })

    it('treats a throwing permission request as denied', async () => {
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
      const { store } = makeFakeStore()
      store.requestReconnect.mockRejectedValue(new Error('no gesture'))
      const { Wrapper } = makeWrapper(store)
      const { result } = renderHook(() => useSafetyNet(), { wrapper: Wrapper })
      await act(() => result.current.reconnect())
      expect(result.current.reconnectDenied).toBe(true)
      expect(errorSpy).toHaveBeenCalled()
    })

    it('does nothing when inert', async () => {
      const { Wrapper } = makeWrapper(new MemoryFileStore())
      const { result } = renderHook(() => useSafetyNet(), { wrapper: Wrapper })
      await act(() => result.current.reconnect())
      expect(result.current.reconnectDenied).toBe(false)
    })
  })

  describe('chooseFolderAgain', () => {
    it('opens the folder picker', async () => {
      const { store } = makeFakeStore()
      const { Wrapper, pickFolder } = makeWrapper(store)
      const { result } = renderHook(() => useSafetyNet(), { wrapper: Wrapper })
      await act(() => result.current.chooseFolderAgain())
      expect(pickFolder).toHaveBeenCalledTimes(1)
    })

    it('stays quiet when the picker is dismissed', async () => {
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
      const { store } = makeFakeStore()
      const { Wrapper } = makeWrapper(store, vi.fn().mockRejectedValue(new DOMException('x', 'AbortError')))
      const { result } = renderHook(() => useSafetyNet(), { wrapper: Wrapper })
      await act(() => result.current.chooseFolderAgain())
      expect(errorSpy).not.toHaveBeenCalled()
    })

    it('logs unexpected picker errors', async () => {
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
      const { store } = makeFakeStore()
      const { Wrapper } = makeWrapper(store, vi.fn().mockRejectedValue(new Error('unsupported-browser')))
      const { result } = renderHook(() => useSafetyNet(), { wrapper: Wrapper })
      await act(() => result.current.chooseFolderAgain())
      expect(errorSpy).toHaveBeenCalledWith('Choose folder failed:', expect.any(Error))
    })
  })

  describe('resolveExternal', () => {
    const Probe: FC = () => {
      const { notice } = useSafetyNet()
      return <p data-testid="notice">{notice}</p>
    }
    const staleSnapshot: SafetySnapshot = {
      ...EMPTY_STORED_SNAPSHOT,
      stale: [
        { path: 'profile.json', deleted: false },
        { path: 'balances/2026.csv', deleted: false },
      ],
    }

    it('keeps this version without remounting and posts a status notice', async () => {
      const { store, setSnapshot } = makeFakeStore()
      const { Wrapper, events } = makeWrapper(store)
      const { result } = renderHook(() => useSafetyNet(), { wrapper: Wrapper })
      act(() => setSnapshot(staleSnapshot))
      await act(() => result.current.resolveExternal('keep'))
      expect(store.resolveExternal.mock.calls).toEqual([
        ['profile.json', 'keep'],
        ['balances/2026.csv', 'keep'],
      ])
      expect(of(events, 'external')).toEqual([])
      expect(result.current.notice).toBe('Saved your version. The previous version is in _backups.')
    })

    it('rejects and posts no notice when keeping fails, and stops at the first failure', async () => {
      const { store, setSnapshot } = makeFakeStore()
      store.resolveExternal.mockRejectedValue(new Error('disk gone'))
      const { Wrapper } = makeWrapper(store)
      const { result } = renderHook(() => useSafetyNet(), { wrapper: Wrapper })
      act(() => setSnapshot(staleSnapshot))
      await expect(act(() => result.current.resolveExternal('keep'))).rejects.toThrow(/could not be resolved/)
      expect(store.resolveExternal).toHaveBeenCalledTimes(1)
      expect(result.current.notice).toBe('')
    })

    it('reloads from disk, announces each file on the change feed, remounts the children and moves focus to the page', async () => {
      const { store, setSnapshot } = makeFakeStore()
      const { Wrapper, events } = makeWrapper(store)
      let mounts = 0
      const Counter: FC = () => {
        const { resolveExternal } = useSafetyNet()
        useEffect(() => {
          mounts += 1
        }, [])
        return (
          <button type="button" onClick={() => void resolveExternal('reload')}>
            go
          </button>
        )
      }
      render(
        <Wrapper>
          <main id="main-content" tabIndex={-1}>
            <Counter />
            <Probe />
          </main>
        </Wrapper>,
      )
      act(() => setSnapshot(staleSnapshot))
      expect(mounts).toBe(1)
      await act(async () => {
        screen.getByRole('button', { name: 'go' }).click()
      })
      expect(store.resolveExternal.mock.calls).toEqual([
        ['profile.json', 'reload'],
        ['balances/2026.csv', 'reload'],
      ])
      expect(of(events, 'external').map(event => event.module)).toEqual(['profile', 'balances'])
      expect(mounts).toBe(2)
      expect(screen.getByTestId('notice')).toHaveTextContent(
        'Reloaded from disk. Any unsaved edits were kept in _backups.',
      )
      expect(document.getElementById('main-content')).toHaveFocus()
    })

    it('still announces the file but does not remount when the reload fails', async () => {
      const { store, setSnapshot } = makeFakeStore()
      store.resolveExternal.mockRejectedValue(new Error('no backup'))
      const { Wrapper, events } = makeWrapper(store)
      const { result } = renderHook(() => useSafetyNet(), { wrapper: Wrapper })
      act(() => setSnapshot(staleSnapshot))
      await expect(act(() => result.current.resolveExternal('reload'))).rejects.toThrow(/could not be resolved/)
      expect(of(events, 'external')).toHaveLength(1)
      expect(result.current.notice).toBe('')
    })

    it('clears the notice after a second', async () => {
      vi.useFakeTimers()
      const { store } = makeFakeStore()
      const { Wrapper } = makeWrapper(store)
      const { result } = renderHook(() => useSafetyNet(), { wrapper: Wrapper })
      await act(() => result.current.resolveExternal('keep'))
      expect(result.current.notice).not.toBe('')
      act(() => {
        vi.advanceTimersByTime(1000)
      })
      expect(result.current.notice).toBe('')
    })

    it('does nothing when inert', async () => {
      const { Wrapper } = makeWrapper(new MemoryFileStore())
      const { result } = renderHook(() => useSafetyNet(), { wrapper: Wrapper })
      await act(() => result.current.resolveExternal('reload'))
      expect(result.current.notice).toBe('')
    })
  })
})
