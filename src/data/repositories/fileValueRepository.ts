import type { ChangeEvent } from '../../api/events'
import { err, ok } from '../../api/result'
import type { Result } from '../../api/result'
import type { ModuleName, Revision, SaveOptions, Snapshot } from '../../api/types'
import type { ValueStore } from '../../domain/ports/store'
import { storageErrorCode } from '../storage/errors'
import type { StoragePort } from '../storage/port'

/** Turns the parsed JSON of a file into the module's value and back. `undefined` means the file is missing. */
export interface ValueCodec<T> {
  /** Throw DecodeError when the JSON can never be a value of this module. */
  decode(raw: unknown): T
  /** Must return something JSON.stringify can write; the output is the file's exact content. */
  encode(value: T): unknown
}

export class DecodeError extends Error {}

/** The file is a newer version than this build reads: it is left as it is and read as `UnsupportedVersion`. */
export class VersionError extends DecodeError {}

export interface FileValueRepositoryOptions<T> {
  module: ModuleName
  scope?: string
  path: string
  storage: StoragePort
  emit: (event: ChangeEvent) => void
  codec: ValueCodec<T>
  /**
   * Refuse to write over a file that could not be read, even on a store that holds writes it cannot make, and answer
   * with the code the read failed with (Corrupt, UnsupportedVersion) instead of Unavailable.
   */
  keepUnreadable?: boolean
}

export interface WatchableStore<T> extends ValueStore<T> {
  /** Starts reporting changes made outside this repository (other tabs, restores); returns the stop function. */
  watch(): () => void
}

const ABSENT = 'absent'

/** Small stable hash (FNV-1a) of the canonical file text; revisions are only ever compared for equality. */
export const revisionOf = (text: string): Revision => {
  let hash = 0x811c9dc5
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i)
    hash = Math.imul(hash, 0x01000193)
  }
  return `${(hash >>> 0).toString(16)}-${text.length}`
}

const messageOf = (cause: unknown): string => (cause instanceof Error ? cause.message : String(cause))

const decoder = new TextDecoder()
const encoder = new TextEncoder()

/*
 * Shape 1 repository: one JSON file holds one value. The revision identifies the file's canonical content.
 * Every save reads the file first: an unreadable or corrupt file is never overwritten with a replacement (the
 * save answers Unavailable), and a caller's expectedRevision that no longer matches answers Stale without writing.
 */
export const createFileValueRepository = <T>(options: FileValueRepositoryOptions<T>): WatchableStore<T> => {
  const { module, scope, path, storage, emit, codec, keepUnreadable } = options
  // What this repository last saw or wrote, so a store notification for our own write is not reported again.
  let known: string | null = null

  const read = async (): Promise<Result<Snapshot<T>>> => {
    let bytes: Uint8Array | null
    try {
      bytes = await storage.read(path)
    } catch (cause) {
      const code = storageErrorCode(cause)
      return err(code, `The ${module} file could not be read: ${messageOf(cause)}`, module)
    }
    try {
      const text = bytes ? decoder.decode(bytes) : null
      const value = codec.decode(text === null ? undefined : (JSON.parse(text) as unknown))
      return ok({ value, revision: text === null ? ABSENT : revisionOf(text) })
    } catch (cause) {
      return err(
        cause instanceof VersionError ? 'UnsupportedVersion' : 'Corrupt',
        `The ${module} file is not one this version can read: ${messageOf(cause)}`,
        module,
      )
    }
  }

  const seen = (result: Result<Snapshot<T>>): string =>
    result.ok ? result.value.revision : `unreadable:${result.error.code}`

  const load = async (): Promise<Result<Snapshot<T>>> => {
    const result = await read()
    known = seen(result)
    return result
  }

  const save = async (value: T, opts?: SaveOptions): Promise<Result<Snapshot<T>>> => {
    const current = await load()
    // A store that holds writes it cannot make (the browser folder with its safety net) must still be handed the
    // write: that is how an edit to a corrupt file is kept and offered back, instead of being lost here.
    const storeHolds =
      storage.capabilities.holdsFailedWrites === true && opts?.expectedRevision === undefined && !keepUnreadable
    if (!current.ok && !storeHolds) {
      return err(
        keepUnreadable ? current.error.code : 'Unavailable',
        `The ${module} file could not be read (${current.error.code}); not overwritten`,
        module,
      )
    }
    if (current.ok && opts?.expectedRevision !== undefined && opts.expectedRevision !== current.value.revision) {
      return err('Stale', `The ${module} file changed since it was read`, module)
    }
    let text: string | undefined
    let saved: T
    try {
      text = JSON.stringify(codec.encode(value), null, 2)
      if (text === undefined) return err('Validation', `The ${module} value is not serializable`, module)
      saved = codec.decode(JSON.parse(text) as unknown)
    } catch (cause) {
      return err('Validation', messageOf(cause), module)
    }
    const revision = revisionOf(text)
    // Set before writing: the store notifies its watchers while the write is still in flight.
    known = revision
    try {
      await storage.write(path, encoder.encode(text))
    } catch (cause) {
      known = seen(current)
      return err(storageErrorCode(cause), `The ${module} file could not be written: ${messageOf(cause)}`, module)
    }
    emit({ module, scope, cause: 'local', revision })
    return ok({ value: saved, revision })
  }

  const watch = (): (() => void) => {
    if (!storage.watch) return () => undefined
    let stopped = false
    const stop = storage.watch(path, () => {
      void read().then(result => {
        const revision = seen(result)
        if (stopped || revision === known) return
        known = revision
        emit({ module, scope, cause: 'external', revision })
      })
    })
    return () => {
      stopped = true
      stop()
    }
  }

  return { load, save, watch }
}
