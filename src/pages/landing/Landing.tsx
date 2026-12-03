import { FC, lazy, Suspense, useCallback, useMemo, useState } from 'react'
import { useVault } from '../../app/VaultContext'
import { useSettings } from '../../contexts/SettingsContext'
import '../../styles/Landing.css'
import Footer from './Footer'
import GetStartedDialog from './GetStartedDialog'
import { LandingContext, type LandingActions } from './LandingContext'
import TopBar from './TopBar'
import UsersView from './UsersView'
import { useAudience } from './useAudience'

const DevelopersView = lazy(() => import('./developers/DevelopersView'))

const canPickFolderHere = (): boolean => typeof window.showDirectoryPicker === 'function'

/** The page shown when no data folder is connected. */
const Landing: FC = () => {
  const { enterDemo } = useVault()
  const { darkMode } = useSettings()
  const [audience, setAudience] = useAudience()
  const [dialogOpen, setDialogOpen] = useState(false)

  const openGetStarted = useCallback(() => setDialogOpen(true), [])
  const closeGetStarted = useCallback(() => setDialogOpen(false), [])

  const actions = useMemo<LandingActions>(
    () => ({
      audience,
      setAudience,
      openGetStarted,
      enterDemo,
      canPickFolder: canPickFolderHere(),
      darkMode,
    }),
    [audience, setAudience, openGetStarted, enterDemo, darkMode],
  )

  return (
    <LandingContext.Provider value={actions}>
      <div className={`landing${darkMode ? ' landing-dark' : ''}`}>
        <a className="landing-skip" href="#main" onClick={event => event.preventDefault()}>
          Skip to content
        </a>
        <TopBar />
        <main id="main" tabIndex={-1}>
          {audience === 'developers' ? (
            <Suspense fallback={null}>
              <DevelopersView />
            </Suspense>
          ) : (
            <UsersView />
          )}
        </main>
        <Footer />
        <GetStartedDialog open={dialogOpen} onClose={closeGetStarted} />
      </div>
    </LandingContext.Provider>
  )
}

export default Landing
