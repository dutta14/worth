import { FC } from 'react'
import BrowserNotice from '../BrowserNotice'
import { CodeFigure } from '../code'
import { DATA_FORMAT_SPEC_URL, DEV_HERO } from '../content'
import { ExternalLink } from '../links'
import { useLanding } from '../LandingContext'

const DeveloperHero: FC = () => {
  const { openGetStarted, enterDemo, canPickFolder } = useLanding()
  return (
    <div className="landing-wrap landing-hero-dev">
      <div>
        <span className="landing-pill">
          <span className="landing-dot" aria-hidden="true" />
          {DEV_HERO.pill}
        </span>
        <h1>
          {DEV_HERO.headlineLead}
          <em>{DEV_HERO.headlineEmphasis}</em>
        </h1>
        <p className="landing-lede">{DEV_HERO.lede}</p>
        <div className="landing-cta-row">
          {canPickFolder && (
            <button className="landing-btn landing-btn-primary landing-btn-lg" type="button" onClick={openGetStarted}>
              Get Started
            </button>
          )}
          <button className="landing-btn landing-btn-secondary landing-btn-lg" type="button" onClick={enterDemo}>
            Explore with demo data
          </button>
          <ExternalLink className="landing-textlink" href={DATA_FORMAT_SPEC_URL}>
            {DEV_HERO.specLink}
          </ExternalLink>
        </div>
        {canPickFolder ? <p className="landing-fineprint">{DEV_HERO.fineprint}</p> : <BrowserNotice />}
      </div>
      <CodeFigure
        label="Example of two files worth keeps in your folder"
        panes={[
          { title: DEV_HERO.manifestTitle, lines: DEV_HERO.manifest, mode: 'json' },
          {
            title: DEV_HERO.balancesTitle,
            lines: DEV_HERO.balancesCsv.map(text => ({ text })),
            mode: 'csv',
          },
        ]}
      />
    </div>
  )
}

export default DeveloperHero
