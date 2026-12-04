import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  checkRememberedVault,
  clearHandle,
  loadHandle,
  pickVaultRoot,
  requestVaultAccess,
  saveHandle,
} from './vaultLocator'

describe('handlePersistence', () => {
  beforeEach(async () => {
    vi.restoreAllMocks()
    if (typeof indexedDB !== 'undefined') await indexedDB.deleteDatabase('filestore-handle')
  })

  it('saves, loads, and clears a persisted directory handle', async () => {
    const handle = { name: 'Finance Data' } as FileSystemDirectoryHandle

    await saveHandle(handle)
    await expect(loadHandle()).resolves.toStrictEqual(handle)

    await clearHandle()
    await expect(loadHandle()).resolves.toBeNull()
  })

  it('returns null when indexedDB is unavailable during load', async () => {
    vi.stubGlobal('indexedDB', undefined)
    await expect(loadHandle()).resolves.toBeNull()
  })

  it('logs and swallows save and clear failures', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.stubGlobal('indexedDB', undefined)

    await saveHandle({ name: 'Finance Data' } as FileSystemDirectoryHandle)
    await clearHandle()

    expect(errorSpy).toHaveBeenCalledTimes(2)
  })
})

describe('pickVaultRoot and the remembered folder', () => {
  beforeEach(async () => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
    await indexedDB.deleteDatabase('filestore-handle')
  })

  // A real handle survives IndexedDB's structured clone; a stand-in can only carry data, so it has no requestPermission
  // and counts as already granted.
  const storedHandle = { name: 'Finance Data' } as FileSystemDirectoryHandle

  it('picks a folder and remembers it for the next visit', async () => {
    const picker = vi.fn(() => Promise.resolve(storedHandle))
    Object.defineProperty(window, 'showDirectoryPicker', { configurable: true, value: picker })

    await expect(pickVaultRoot()).resolves.toBe(storedHandle)

    expect(picker).toHaveBeenCalledWith({ id: 'finance-tracking-root', mode: 'readwrite' })
    await expect(loadHandle()).resolves.toStrictEqual(storedHandle)
  })

  it('rejects with unsupported-browser when the browser has no folder picker', async () => {
    Object.defineProperty(window, 'showDirectoryPicker', { configurable: true, value: undefined })
    await expect(pickVaultRoot()).rejects.toThrow('unsupported-browser')
  })

  it('finds the remembered folder ready to use when access is still granted', async () => {
    await saveHandle(storedHandle)
    await expect(checkRememberedVault()).resolves.toStrictEqual({ handle: storedHandle, access: 'granted' })
  })

  it('finds nothing when no folder was remembered', async () => {
    await expect(checkRememberedVault()).resolves.toBeNull()
  })

  it('reports needs-access without prompting when the browser wants the user to confirm', async () => {
    const handle = {
      name: 'Finance Data',
      queryPermission: vi.fn(async () => 'prompt'),
      requestPermission: vi.fn(async () => 'granted'),
    } as unknown as FileSystemDirectoryHandle
    vi.spyOn(IDBObjectStore.prototype, 'get').mockImplementation(() => {
      const request = {} as IDBRequest
      queueMicrotask(() => {
        Object.defineProperty(request, 'result', { value: handle })
        request.onsuccess?.({} as Event)
      })
      return request
    })

    await expect(checkRememberedVault()).resolves.toStrictEqual({ handle, access: 'needs-access' })
    expect(handle.requestPermission).not.toHaveBeenCalled()
  })

  it('asks for access only when told to, and reports whether it was granted', async () => {
    const grant = { requestPermission: vi.fn(async () => 'granted') } as unknown as FileSystemDirectoryHandle
    const refuse = { requestPermission: vi.fn(async () => 'denied') } as unknown as FileSystemDirectoryHandle

    await expect(requestVaultAccess(grant)).resolves.toBe(true)
    await expect(requestVaultAccess(refuse)).resolves.toBe(false)
    await expect(requestVaultAccess(storedHandle)).resolves.toBe(true)
  })
})
