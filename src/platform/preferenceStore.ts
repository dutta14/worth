import { getStorageItem, removeStorageItem, setStorageItem, type StorageSchema } from '../utils/storage'

export type PreferenceKey = keyof StorageSchema

/** Device-local settings that never enter the vault (design 10.4). */
export interface PreferenceStore {
  get<K extends PreferenceKey>(key: K, fallback: StorageSchema[K]): StorageSchema[K]
  set<K extends PreferenceKey>(key: K, value: StorageSchema[K]): void
  remove(key: PreferenceKey): void
  subscribe(key: PreferenceKey, cb: () => void): () => void
}

/**
 * Typed localStorage preferences. Subscribers hear about writes made through this store in this tab, and
 * about writes made by other tabs (the `storage` event). A `storage` event with no key means the whole
 * storage was cleared, so every subscriber is told.
 */
export const createPreferenceStore = (): PreferenceStore => {
  const listeners = new Map<PreferenceKey, Set<() => void>>()
  const notify = (key: PreferenceKey): void => [...(listeners.get(key) ?? [])].forEach(cb => cb())

  const onStorage = (event: StorageEvent): void => {
    if (event.key === null) {
      for (const key of [...listeners.keys()]) notify(key)
      return
    }
    notify(event.key as PreferenceKey)
  }

  let listening = false
  const syncListening = (): void => {
    const wanted = [...listeners.values()].some(set => set.size > 0)
    if (wanted && !listening) window.addEventListener('storage', onStorage)
    if (!wanted && listening) window.removeEventListener('storage', onStorage)
    listening = wanted
  }

  return {
    get: getStorageItem,
    set(key, value) {
      setStorageItem(key, value)
      notify(key)
    },
    remove(key) {
      removeStorageItem(key)
      notify(key)
    },
    subscribe(key, cb) {
      const set = listeners.get(key) ?? new Set<() => void>()
      set.add(cb)
      listeners.set(key, set)
      syncListening()
      return () => {
        set.delete(cb)
        syncListening()
      }
    },
  }
}
