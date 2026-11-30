import { createContext, FC, ReactNode, useContext, useMemo } from 'react'
import type { DomainApi } from '../api'
import { createIdGenerator } from '../platform/idGenerator'
import { systemClock } from '../platform/clock'
import { createPreferenceStore, type PreferenceStore } from '../platform/preferenceStore'
import type { FileStore } from '../data/storage/fileStore'
import { compose } from './compose'

const ApiContext = createContext<DomainApi | null>(null)

const ids = createIdGenerator(systemClock)
const prefs = createPreferenceStore()
const PreferencesContext = createContext<PreferenceStore>(prefs)

interface DomainApiProviderProps {
  fileStore: FileStore
  /** Replaces the composed API; used by tests. */
  api?: DomainApi
  /** Replaces the device-local preference store; used by tests. */
  preferences?: PreferenceStore
  children: ReactNode
}

/** Rebuilds the API when the connected vault changes (folder picked, demo entered or exited). */
export const DomainApiProvider: FC<DomainApiProviderProps> = ({ fileStore, api, preferences = prefs, children }) => {
  const value = useMemo(
    () => api ?? compose({ fileStore, clock: systemClock, ids, prefs: preferences }),
    [api, fileStore, preferences],
  )
  return (
    <PreferencesContext.Provider value={preferences}>
      <ApiContext.Provider value={value}>{children}</ApiContext.Provider>
    </PreferencesContext.Provider>
  )
}

export const useApi = (): DomainApi => {
  const api = useContext(ApiContext)
  if (!api) throw new Error('useApi must be used within a DomainApiProvider')
  return api
}

/** Device-local settings (labs flags, growth assumptions). Works without a provider: it falls back to the app's store. */
export const usePreferenceStore = (): PreferenceStore => useContext(PreferencesContext)
