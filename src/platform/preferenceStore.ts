import { getStorageItem, removeStorageItem, setStorageItem, type StorageSchema } from '../utils/storage'

export type PreferenceKey = keyof StorageSchema

/** Device-local settings that never enter the vault (design 10.4). */
export interface PreferenceStore {
  get<K extends PreferenceKey>(key: K, fallback: StorageSchema[K]): StorageSchema[K]
  set<K extends PreferenceKey>(key: K, value: StorageSchema[K]): void
  remove(key: PreferenceKey): void
  subscribe(key: PreferenceKey, cb: () => void): () => void
}

/** Typed localStorage preferences. Subscribers hear about writes made through this store, in this tab. */
export const createPreferenceStore = (): PreferenceStore => {
  const listeners = new Map<PreferenceKey, Set<() => void>>()
  const notify = (key: PreferenceKey): void => listeners.get(key)?.forEach(cb => cb())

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
      return () => {
        set.delete(cb)
      }
    },
  }
}
