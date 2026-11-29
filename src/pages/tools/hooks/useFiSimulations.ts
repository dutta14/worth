import { useCallback, useEffect, useRef, useState } from 'react'
import type { DomainApi } from '../../../api'
import type { FISim } from '../../../api/modules/tools'
import { useApi } from '../../../app/ApiContext'
import { useModuleSnapshot } from '../../../app/useModuleSnapshot'

const selectSims = (api: DomainApi) => api.tools.fiSimulations.get()

/**
 * The saved FI simulations. Edits show immediately and are saved in the background. When the file cannot be
 * read the list is empty and `loadFailed` is true: saving is then refused so the file is never overwritten.
 */
export const useFiSimulations = () => {
  const api = useApi()
  const snapshot = useModuleSnapshot('tools', selectSims)
  const [sims, setSims] = useState<FISim[]>([])
  const pending = useRef(0)
  const { reload } = snapshot
  const loaded = snapshot.status === 'ready' ? snapshot.value : null
  const loadFailed = snapshot.status === 'error'

  useEffect(() => {
    if (loaded && pending.current === 0) setSims([...loaded])
  }, [loaded])

  useEffect(() => {
    if (loadFailed) setSims([])
  }, [loadFailed])

  const saveSims = useCallback(
    (next: FISim[]) => {
      if (loadFailed) return
      setSims(next)
      pending.current++
      api.tools.fiSimulations
        .replace(next)
        .then(result => {
          if (!result.ok) {
            console.error('Failed to save simulations:', result.error.message)
            reload()
          }
        })
        .catch(console.error)
        .finally(() => {
          pending.current--
        })
    },
    [api, loadFailed, reload],
  )

  return { sims, saveSims, loadFailed }
}
