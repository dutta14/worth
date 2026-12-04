import { FC } from 'react'
import Architecture from './Architecture'
import Build from './Build'
import DataFormat from './DataFormat'
import DeveloperHero from './DeveloperHero'
import Facts from './Facts'
import Guarantees from './Guarantees'
import Modules from './Modules'
import Faq from '../Faq'
import FinalCta from '../FinalCta'
import { DEV_FAQ, DEV_FINAL, REPO_URL } from '../content'
import { AudienceLink, ExternalLink } from '../links'

/** The developers view. A separate chunk: most visitors never open it. */
const DevelopersView: FC = () => (
  <div className="landing-aud-dev" id="panel-developers">
    <DeveloperHero />
    <Facts />
    <Architecture />
    <DataFormat />
    <Modules />
    <Guarantees />
    <Build />
    <Faq id="faq-dev" eyebrow={DEV_FAQ.eyebrow} title={DEV_FAQ.title} entries={DEV_FAQ.entries} />
    <FinalCta
      id="final-dev-h"
      title={DEV_FINAL.title}
      text={DEV_FINAL.text}
      actions={
        <ExternalLink className="landing-textlink" href={REPO_URL}>
          {DEV_FINAL.sourceLink}
        </ExternalLink>
      }
      note={
        <p className="landing-final-note">
          {DEV_FINAL.backNote}
          <AudienceLink to="users" href="#main">
            {DEV_FINAL.backLink}
          </AudienceLink>
          .
        </p>
      }
    />
  </div>
)

export default DevelopersView
