import {
  createContext,
  FC,
  Fragment,
  ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react'
import { isDemoActive, useFileStore } from './FileStoreContext'
import { usePageHideFlush } from '../hooks/usePageHideFlush'
import { useApi } from '../app/ApiContext'
import { EMPTY_SAFETY_SNAPSHOT } from '../api'
import type {
  BackupEntry,
  CorruptAction,
  CorruptResolution,
  DataError,
  ExternalAction,
  FileRef,
  SafetySnapshot,
} from '../api'
import { isSafetyNetStore } from '../utils/fileStoreTypes'

const FOCUS_CHECK_MIN_INTERVAL_MS = 5000
const NOTICE_MS = 1000
const NOTICES: Record<ExternalAction, string> = {
  reload: 'Reloaded from disk. Any unsaved edits were kept in _backups.',
  keep: 'Saved your version. The previous version is in _backups.',
}

/** The API reports failures as values; the banner and the settings pane have always handled rejections. */
const asError = (error: DataError): Error => new Error(error.message)

export interface SafetyNetContextValue {
  /** True only for a real folder, never in Demo Mode. */
  enabled: boolean
  snapshot: SafetySnapshot
  /** True after the user declined the reconnect prompt. */
  reconnectDenied: boolean
  /** Resolves true when at least one write still fails after the retry. */
  retryFailed: () => Promise<boolean>
  /** Must be called directly from a click handler: the browser requires a user gesture. */
  reconnect: () => Promise<void>
  chooseFolderAgain: () => Promise<void>
  /** Every copy in `_backups/`, newest first. Rejects when the folder cannot be read. */
  listBackups: () => Promise<BackupEntry[]>
  /** Replaces the file with the copy, then refreshes the visible data. Rejects with the file untouched. */
  restoreBackup: (entry: BackupEntry) => Promise<void>
  /**
   * Ends the hold on a corrupt JSON file, keeping its unreadable bytes. Resolves with the stamp of the backup that
   * was restored (`null` for `start-fresh`). Rejects with the file untouched.
   */
  resolveCorrupt: (file: FileRef, action: CorruptAction) => Promise<CorruptResolution>
  /**
   * Ends the hold on files that changed on disk. `reload` discards this tab's version and remounts the app
   * shell so every page re-reads; `keep` overwrites the disk. Both keep what they replace in `_backups/`.
   * Rejects with the files untouched.
   */
  resolveExternal: (action: ExternalAction) => Promise<void>
  /** Status text for the banner's live region after a resolution; the banner may remount, so it lives here. */
  notice: string
}

const noop = async (): Promise<void> => {}
const noRetry = async (): Promise<boolean> => false
const noBackups = async (): Promise<BackupEntry[]> => []
const noResolution = async (): Promise<CorruptResolution> => ({ restoredStamp: null })

const defaultValue: SafetyNetContextValue = {
  enabled: false,
  snapshot: EMPTY_SAFETY_SNAPSHOT,
  reconnectDenied: false,
  retryFailed: noRetry,
  reconnect: noop,
  chooseFolderAgain: noop,
  listBackups: noBackups,
  restoreBackup: noop,
  resolveCorrupt: noResolution,
  resolveExternal: noop,
  notice: '',
}

export const SafetyNetContext = createContext<SafetyNetContextValue>(defaultValue)

/** Components without a provider (tests, stories) get an inert default, like `useFileStore`. */
export const useSafetyNet = (): SafetyNetContextValue => useContext(SafetyNetContext)

const subscribeNothing = (): (() => void) => () => {}
const getEmptySnapshot = (): SafetySnapshot => EMPTY_SAFETY_SNAPSHOT

export const SafetyNetProvider: FC<{ children: ReactNode }> = ({ children }) => {
  const { health, backups } = useApi()
  const { fileStore, pickFolder } = useFileStore()
  const [reconnectDenied, setReconnectDenied] = useState(false)
  const lastCheckRef = useRef(0)
  // Remounts the app shell after Reload so pages that read once on mount pick up the disk version.
  const [epoch, setEpoch] = useState(0)
  const [notice, setNotice] = useState('')

  // TODO(M9): the safety net is switched on here, through the raw store, because the API has no such call; the
  // folder lifecycle (VaultLocator) owns it then.
  const store = useMemo(
    () => (isSafetyNetStore(fileStore) && fileStore.getHandle() !== null && !isDemoActive() ? fileStore : null),
    [fileStore],
  )
  const active = store !== null

  useEffect(() => {
    if (!store) return
    store.configureSafety({ enabled: true })
    return () => store.configureSafety({ enabled: false })
  }, [store])

  usePageHideFlush(store)

  useEffect(() => {
    if (!active) return
    const check = (): void => {
      if (document.visibilityState === 'hidden') return
      const now = Date.now()
      if (now - lastCheckRef.current < FOCUS_CHECK_MIN_INTERVAL_MS) return
      lastCheckRef.current = now
      health.checkExternal().then(result => {
        if (!result.ok) console.error('Focus check failed:', asError(result.error))
      })
    }
    window.addEventListener('focus', check)
    document.addEventListener('visibilitychange', check)
    return () => {
      window.removeEventListener('focus', check)
      document.removeEventListener('visibilitychange', check)
    }
  }, [active, health])

  const subscribe = useCallback(
    (cb: () => void) => (active ? health.subscribe(cb) : subscribeNothing()),
    [active, health],
  )
  const getSnapshot = useCallback(() => (active ? health.snapshot() : getEmptySnapshot()), [active, health])
  const snapshot = useSyncExternalStore(subscribe, getSnapshot)

  useEffect(() => {
    if (!snapshot.permissionLost) setReconnectDenied(false)
  }, [snapshot.permissionLost])

  const retryFailed = useCallback(async () => {
    if (!active) return false
    const result = await health.retryFailed()
    if (!result.ok) throw asError(result.error)
    return health.snapshot().failed.length > 0
  }, [active, health])

  const reconnect = useCallback(async () => {
    if (!active) return
    const result = await health.reconnect()
    if (!result.ok && result.error.code !== 'PermissionLost') console.error('Reconnect failed:', asError(result.error))
    setReconnectDenied(!result.ok)
  }, [active, health])

  const chooseFolderAgain = useCallback(async () => {
    try {
      await pickFolder()
    } catch (error) {
      // Dismissing the picker is a normal outcome; the banner stays so the user can try again.
      if ((error as { name?: string })?.name !== 'AbortError') console.error('Choose folder failed:', error)
    }
  }, [pickFolder])

  const listBackups = useCallback(async () => {
    if (!active) return []
    const result = await backups.list()
    if (!result.ok) throw asError(result.error)
    return [...result.value]
  }, [active, backups])

  // A restore reaches every page through the change feed (cause 'restore'), not through this context.
  const restoreBackup = useCallback(
    async (entry: BackupEntry) => {
      if (!active) return
      const result = await backups.restore(entry)
      if (!result.ok) throw asError(result.error)
    },
    [active, backups],
  )

  const resolveCorrupt = useCallback(
    async (file: FileRef, action: CorruptAction) => {
      if (!active) return { restoredStamp: null }
      const result = await health.resolveCorrupt(file, action)
      if (!result.ok) throw asError(result.error)
      return result.value
    },
    [active, health],
  )

  const resolveExternal = useCallback(
    async (action: ExternalAction) => {
      if (!active) return
      // One file at a time, in the order the snapshot lists them; the first failure stops the rest, as before.
      const files = health.snapshot().stale.map(entry => entry.file)
      for (const file of files) {
        const result = await health.resolveExternal(file, action)
        if (!result.ok) throw asError(result.error)
      }
      if (action === 'keep') {
        setNotice(NOTICES.keep)
        return
      }
      setNotice(NOTICES.reload)
      setEpoch(current => current + 1)
    },
    [active, health],
  )

  useEffect(() => {
    if (!notice) return
    const timer = setTimeout(() => setNotice(''), NOTICE_MS)
    return () => clearTimeout(timer)
  }, [notice])

  const focusedEpochRef = useRef(0)
  useEffect(() => {
    if (epoch === focusedEpochRef.current) return
    focusedEpochRef.current = epoch
    // The button that was pressed went away with the old shell; hand focus to the page instead of <body>.
    document.getElementById('main-content')?.focus()
  }, [epoch])

  const value = useMemo<SafetyNetContextValue>(
    () => ({
      enabled: store !== null,
      snapshot,
      reconnectDenied,
      retryFailed,
      reconnect,
      chooseFolderAgain,
      listBackups,
      restoreBackup,
      resolveCorrupt,
      resolveExternal,
      notice,
    }),
    [
      store,
      snapshot,
      reconnectDenied,
      retryFailed,
      reconnect,
      chooseFolderAgain,
      listBackups,
      restoreBackup,
      resolveCorrupt,
      resolveExternal,
      notice,
    ],
  )

  return (
    <SafetyNetContext.Provider value={value}>
      <Fragment key={epoch}>{children}</Fragment>
    </SafetyNetContext.Provider>
  )
}

export default SafetyNetContext
