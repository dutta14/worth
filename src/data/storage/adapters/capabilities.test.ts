import { describe, expect, it } from 'vitest'
import { GuardedFileStore, withSafetyMiddleware } from '../../middleware/safety/guardedFileStore'
import { FakeDirectoryHandle, asDirectoryHandle } from '../../../test/fakeDirectoryHandle'
import { supportsSafetyMiddleware } from '../port'
import { BrowserFolderAdapter } from './browserFolder'
import { FileStoreAdapter } from './fileStoreAdapter'
import { MemoryAdapter } from './memory'

describe('adapter capabilities', () => {
  it('lets the browser folder adapter declare what the safety middleware needs, but not holding failed writes', () => {
    const { capabilities } = new FileStoreAdapter(new BrowserFolderAdapter())
    expect(capabilities).toMatchObject({ modifiedTime: true, locking: true, watch: true })
    expect(capabilities.holdsFailedWrites).toBeFalsy()
    expect(supportsSafetyMiddleware(capabilities)).toBe(true)
  })

  it('holds failed writes only while the safety middleware is on', () => {
    const guarded = new GuardedFileStore(new BrowserFolderAdapter())
    const { capabilities } = new FileStoreAdapter(guarded)
    expect(capabilities.holdsFailedWrites).toBe(false)
    guarded.configureSafety({ enabled: true })
    expect(capabilities.holdsFailedWrites).toBe(true)
    guarded.configureSafety({ enabled: false })
    expect(capabilities.holdsFailedWrites).toBe(false)
  })

  it('wraps a store that declares a modified time and leaves one that does not as it is', () => {
    expect(withSafetyMiddleware(new BrowserFolderAdapter())).toBeInstanceOf(GuardedFileStore)
    const memory = new MemoryAdapter()
    expect(withSafetyMiddleware(memory)).toBe(memory)
    const guarded = withSafetyMiddleware(new BrowserFolderAdapter())
    expect(withSafetyMiddleware(guarded)).toBe(guarded)
  })

  it('declares nothing for the memory adapter that the safety middleware would use', () => {
    const { capabilities } = new FileStoreAdapter(new MemoryAdapter())
    expect(capabilities).toMatchObject({ modifiedTime: false, conditionalWrite: false })
    expect(capabilities.holdsFailedWrites).toBeFalsy()
    expect(supportsSafetyMiddleware(capabilities)).toBe(false)
  })

  it('exposes no safety API on the memory adapter', () => {
    expect('getSafetySnapshot' in new MemoryAdapter()).toBe(false)
  })
})

describe('BrowserFolderAdapter handle', () => {
  it('is attached by the constructor, as it is by init', async () => {
    const handle = asDirectoryHandle(new FakeDirectoryHandle())
    expect(new BrowserFolderAdapter(handle).getHandle()).toBe(handle)
    const store = new BrowserFolderAdapter()
    expect(store.getHandle()).toBeNull()
    await store.init(handle)
    expect(store.getHandle()).toBe(handle)
  })
})
