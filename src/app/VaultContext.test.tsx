import 'fake-indexeddb/auto'
import { ReactNode, useEffect, useState } from 'react'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const {
  fsInitMock,
  fsConfigureSafetyMock,
  pickVaultRootMock,
  checkRememberedVaultMock,
  requestVaultAccessMock,
  clearHandleMock,
  seedDemoDataMock,
} = vi.hoisted(() => ({
  fsInitMock: vi.fn(() => Promise.resolve()),
  fsConfigureSafetyMock: vi.fn(),
  pickVaultRootMock: vi.fn<() => Promise<FileSystemDirectoryHandle>>(),
  checkRememberedVaultMock: vi.fn<
    () => Promise<{ handle: FileSystemDirectoryHandle; access: 'granted' | 'needs-access' } | null>
  >(() => Promise.resolve(null)),
  requestVaultAccessMock: vi.fn<(handle: FileSystemDirectoryHandle) => Promise<boolean>>(() => Promise.resolve(true)),
  clearHandleMock: vi.fn(() => Promise.resolve()),
  seedDemoDataMock: vi.fn(() => Promise.resolve()),
}))

// A folder store that knows only what the vault asks of it: a handle once initialised, and the safety switch.
vi.mock('../data/middleware/safety/guardedFileStore', () => {
  class FakeFolderStore {
    private handle: FileSystemDirectoryHandle | null = null
    init = vi.fn(async (handle: FileSystemDirectoryHandle) => {
      this.handle = handle
      await fsInitMock()
    })
    getHandle = () => this.handle
    getSafetySnapshot = () => ({})
    configureSafety = fsConfigureSafetyMock
  }
  return { GuardedFileStore: FakeFolderStore }
})

vi.mock('../data/storage/adapters/browserFolder', () => ({ BrowserFolderAdapter: class {} }))

vi.mock('../platform/vaultLocator', () => ({
  pickVaultRoot: pickVaultRootMock,
  checkRememberedVault: checkRememberedVaultMock,
  requestVaultAccess: requestVaultAccessMock,
  clearHandle: clearHandleMock,
}))

vi.mock('./seedDemo', () => ({
  seedDemoData: seedDemoDataMock,
}))

import { VaultProvider, isDemoActive, useVault } from './VaultContext'

function Consumer() {
  const {
    isReady,
    status,
    rememberedFolderName,
    reconnect,
    folderName,
    safetyEnabled,
    pickFolder,
    disconnect,
    enterDemo,
    exitDemo,
  } = useVault()
  const [pickError, setPickError] = useState('')
  return (
    <div>
      <span data-testid="ready">{String(isReady)}</span>
      <span data-testid="status">{status}</span>
      <span data-testid="remembered">{rememberedFolderName}</span>
      <span data-testid="folder">{folderName}</span>
      <span data-testid="safety">{String(safetyEnabled)}</span>
      <span data-testid="pick-error">{pickError}</span>
      <button onClick={() => void pickFolder().catch(error => setPickError(String(error.message)))}>Pick</button>
      <button onClick={() => void reconnect().catch(error => setPickError(String(error.name)))}>Reconnect</button>
      <button onClick={disconnect}>Disconnect</button>
      <button onClick={enterDemo}>Demo</button>
      <button onClick={exitDemo}>Exit Demo</button>
    </div>
  )
}

const renderProvider = (children: ReactNode = <Consumer />) => render(<VaultProvider>{children}</VaultProvider>)

describe('VaultContext', () => {
  beforeEach(() => {
    localStorage.clear()
    vi.clearAllMocks()
    vi.restoreAllMocks()
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: { ...window.location, reload: vi.fn() },
    })
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('reports demo mode state defensively', () => {
    expect(isDemoActive()).toBe(false)
    localStorage.setItem('_demoMode', '1')
    expect(isDemoActive()).toBe(true)

    const getItemSpy = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    expect(isDemoActive()).toBe(false)
    getItemSpy.mockRestore()
  })

  it('enters and exits demo mode', async () => {
    const user = userEvent.setup()
    renderProvider()

    await user.click(screen.getByRole('button', { name: 'Demo' }))

    await waitFor(() => {
      expect(screen.getByTestId('ready')).toHaveTextContent('true')
      expect(screen.getByTestId('folder')).toHaveTextContent('Demo data')
    })
    expect(localStorage.getItem('_demoMode')).toBe('1')
    expect(seedDemoDataMock).toHaveBeenCalledOnce()

    await user.click(screen.getByRole('button', { name: 'Exit Demo' }))

    expect(localStorage.getItem('_demoMode')).toBeNull()
    expect(window.location.reload).toHaveBeenCalledOnce()
    expect(screen.getByTestId('ready')).toHaveTextContent('false')
    expect(screen.getByTestId('folder')).toHaveTextContent('')
  })

  it('restores demo mode on mount when the flag is already set', async () => {
    localStorage.setItem('_demoMode', '1')

    renderProvider()

    await waitFor(() => {
      expect(screen.getByTestId('ready')).toHaveTextContent('true')
      expect(screen.getByTestId('folder')).toHaveTextContent('Demo data')
    })
    expect(seedDemoDataMock).toHaveBeenCalledOnce()
  })

  it('picks a directory handle and connects a file system store to it', async () => {
    const user = userEvent.setup()
    const handle = { name: 'Finance Root' } as FileSystemDirectoryHandle
    pickVaultRootMock.mockResolvedValueOnce(handle)

    renderProvider()
    await user.click(screen.getByRole('button', { name: 'Pick' }))

    await waitFor(() => {
      expect(fsInitMock).toHaveBeenCalledOnce()
      expect(screen.getByTestId('ready')).toHaveTextContent('true')
      expect(screen.getByTestId('folder')).toHaveTextContent('Finance Root')
    })
  })

  it('surfaces the locator error when folder picking is unavailable', async () => {
    const user = userEvent.setup()
    pickVaultRootMock.mockRejectedValueOnce(new Error('unsupported-browser'))
    renderProvider()

    await user.click(screen.getByRole('button', { name: 'Pick' }))

    await waitFor(() => {
      expect(screen.getByTestId('pick-error')).toHaveTextContent('unsupported-browser')
    })
  })

  it('disconnects and clears the persisted handle', async () => {
    const user = userEvent.setup()
    renderProvider()

    await user.click(screen.getByRole('button', { name: 'Disconnect' }))

    expect(clearHandleMock).toHaveBeenCalledOnce()
    expect(screen.getByTestId('ready')).toHaveTextContent('false')
    expect(screen.getByTestId('folder')).toHaveTextContent('')
  })

  it('restores a saved handle when the browser grants access again', async () => {
    checkRememberedVaultMock.mockResolvedValueOnce({
      handle: { name: 'Restored Folder' } as FileSystemDirectoryHandle,
      access: 'granted',
    })

    renderProvider()
    expect(screen.getByTestId('status')).toHaveTextContent('restoring')

    await waitFor(() => {
      expect(fsInitMock).toHaveBeenCalled()
      expect(screen.getByTestId('ready')).toHaveTextContent('true')
      expect(screen.getByTestId('folder')).toHaveTextContent('Restored Folder')
      expect(screen.getByTestId('status')).toHaveTextContent('ready')
    })
  })

  it('reports no folder once restoring finds nothing remembered', async () => {
    renderProvider()

    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('none'))
    expect(checkRememberedVaultMock).toHaveBeenCalledOnce()
    expect(fsInitMock).not.toHaveBeenCalled()
  })

  describe('a remembered folder that needs the user to confirm access', () => {
    const remember = () =>
      checkRememberedVaultMock.mockResolvedValueOnce({
        handle: { name: 'Finance Data' } as FileSystemDirectoryHandle,
        access: 'needs-access',
      })

    it('waits for a click instead of connecting on load', async () => {
      remember()
      renderProvider()

      await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('needs-access'))
      expect(screen.getByTestId('remembered')).toHaveTextContent('Finance Data')
      expect(requestVaultAccessMock).not.toHaveBeenCalled()
      expect(fsInitMock).not.toHaveBeenCalled()
    })

    it('connects the folder when the user reconnects and the browser grants access', async () => {
      const user = userEvent.setup()
      remember()
      renderProvider()
      await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('needs-access'))

      await user.click(screen.getByRole('button', { name: 'Reconnect' }))

      await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('ready'))
      expect(screen.getByTestId('folder')).toHaveTextContent('Finance Data')
      expect(screen.getByTestId('remembered')).toHaveTextContent('')
    })

    it('stays on needs-access and reports a permission error when the browser refuses', async () => {
      const user = userEvent.setup()
      remember()
      requestVaultAccessMock.mockResolvedValueOnce(false)
      renderProvider()
      await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('needs-access'))

      await user.click(screen.getByRole('button', { name: 'Reconnect' }))

      await waitFor(() => expect(screen.getByTestId('pick-error')).toHaveTextContent('NotAllowedError'))
      expect(screen.getByTestId('status')).toHaveTextContent('needs-access')
    })

    it('drops the remembered folder when the user disconnects', async () => {
      const user = userEvent.setup()
      remember()
      renderProvider()
      await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('needs-access'))

      await user.click(screen.getByRole('button', { name: 'Disconnect' }))

      expect(screen.getByTestId('status')).toHaveTextContent('none')
    })
  })

  it('logs and stays disconnected when the saved folder cannot be reopened', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    checkRememberedVaultMock.mockRejectedValueOnce(new Error('gone'))

    renderProvider()

    await waitFor(() => {
      expect(errorSpy).toHaveBeenCalledWith('Failed to reconnect data folder:', expect.any(Error))
    })
    expect(screen.getByTestId('ready')).toHaveTextContent('false')
  })

  describe('data safety net', () => {
    it('is switched on for a connected folder and off again when the vault goes away', async () => {
      const user = userEvent.setup()
      pickVaultRootMock.mockResolvedValueOnce({ name: 'Finance Root' } as FileSystemDirectoryHandle)
      const { unmount } = renderProvider()
      expect(screen.getByTestId('safety')).toHaveTextContent('false')

      await user.click(screen.getByRole('button', { name: 'Pick' }))

      await waitFor(() => expect(screen.getByTestId('safety')).toHaveTextContent('true'))
      expect(fsConfigureSafetyMock).toHaveBeenLastCalledWith({ enabled: true })
      unmount()
      expect(fsConfigureSafetyMock).toHaveBeenLastCalledWith({ enabled: false })
    })

    it('is already on when the first screen of a connected folder runs its effects', async () => {
      const user = userEvent.setup()
      pickVaultRootMock.mockResolvedValueOnce({ name: 'Finance Root' } as FileSystemDirectoryHandle)
      let switchCallsSeenByScreen = -1
      // A child effect runs before the provider's own effects. A production build has no StrictMode replay to cover
      // for a switch that is only flipped there, and a corrupt file read on mount would then go unnoticed.
      const Screen = () => {
        const { isReady } = useVault()
        useEffect(() => {
          if (isReady) switchCallsSeenByScreen = fsConfigureSafetyMock.mock.calls.length
        }, [isReady])
        return null
      }
      renderProvider(
        <>
          <Consumer />
          <Screen />
        </>,
      )

      await user.click(screen.getByRole('button', { name: 'Pick' }))

      await waitFor(() => expect(screen.getByTestId('ready')).toHaveTextContent('true'))
      expect(switchCallsSeenByScreen).toBe(1)
    })

    it('stays off before a folder is connected and in demo mode', async () => {
      const user = userEvent.setup()
      renderProvider()
      await user.click(screen.getByRole('button', { name: 'Demo' }))

      await waitFor(() => expect(screen.getByTestId('folder')).toHaveTextContent('Demo data'))
      expect(screen.getByTestId('safety')).toHaveTextContent('false')
      expect(fsConfigureSafetyMock).not.toHaveBeenCalled()
    })
  })

  it('opens the e2e vault when e2e mode is on', async () => {
    localStorage.setItem('_e2eMode', '1')
    ;(window as Window & typeof globalThis & { __e2eSeedData?: Record<string, string> }).__e2eSeedData = {
      'profile.json': JSON.stringify({ name: 'Alex', birthday: '1990-01-01', avatarDataUrl: '', partner: null }),
    }

    renderProvider()

    await waitFor(() => {
      expect(screen.getByTestId('ready')).toHaveTextContent('true')
      expect(screen.getByTestId('folder')).toHaveTextContent('E2E Test Data')
    })
    expect(localStorage.getItem('__e2eSeedData')).toContain('profile.json')
  })
})
