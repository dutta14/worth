import { FC } from 'react'
import { DATA_FORMAT_SPEC_URL, FOOTER_COPY, REPO_URL, WIKI_URL, wikiPage } from './content'
import { AudienceLink, ExternalLink } from './links'
import { useLanding } from './LandingContext'

const Footer: FC = () => {
  const { audience } = useLanding()
  return (
    <footer>
      <div className="landing-wrap">
        <span>{FOOTER_COPY}</span>
        <nav aria-label="Footer">
          <ExternalLink href={REPO_URL}>GitHub</ExternalLink>
          {audience === 'developers' ? (
            <>
              <ExternalLink href={DATA_FORMAT_SPEC_URL}>Data format</ExternalLink>
              <AudienceLink to="users" href="#main">
                Plain-language version
              </AudienceLink>
            </>
          ) : (
            <AudienceLink to="developers" href="#format">
              For developers
            </AudienceLink>
          )}
          <ExternalLink href={WIKI_URL}>Documentation</ExternalLink>
          <ExternalLink href={wikiPage('Privacy-and-Data')}>Privacy and data</ExternalLink>
          <ExternalLink href={`${REPO_URL}/issues`}>Report an issue</ExternalLink>
        </nav>
      </div>
    </footer>
  )
}

export default Footer
