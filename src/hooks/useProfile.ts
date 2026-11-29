import { useCallback, useEffect, useRef, useState } from 'react'
import type { DomainApi } from '../api'
import type { Profile } from '../api/modules/profile'
import { useApi } from '../app/ApiContext'
import { useModuleSnapshot } from '../app/useModuleSnapshot'

export type { Profile }

const EMPTY_PROFILE: Profile = { name: '', avatarDataUrl: '', birthday: '' }

const selectProfile = (api: DomainApi) => api.profile.get()

/** The profile. Edits show immediately and are saved in the background; a failed load shows the empty profile. */
export const useProfile = () => {
  const api = useApi()
  const snapshot = useModuleSnapshot('profile', selectProfile)
  const [profile, setProfile] = useState<Profile>(EMPTY_PROFILE)
  const pending = useRef(0)
  const { reload } = snapshot
  const loaded = snapshot.status === 'ready' ? snapshot.value : null

  useEffect(() => {
    if (loaded && pending.current === 0) setProfile(loaded)
  }, [loaded])

  const updateProfile = useCallback(
    (updates: Partial<Profile>) => {
      setProfile(prev => ({ ...prev, ...updates }))
      pending.current++
      api.profile
        .update(updates)
        .then(result => {
          if (!result.ok) {
            console.error('Failed to save profile:', result.error.message)
            reload()
          }
        })
        .catch(console.error)
        .finally(() => {
          pending.current--
        })
    },
    [api, reload],
  )

  return { profile, updateProfile }
}
