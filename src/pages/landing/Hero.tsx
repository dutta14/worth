import { FC } from 'react'
import BrowserNotice from './BrowserNotice'
import { SHOTS, USER_HERO } from './content'
import { useLanding } from './LandingContext'
import { ShotFrame } from './Shot'

const Hero: FC = () => {
  const { openGetStarted, enterDemo, canPickFolder } = useLanding()
  return (
    <div className="landing-wrap landing-hero">
      <span className="landing-pill">
        <span className="landing-dot" aria-hidden="true" />
        {USER_HERO.pill}
      </span>
      <h1>
        {USER_HERO.headlineLead}
        <em>{USER_HERO.headlineEmphasis}</em>
      </h1>
      <p className="landing-lede">{USER_HERO.lede}</p>
      <div className="landing-cta-row">
        {canPickFolder && (
          <button className="landing-btn landing-btn-primary landing-btn-lg" type="button" onClick={openGetStarted}>
            Get Started
          </button>
        )}
        <button className="landing-btn landing-btn-secondary landing-btn-lg" type="button" onClick={enterDemo}>
          Explore with demo data
        </button>
      </div>
      {canPickFolder ? <p className="landing-fineprint">{USER_HERO.fineprint}</p> : <BrowserNotice />}
      <div className="landing-hero-shot">
        <ShotFrame shot={SHOTS.home} eager showAddressBar />
      </div>
    </div>
  )
}

export default Hero
