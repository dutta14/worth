import { afterEach, describe, expect, it, vi } from 'vitest'
import { FakeDirectoryHandle, asDirectoryHandle } from '../../../test/fakeDirectoryHandle'
import { BrowserFolderAdapter } from '../../storage/adapters/browserFolder'
import { FileStoreAdapter } from '../../storage/adapters/fileStoreAdapter'
import { GuardedFileStore } from './guardedFileStore'

/*
 * The middleware owns the page-leave behaviour through the platform Lifecycle (the web one here): pending writes
 * start as soon as the page is hidden or unloading, and the browser is asked to confirm leaving only while work
 * is unsaved.
 */

const json = (value: unknown): Uint8Array => new TextEncoder().encode(JSON.stringify(value))

const open = async (enabled = true) => {
  const root = new FakeDirectoryHandle()
  const guarded = new GuardedFileStore(new BrowserFolderAdapter())
  await guarded.init(asDirectoryHandle(root))
  guarded.configureSafety({ enabled })
  opened.push(guarded)
  return { root, guarded, port: new FileStoreAdapter(guarded) }
}

// Every opened store hooks the real window, so each one is switched off to keep tests apart.
const opened: GuardedFileStore[] = []

const setVisibility = (state: DocumentVisibilityState) => {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state })
  document.dispatchEvent(new Event('visibilitychange'))
}

const fireBeforeUnload = () => {
  const event = new Event('beforeunload', { cancelable: true })
  window.dispatchEvent(event)
  return event
}

afterEach(() => {
  for (const store of opened.splice(0)) store.configureSafety({ enabled: false })
  setVisibility('visible')
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('leaving the page with the safety net on', () => {
  it('starts a queued write on pagehide instead of waiting out the debounce', async () => {
    vi.useFakeTimers()
    const { root, port } = await open()
    const write = port.write('accounts.json', json([1]))

    window.dispatchEvent(new Event('pagehide'))
    await write

    expect(root.mtimes.has('accounts.json')).toBe(true)
  })

  it('starts a queued write when the page becomes hidden, and not when it becomes visible', async () => {
    const { guarded, port } = await open()
    const flush = vi.spyOn(guarded.middleware, 'flush')
    const write = port.write('accounts.json', json([1]))

    setVisibility('visible')
    expect(flush).not.toHaveBeenCalled()
    setVisibility('hidden')
    expect(flush).toHaveBeenCalledTimes(1)
    await write
  })

  it('flushes on beforeunload without cancelling it when nothing is unsaved', async () => {
    const { guarded } = await open()
    const flush = vi.spyOn(guarded.middleware, 'flush')

    const event = fireBeforeUnload()

    expect(flush).toHaveBeenCalledTimes(1)
    expect(event.defaultPrevented).toBe(false)
  })

  it('cancels beforeunload while a write is still unsaved', async () => {
    const { port } = await open()
    const write = port.write('accounts.json', json([1]))

    const event = fireBeforeUnload()

    expect(event.defaultPrevented).toBe(true)
    await write
  })

  it('cancels beforeunload for a write that failed and is being held', async () => {
    const { root, port } = await open()
    root.faults.close = () => {
      throw new DOMException('disk full', 'QuotaExceededError')
    }
    await port.write('accounts.json', json([1])).catch(() => undefined)

    expect(fireBeforeUnload().defaultPrevented).toBe(true)
  })

  it('logs instead of throwing when the flush fails', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const { guarded } = await open()
    vi.spyOn(guarded.middleware, 'flush').mockRejectedValueOnce(new Error('disk'))

    window.dispatchEvent(new Event('pagehide'))

    await vi.waitFor(() => expect(errorSpy).toHaveBeenCalledWith('Flush on page hide failed:', expect.any(Error)))
  })

  it('stops listening when the safety net is switched off', async () => {
    const { guarded } = await open()
    const flush = vi.spyOn(guarded.middleware, 'flush')
    guarded.configureSafety({ enabled: false })

    window.dispatchEvent(new Event('pagehide'))
    setVisibility('hidden')
    const event = fireBeforeUnload()

    expect(flush).not.toHaveBeenCalled()
    expect(event.defaultPrevented).toBe(false)
  })

  it('registers each listener once when the safety net is switched on twice', async () => {
    const { guarded } = await open()
    const flush = vi.spyOn(guarded.middleware, 'flush')
    guarded.configureSafety({ enabled: true })

    window.dispatchEvent(new Event('pagehide'))

    expect(flush).toHaveBeenCalledTimes(1)
  })
})

describe('leaving the page with the safety net off', () => {
  it('registers no page-leave listeners', async () => {
    const add = vi.spyOn(window, 'addEventListener')

    await open(false)

    expect(add).not.toHaveBeenCalledWith('pagehide', expect.anything())
    expect(add).not.toHaveBeenCalledWith('beforeunload', expect.anything())
  })
})
