import { createContext, FC, ReactNode, useContext, useMemo } from 'react'
import type { DomainApi } from '../api'
import { createIdGenerator } from '../platform/idGenerator'
import { systemClock } from '../platform/clock'
import { createPreferenceStore } from '../platform/preferenceStore'
import type { FileStore } from '../utils/fileStoreTypes'
import { compose } from './compose'

const ApiContext = createContext<DomainApi | null>(null)

const ids = createIdGenerator(systemClock)
const prefs = createPreferenceStore()

interface DomainApiProviderProps {
  fileStore: FileStore
  /** Replaces the composed API; used by tests. */
  api?: DomainApi
  children: ReactNode
}

/** Rebuilds the API when the connected vault changes (folder picked, demo entered or exited). */
export const DomainApiProvider: FC<DomainApiProviderProps> = ({ fileStore, api, children }) => {
  const value = useMemo(() => api ?? compose({ fileStore, clock: systemClock, ids, prefs }), [api, fileStore])
  return <ApiContext.Provider value={value}>{children}</ApiContext.Provider>
}

export const useApi = (): DomainApi => {
  const api = useContext(ApiContext)
  if (!api) throw new Error('useApi must be used within a DomainApiProvider')
  return api
}
