import { describe, expect, it } from 'vitest'
import { FakeDirectoryHandle, asDirectoryHandle } from '../../../test/fakeDirectoryHandle'
import { supportsSafetyMiddleware } from '../port'
import { BrowserFolderAdapter } from './browserFolder'
import { FileStoreAdapter } from './fileStoreAdapter'
import { MemoryAdapter } from './memory'

describe('adapter capabilities', () => {
  it('lets the browser folder adapter declare what the safety middleware needs', () => {
    const { capabilities } = new FileStoreAdapter(new BrowserFolderAdapter())
    expect(capabilities).toMatchObject({ modifiedTime: true, locking: true, watch: true, holdsFailedWrites: true })
    expect(supportsSafetyMiddleware(capabilities)).toBe(true)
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
