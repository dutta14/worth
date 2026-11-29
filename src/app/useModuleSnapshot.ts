import { useCallback, useEffect, useRef, useState } from 'react'
import type { DataError, DomainApi, ModuleName, Result, Revision, Snapshot } from '../api'
import { useApi } from './ApiContext'

export type ModuleSnapshotState<T> =
  | { status: 'loading'; value: undefined; revision: undefined; error: undefined }
  | { status: 'ready'; value: T; revision: Revision; error: undefined }
  | { status: 'error'; value: undefined; revision: undefined; error: DataError }

export type ModuleSnapshot<T> = ModuleSnapshotState<T> & { reload: () => void }

const LOADING = { status: 'loading', value: undefined, revision: undefined, error: undefined } as const

/**
 * Loads on mount and again after every change event for `module`. `select` picks the call to make; keep it
 * stable (a module-level function or a useCallback), because a new function reloads the snapshot.
 */
export const useModuleSnapshot = <T>(
  module: ModuleName,
  select: (api: DomainApi) => Promise<Result<Snapshot<T>>>,
): ModuleSnapshot<T> => {
  const api = useApi()
  const [state, setState] = useState<ModuleSnapshotState<T>>(LOADING)
  const latest = useRef({ n: 0 })

  const load = useCallback((): void => {
    const counter = latest.current
    const ticket = ++counter.n
    select(api).then(
      result => {
        if (ticket !== counter.n) return
        setState(
          result.ok
            ? { status: 'ready', value: result.value.value, revision: result.value.revision, error: undefined }
            : { status: 'error', value: undefined, revision: undefined, error: result.error },
        )
      },
      (cause: unknown) => {
        if (ticket !== counter.n) return
        const message = cause instanceof Error ? cause.message : String(cause)
        setState({
          status: 'error',
          value: undefined,
          revision: undefined,
          error: { code: 'Internal', message, module },
        })
      },
    )
  }, [api, select, module])

  useEffect(() => {
    const counter = latest.current
    load()
    const unsubscribe = api.subscribe(load, { modules: [module] })
    return () => {
      unsubscribe()
      counter.n++
    }
  }, [api, load, module])

  return { ...state, reload: load }
}
