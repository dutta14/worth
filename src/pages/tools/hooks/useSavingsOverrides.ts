import { useCallback, useEffect, useRef, useState } from 'react'
import type { DomainApi } from '../../../api'
import type { ManualYearLog } from '../../../api/modules/tools'
import { useApi } from '../../../app/ApiContext'
import { useModuleSnapshot } from '../../../app/useModuleSnapshot'

const selectOverrides = (api: DomainApi) => api.tools.savingsOverrides.get()

/**
 * The manual yearly figures. Edits show immediately and are saved in the background. When the file cannot be
 * read the log is empty and `loadFailed` is true: saving is then refused so the file is never overwritten.
 */
export const useSavingsOverrides = () => {
  const api = useApi()
  const snapshot = useModuleSnapshot('tools', selectOverrides)
  const [overrides, setOverrides] = useState<Record<number, ManualYearLog>>({})
  const pending = useRef(0)
  const { reload } = snapshot
  const loaded = snapshot.status === 'ready' ? snapshot.value : null
  const loadFailed = snapshot.status === 'error'

  useEffect(() => {
    if (loaded && pending.current === 0) setOverrides(loaded)
  }, [loaded])

  useEffect(() => {
    if (loadFailed) setOverrides({})
  }, [loadFailed])

  const saveOverrides = useCallback(
    (next: Record<number, ManualYearLog>) => {
      if (loadFailed) return
      setOverrides(next)
      pending.current++
      api.tools.savingsOverrides
        .replace(next)
        .then(result => {
          if (!result.ok) {
            console.error('Failed to save yearly figures:', result.error.message)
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

  return { overrides, saveOverrides, loadFailed }
}
