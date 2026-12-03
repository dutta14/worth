import { FC, useEffect, useState } from 'react'
import { useSettings } from '../../contexts/SettingsContext'
import { DEVELOPER_NAV, REPO_URL, USER_NAV } from './content'
import { ExternalLink, SectionLink } from './links'
import { useLanding } from './LandingContext'

const AudienceSwitch: FC = () => {
  const { audience, setAudience } = useLanding()
  const developers = audience === 'developers'
  return (
    <button
      className="landing-aud-switch"
      type="button"
      role="switch"
      aria-checked={developers}
      aria-label="Developer view"
      title="Developer view"
      onClick={() => {
        setAudience(developers ? 'users' : 'developers')
        window.scrollTo({ top: 0, behavior: 'instant' })
      }}
    >
      <span className="landing-knob" aria-hidden="true" />
      <svg className="landing-ic-user" viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="12" cy="8" r="3.6" />
        <path d="M5 20c.8-3.8 3.6-5.6 7-5.6s6.2 1.8 7 5.6" />
      </svg>
      <svg className="landing-ic-code" viewBox="0 0 24 24" aria-hidden="true">
        <path d="M8.5 7L3.5 12l5 5M15.5 7l5 5-5 5M13.5 5l-3 14" />
      </svg>
    </button>
  )
}

const ThemeButton: FC = () => {
  const { darkMode, setDarkMode } = useSettings()
  return (
    <button
      className="landing-theme-btn"
      type="button"
      aria-label={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
      onClick={() => setDarkMode(!darkMode)}
    >
      {darkMode ? (
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <circle cx="12" cy="12" r="4.2" />
          <path d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.3 5.3l1.6 1.6M17.1 17.1l1.6 1.6M5.3 18.7l1.6-1.6M17.1 6.9l1.6-1.6" />
        </svg>
      ) : (
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M20.5 14.2A8.5 8.5 0 0 1 9.8 3.5a8.5 8.5 0 1 0 10.7 10.7z" />
        </svg>
      )}
    </button>
  )
}

const TopBar: FC = () => {
  const { audience, openGetStarted, canPickFolder } = useLanding()
  const [scrolled, setScrolled] = useState(false)

  useEffect(() => {
    const onScroll = (): void => setScrolled(window.scrollY > 8)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  const links = audience === 'developers' ? DEVELOPER_NAV : USER_NAV

  return (
    <header className={`landing-nav${scrolled ? ' landing-scrolled' : ''}`}>
      <div className="landing-wrap">
        <SectionLink className="landing-brand" href="#main" ariaLabel="worth, home">
          worth
        </SectionLink>
        <nav className="landing-nav-links" aria-label="Primary">
          {links.map(link => (
            <SectionLink key={link.href} href={link.href}>
              {link.label}
            </SectionLink>
          ))}
          <ExternalLink href={REPO_URL}>GitHub</ExternalLink>
          <AudienceSwitch />
          <ThemeButton />
          {canPickFolder && (
            <button className="landing-btn landing-btn-primary" type="button" onClick={openGetStarted}>
              Get Started
            </button>
          )}
        </nav>
      </div>
    </header>
  )
}

export default TopBar
