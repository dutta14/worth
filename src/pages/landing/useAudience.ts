import { useCallback, useEffect, useState } from 'react'
import { usePreferenceStore } from '../../app/ApiContext'

export type Audience = 'users' | 'developers'

export const AUDIENCE_TITLES: Record<Audience, string> = {
  users: 'worth: your money, on your own disk',
  developers: 'worth: a personal finance app whose database is a folder',
}

const isAudience = (value: unknown): value is Audience => value === 'users' || value === 'developers'

/** `?for=` goes before the hash because the app uses hash routing. */
const readLinkedAudience = (): Audience | null => {
  const wanted = new URLSearchParams(window.location.search).get('for')
  return isAudience(wanted) ? wanted : null
}

const writeLinkedAudience = (audience: Audience): void => {
  const url = new URL(window.location.href)
  url.searchParams.set('for', audience)
  window.history.replaceState(window.history.state, '', url)
}

/**
 * Which view of the landing page is showing. A `?for=` link wins on load, then the choice remembered on this device,
 * then the plain-language view. The link is read once; switching afterwards updates the URL, the saved choice and the
 * page title.
 */
export function useAudience(): [Audience, (audience: Audience) => void] {
  const preferences = usePreferenceStore()
  const [audience, setAudienceState] = useState<Audience>(() => {
    const remembered = preferences.get('worth-audience', 'users')
    return readLinkedAudience() ?? (isAudience(remembered) ? remembered : 'users')
  })

  useEffect(() => {
    const previous = document.title
    return () => {
      document.title = previous
    }
  }, [])

  useEffect(() => {
    document.title = AUDIENCE_TITLES[audience]
  }, [audience])

  const setAudience = useCallback(
    (next: Audience) => {
      setAudienceState(next)
      preferences.set('worth-audience', next)
      writeLinkedAudience(next)
    },
    [preferences],
  )

  return [audience, setAudience]
}
