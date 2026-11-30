import { FC, useEffect, useState } from 'react'
import { useApi } from '../app/ApiContext'
import type { Capabilities } from '../api'
import type { ModuleName } from '../api/types'
import '../styles/DataSafetyNet.css'

const MODULE_LABELS: Record<ModuleName, string> = {
  profile: 'Profile',
  accounts: 'Accounts',
  balances: 'Balances',
  transactions: 'Transactions',
  budget: 'Budget',
  goals: 'Goals',
  taxes: 'Taxes',
  tools: 'Tools',
}

const TITLE = 'This data was saved by a newer version of the app.'

/** What is read-only, in words: everything, or the modules a newer version wrote. */
const bodyOf = (readOnly: 'vault' | 'modules', capabilities: Capabilities): string => {
  const names = (Object.keys(capabilities) as ModuleName[])
    .filter(name => capabilities[name] === 'read')
    .map(name => MODULE_LABELS[name])
  return readOnly === 'vault'
    ? "You can look at all of it, but changes can't be saved, so nothing gets overwritten. Update the app to make changes."
    : `${names.join(', ')} can be viewed but not changed, so nothing gets overwritten. Update the app to make changes. Everything else works as usual.`
}

/**
 * Tells the user that the connected folder, or part of it, was saved by a newer version and is read-only here.
 * Shown while the folder is read-only; nothing otherwise, and nothing when the folder's version cannot be read.
 */
const VersionBanner: FC = () => {
  const api = useApi()
  const [body, setBody] = useState<string | null>(null)

  useEffect(() => {
    let current = true
    setBody(null)
    void api.compat.status().then(result => {
      if (!current || !result.ok || result.value.readOnly === 'none') return
      setBody(bodyOf(result.value.readOnly, result.value.capabilities))
    })
    return () => {
      current = false
    }
  }, [api])

  if (body === null) return null
  return (
    <div className="dsn-region dsn-region--static">
      <section className="dsn-banner dsn-banner--warning" role="status" aria-labelledby="version-banner-title">
        <svg
          className="dsn-banner__icon"
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <circle cx="12" cy="12" r="9" />
          <path d="M12 11v5" />
          <path d="M12 8h.01" />
        </svg>
        <div className="dsn-banner__text">
          <p className="dsn-banner__title" id="version-banner-title">
            {TITLE}
          </p>
          <p className="dsn-banner__body">{body}</p>
        </div>
      </section>
    </div>
  )
}

export default VersionBanner
