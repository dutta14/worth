import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { clearHandle, loadHandle, pickVaultRoot, restoreVaultRoot, saveHandle } from './vaultLocator'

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

describe('pickVaultRoot and restoreVaultRoot', () => {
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

  it('restores the remembered folder when the browser grants access again', async () => {
    await saveHandle(storedHandle)
    await expect(restoreVaultRoot()).resolves.toStrictEqual(storedHandle)
  })

  it('restores nothing when no folder was remembered', async () => {
    await expect(restoreVaultRoot()).resolves.toBeNull()
  })
})
