import { FC, ReactNode, useState } from 'react'
import { safetyStoreOf, VaultContext, VaultContextValue } from '../app/VaultContext'
import { DomainApiProvider } from '../app/ApiContext'
import { MemoryFileStore } from '../data/storage/adapters/memory'
import type { FileStore } from '../data/storage/fileStore'

/** Builds a fully-populated vault value around any FileStore. */
export const makeFileStoreValue = (fileStore: FileStore): VaultContextValue => ({
  fileStore,
  isReady: true,
  status: 'ready',
  rememberedFolderName: '',
  reconnect: async () => {},
  folderName: 'test-folder',
  safetyEnabled: safetyStoreOf(fileStore) !== null,
  disconnect: () => {},
  pickFolder: async () => {},
  enterDemo: () => {},
  exitDemo: () => {},
})

interface Props {
  children: ReactNode
  store?: FileStore
}

/** Wraps children in a ready vault backed by an in-memory store, with the Domain API composed over it. */
export const FileStoreTestProvider: FC<Props> = ({ children, store }) => {
  const [own] = useState<FileStore>(() => store ?? new MemoryFileStore())
  const fileStore = store ?? own
  return (
    <VaultContext.Provider value={makeFileStoreValue(fileStore)}>
      <DomainApiProvider fileStore={fileStore}>{children}</DomainApiProvider>
    </VaultContext.Provider>
  )
}
