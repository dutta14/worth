import { FC, useState } from 'react'
import { useVault } from '../../app/VaultContext'
import { useSettings } from '../../contexts/SettingsContext'
import '../../styles/Landing.css'
import { RECONNECT } from './content'
import { folderErrorMessage } from './GetStartedDialog'

/** For a returning visitor whose browser wants a click before it reopens the remembered folder. */
const ReconnectCard: FC = () => {
  const { rememberedFolderName, reconnect, pickFolder } = useVault()
  const { darkMode } = useSettings()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const run = async (action: () => Promise<void>): Promise<void> => {
    setError('')
    setBusy(true)
    try {
      await action()
    } catch (e) {
      setError(folderErrorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className={`landing${darkMode ? ' landing-dark' : ''}`}>
      <main className="landing-reconnect">
        <div className="landing-reconnect-card">
          <h1>{rememberedFolderName ? `Reconnect “${rememberedFolderName}”` : 'Reconnect your folder'}</h1>
          <p>{RECONNECT.text}</p>
          <button
            className="landing-btn landing-btn-primary landing-btn-lg"
            type="button"
            disabled={busy}
            onClick={() => run(reconnect)}
          >
            {RECONNECT.action}
          </button>
          {error && (
            <p className="landing-dlg-error" role="alert">
              {error}
            </p>
          )}
          <button className="landing-link" type="button" disabled={busy} onClick={() => run(pickFolder)}>
            {RECONNECT.choose}
          </button>
        </div>
      </main>
    </div>
  )
}

export default ReconnectCard
