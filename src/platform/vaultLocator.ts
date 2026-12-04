/**
 * Persists the user-selected root directory handle in IndexedDB so the app
 * can reconnect to the same folder after a reload (subject to the browser
 * re-granting permission).
 */

const DB_NAME = 'filestore-handle'
const STORE_NAME = 'handles'
const KEY = 'root'

/**
 * The folder a vault lives in, as the browser hands it out. Everything outside the browser-folder adapter and this
 * module only passes it along; none of them call into it except for its `name`.
 */
export type VaultRoot = FileSystemDirectoryHandle

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is unavailable'))
      return
    }
    const request = indexedDB.open(DB_NAME, 1)
    request.onupgradeneeded = () => {
      const db = request.result
      if (!db.objectStoreNames.contains(STORE_NAME)) db.createObjectStore(STORE_NAME)
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

function run<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest): Promise<T> {
  return openDB().then(
    db =>
      new Promise<T>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, mode)
        const request = action(tx.objectStore(STORE_NAME))
        request.onsuccess = () => resolve(request.result as T)
        request.onerror = () => reject(request.error)
        tx.oncomplete = () => db.close()
      }),
  )
}

export async function saveHandle(handle: VaultRoot): Promise<void> {
  try {
    await run<void>('readwrite', store => store.put(handle, KEY))
  } catch (error) {
    console.error('Failed to persist folder handle:', error)
  }
}

export async function loadHandle(): Promise<VaultRoot | null> {
  try {
    const handle = await run<VaultRoot | undefined>('readonly', store => store.get(KEY))
    return handle ?? null
  } catch {
    return null
  }
}

export async function clearHandle(): Promise<void> {
  try {
    await run<void>('readwrite', store => store.delete(KEY))
  } catch (error) {
    console.error('Failed to clear folder handle:', error)
  }
}

/**
 * Asks the user for a folder and remembers it for the next visit. Rejects with `unsupported-browser` when the browser
 * has no folder picker, and with the browser's own error (AbortError, NotAllowedError) when the user backs out.
 */
export async function pickVaultRoot(): Promise<VaultRoot> {
  if (typeof window === 'undefined' || typeof window.showDirectoryPicker !== 'function') {
    throw new Error('unsupported-browser')
  }
  // The 'finance-tracking-*' names here and in the IndexedDB open above predate the rename to worth.
  // They are storage identifiers, not the repo name: changing them would orphan saved data.
  const handle = await window.showDirectoryPicker({ id: 'finance-tracking-root', mode: 'readwrite' })
  await saveHandle(handle)
  return handle
}

/** The folder the browser remembers from an earlier visit, and whether it can be used without asking the user again. */
export interface RememberedVault {
  handle: VaultRoot
  /** `needs-access`: the browser keeps the folder but wants the user's OK (a click) before it can be read again. */
  access: 'granted' | 'needs-access'
}

/**
 * Looks up the remembered folder without prompting: a permission prompt needs a click, and Chrome refuses one made
 * on page load. Null when there is no remembered folder.
 */
export async function checkRememberedVault(): Promise<RememberedVault | null> {
  const handle = await loadHandle()
  if (!handle) return null
  const state = (await handle.queryPermission?.({ mode: 'readwrite' })) ?? 'granted'
  return { handle, access: state === 'granted' ? 'granted' : 'needs-access' }
}

/** Asks the browser to let the app use the remembered folder again. Call it from a click. True when it was granted. */
export async function requestVaultAccess(handle: VaultRoot): Promise<boolean> {
  const state = (await handle.requestPermission?.({ mode: 'readwrite' })) ?? 'granted'
  return state === 'granted'
}
