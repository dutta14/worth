import { createContext, FC, ReactNode, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { GuardedFileStore } from '../data/middleware/safety/guardedFileStore'
import { BrowserFolderAdapter } from '../data/storage/adapters/browserFolder'
import { MemoryAdapter } from '../data/storage/adapters/memory'
import { isSafetyNetStore, type FileStore, type SafetyNetStore } from '../data/storage/fileStore'
import { checkRememberedVault, clearHandle, pickVaultRoot, requestVaultAccess } from '../platform/vaultLocator'
import type { VaultRoot } from '../platform/vaultLocator'
import { openE2eVault } from './e2eVault'
import { seedDemoData } from './seedDemo'

export type VaultStatus = 'restoring' | 'needs-access' | 'none' | 'ready'

const DEMO_FLAG = '_demoMode'
const E2E_FLAG = '_e2eMode'

/**
 * Which vault the app is showing and how to change it: the folder the user picked (and the browser's permission to
 * keep using it), the demo vault, or, for the Playwright specs, the seeded one. Only the app shell hands `fileStore`
 * on, to the Domain API provider; screens ask for the lifecycle calls and the safety flag, never for the store.
 */
export interface VaultContextValue {
  /** Opaque to the UI. The composition root builds the Domain API over it. */
  fileStore: FileStore
  isReady: boolean
  /**
   * `restoring`: still looking for the remembered folder. `needs-access`: the browser remembers a folder but wants the
   * user's OK before it can be used again. `none`: no folder is connected. `ready`: a vault is open.
   */
  status: VaultStatus
  /** The remembered folder's name while `status` is `needs-access`, else an empty string. */
  rememberedFolderName: string
  /** Asks the browser for access to the remembered folder again. Call it from a click; rejects if refused. */
  reconnect: () => Promise<void>
  folderName: string
  /** True only for a real folder, never in Demo Mode: the data safety net is switched on for it. */
  safetyEnabled: boolean
  disconnect: () => void
  pickFolder: () => Promise<void>
  enterDemo: () => void
  exitDemo: () => void
}

/** True when the app is currently showing seeded sample data. */
export const isDemoActive = (): boolean => {
  try {
    return localStorage.getItem(DEMO_FLAG) === '1'
  } catch {
    return false
  }
}

const isE2eMode = (): boolean => {
  try {
    return localStorage.getItem(E2E_FLAG) === '1'
  } catch {
    return false
  }
}

/** A store over the user's folder, with the data safety net in front of it. It has no folder until `init`. */
const createFolderFileStore = (): GuardedFileStore => new GuardedFileStore(new BrowserFolderAdapter())

/** The vault that is on offer when no folder is connected: nothing in it, and nothing is saved. */
const createMemoryFileStore = (): MemoryAdapter => new MemoryAdapter()

/** The store when the safety net belongs on it (a real folder, not demo data), else null. */
export const safetyStoreOf = (fileStore: FileStore): (FileStore & SafetyNetStore) | null =>
  isSafetyNetStore(fileStore) && fileStore.getHandle() !== null && !isDemoActive() ? fileStore : null

const defaultValue: VaultContextValue = {
  fileStore: createMemoryFileStore(),
  isReady: true,
  status: 'ready',
  rememberedFolderName: '',
  reconnect: async () => {},
  folderName: '',
  safetyEnabled: false,
  disconnect: () => {},
  pickFolder: async () => {},
  enterDemo: () => {},
  exitDemo: () => {},
}

export const VaultContext = createContext<VaultContextValue>(defaultValue)

/**
 * Tests and stories render components without a provider; falling back to an
 * in-memory vault keeps them working instead of throwing.
 */
export const useVault = (): VaultContextValue => useContext(VaultContext)

export const VaultProvider: FC<{ children: ReactNode }> = ({ children }) => {
  const [fileStore, setFileStore] = useState<FileStore>(() => createFolderFileStore())
  const [isReady, setIsReady] = useState(false)
  const [folderName, setFolderName] = useState('')
  const [restoring, setRestoring] = useState(true)
  const [pendingHandle, setPendingHandle] = useState<VaultRoot | null>(null)

  const safetyStore = useMemo(() => safetyStoreOf(fileStore), [fileStore])

  useEffect(() => {
    if (!safetyStore) return
    safetyStore.configureSafety({ enabled: true })
    return () => safetyStore.configureSafety({ enabled: false })
  }, [safetyStore])

  const enterDemo = useCallback(() => {
    const memory = createMemoryFileStore()
    seedDemoData(memory, Math.random)
      .then(() => {
        try {
          localStorage.setItem(DEMO_FLAG, '1')
        } catch {
          /* storage unavailable — demo still works for this tab */
        }
        setFileStore(memory)
        setFolderName('Demo data')
        setIsReady(true)
      })
      .catch(error => console.error('Failed to seed demo data:', error))
  }, [])

  const exitDemo = useCallback(() => {
    try {
      localStorage.removeItem(DEMO_FLAG)
    } catch {
      /* ignore */
    }
    setFileStore(createFolderFileStore())
    setFolderName('')
    setIsReady(false)
    window.location.reload()
  }, [])

  const connect = useCallback(async (handle: VaultRoot) => {
    const store = createFolderFileStore()
    await store.init(handle)
    // On before any screen mounts: the first read of a corrupt file must already run through the safety net. The
    // effect below only runs after the children's effects, which in a production build (no StrictMode replay) is too late.
    if (!isDemoActive()) store.configureSafety({ enabled: true })
    setFileStore(store)
    setFolderName(handle.name)
    setPendingHandle(null)
    setIsReady(true)
  }, [])

  const pickFolder = useCallback(async () => {
    await connect(await pickVaultRoot())
  }, [connect])

  const reconnect = useCallback(async () => {
    if (!pendingHandle) return
    if (!(await requestVaultAccess(pendingHandle))) throw new DOMException('Permission denied', 'NotAllowedError')
    await connect(pendingHandle)
  }, [pendingHandle, connect])

  const disconnect = useCallback(() => {
    clearHandle().catch(error => console.error('Failed to clear folder handle:', error))
    setFileStore(createFolderFileStore())
    setFolderName('')
    setPendingHandle(null)
    setIsReady(false)
  }, [])

  useEffect(() => {
    let cancelled = false

    const restore = async () => {
      if (isE2eMode()) {
        const memory = await openE2eVault()
        if (cancelled) return
        setFileStore(memory)
        setFolderName('E2E Test Data')
        setIsReady(true)
        return
      }

      if (isDemoActive()) {
        const memory = createMemoryFileStore()
        await seedDemoData(memory, Math.random)
        if (cancelled) return
        setFileStore(memory)
        setFolderName('Demo data')
        setIsReady(true)
        return
      }

      try {
        const remembered = await checkRememberedVault()
        if (!remembered || cancelled) return
        if (remembered.access === 'granted') await connect(remembered.handle)
        else setPendingHandle(remembered.handle)
      } catch (error) {
        console.error('Failed to reconnect data folder:', error)
      }
    }

    restore()
      .catch(error => console.error('Failed to restore data folder:', error))
      .finally(() => {
        if (!cancelled) setRestoring(false)
      })
    return () => {
      cancelled = true
    }
  }, [connect])

  const value = useMemo<VaultContextValue>(
    () => ({
      fileStore,
      isReady,
      status: isReady ? 'ready' : restoring ? 'restoring' : pendingHandle ? 'needs-access' : 'none',
      rememberedFolderName: pendingHandle?.name ?? '',
      reconnect,
      folderName,
      safetyEnabled: safetyStore !== null,
      disconnect,
      pickFolder,
      enterDemo,
      exitDemo,
    }),
    [
      fileStore,
      isReady,
      restoring,
      pendingHandle,
      reconnect,
      folderName,
      safetyStore,
      disconnect,
      pickFolder,
      enterDemo,
      exitDemo,
    ],
  )

  return <VaultContext.Provider value={value}>{children}</VaultContext.Provider>
}

export default VaultContext
