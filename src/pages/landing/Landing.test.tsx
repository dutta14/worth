import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import Landing from './Landing'
import ReconnectCard from './ReconnectCard'

const { mockPickFolder, mockEnterDemo, mockReconnect, vaultState } = vi.hoisted(() => ({
  mockPickFolder: vi.fn(),
  mockEnterDemo: vi.fn(),
  mockReconnect: vi.fn(),
  vaultState: { rememberedFolderName: 'Money' },
}))

vi.mock('../../app/VaultContext', () => ({
  useVault: () => ({
    pickFolder: mockPickFolder,
    enterDemo: mockEnterDemo,
    reconnect: mockReconnect,
    rememberedFolderName: vaultState.rememberedFolderName,
  }),
}))

vi.mock('../../contexts/SettingsContext', () => ({
  useSettings: () => ({ darkMode: false, setDarkMode: vi.fn() }),
}))

const setPickerSupport = (supported: boolean): void => {
  Object.defineProperty(window, 'showDirectoryPicker', {
    value: supported ? vi.fn() : undefined,
    configurable: true,
    writable: true,
  })
}

describe('Landing', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    window.localStorage.clear()
    window.history.replaceState(null, '', '/')
    setPickerSupport(true)
    window.scrollTo = vi.fn() // jsdom has no <dialog> modal support
    HTMLDialogElement.prototype.showModal = function showModal() {
      this.setAttribute('open', '')
    }
    HTMLDialogElement.prototype.close = function close() {
      this.removeAttribute('open')
      this.dispatchEvent(new Event('close'))
    }
  })

  it('opens on the plain-language view', () => {
    render(<Landing />)

    expect(screen.getByRole('heading', { level: 1, name: /Your money, on your own disk/ })).toBeInTheDocument()
    expect(document.title).toBe('worth: your money, on your own disk')
  })

  it('opens on the developers view when the link asks for it', async () => {
    window.history.replaceState(null, '', '/?for=developers')

    render(<Landing />)

    expect(await screen.findByRole('heading', { level: 1, name: /a folder\./ })).toBeInTheDocument()
  })

  it('switches to the developers view and keeps the page hash untouched', async () => {
    const user = userEvent.setup()
    window.history.replaceState(null, '', '/#/')
    render(<Landing />)

    await user.click(screen.getByRole('switch', { name: 'Developer view' }))

    expect(await screen.findByRole('heading', { level: 1, name: /a folder\./ })).toBeInTheDocument()
    expect(screen.getByRole('switch', { name: 'Developer view' })).toBeChecked()
    expect(window.location.search).toBe('?for=developers')
    expect(window.location.hash).toBe('#/')
  })

  it('opens the Get Started dialog with focus on Choose folder', async () => {
    const user = userEvent.setup()
    render(<Landing />)

    await user.click(screen.getAllByRole('button', { name: 'Get Started' })[0])

    const dialog = screen.getByRole('dialog', { name: 'Choose your data folder' })
    expect(within(dialog).getByRole('button', { name: 'Choose folder' })).toHaveFocus()
  })

  it('shows a specific message for each way a folder pick can fail', async () => {
    const user = userEvent.setup()
    mockPickFolder
      .mockRejectedValueOnce({ name: 'AbortError' })
      .mockRejectedValueOnce({ name: 'NotAllowedError' })
      .mockRejectedValueOnce(new Error('boom'))
    render(<Landing />)
    await user.click(screen.getAllByRole('button', { name: 'Get Started' })[0])
    const choose = screen.getByRole('button', { name: 'Choose folder' })

    await user.click(choose)
    expect(await screen.findByRole('alert')).toHaveTextContent('No folder selected. Choose a folder to continue.')
    await user.click(choose)
    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent(
        'Permission denied. Grant read & write access to use this folder.',
      ),
    )
    await user.click(choose)
    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent('Could not open that folder. Try another one.'),
    )
  })

  it('lets the visitor explore demo data from the hero', async () => {
    const user = userEvent.setup()
    render(<Landing />)

    await user.click(screen.getAllByRole('button', { name: 'Explore with demo data' })[0])

    expect(mockEnterDemo).toHaveBeenCalledOnce()
  })

  it('hides Get Started and explains the browser requirement when folders cannot be opened', () => {
    setPickerSupport(false)

    render(<Landing />)

    expect(screen.queryByRole('button', { name: 'Get Started' })).not.toBeInTheDocument()
    expect(screen.getByRole('note')).toHaveTextContent('worth needs Chrome or Edge on a desktop.')
  })

  it('opens documentation links in a new tab without leaking the opener', () => {
    render(<Landing />)

    const link = screen.getAllByRole('link', { name: 'Documentation' })[0]
    expect(link).toHaveAttribute('target', '_blank')
    expect(link.getAttribute('rel')).toContain('noopener')
  })
})

describe('ReconnectCard', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vaultState.rememberedFolderName = 'Money'
  })

  it('names the remembered folder', () => {
    render(<ReconnectCard />)

    expect(screen.getByRole('heading', { level: 1, name: 'Reconnect “Money”' })).toBeInTheDocument()
  })

  it('reconnects the remembered folder on click', async () => {
    const user = userEvent.setup()
    mockReconnect.mockResolvedValue(undefined)
    render(<ReconnectCard />)

    await user.click(screen.getByRole('button', { name: 'Reconnect folder' }))

    expect(mockReconnect).toHaveBeenCalledOnce()
  })

  it('shows an error when the browser refuses access', async () => {
    const user = userEvent.setup()
    mockReconnect.mockRejectedValue({ name: 'NotAllowedError' })
    render(<ReconnectCard />)

    await user.click(screen.getByRole('button', { name: 'Reconnect folder' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Permission denied')
  })

  it('offers a different folder instead', async () => {
    const user = userEvent.setup()
    mockPickFolder.mockResolvedValue(undefined)
    render(<ReconnectCard />)

    await user.click(screen.getByRole('button', { name: 'Choose a different folder' }))

    expect(mockPickFolder).toHaveBeenCalledOnce()
  })
})
