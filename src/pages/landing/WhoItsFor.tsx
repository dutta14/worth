import { FC } from 'react'
import { FIT } from './content'
import { AudienceLink } from './links'

const WhoItsFor: FC = () => (
  <section id="fit" aria-labelledby="fit-h" className="landing-flush-bottom">
    <div className="landing-wrap">
      <div className="landing-center">
        <p className="landing-eyebrow">{FIT.eyebrow}</p>
        <h2 id="fit-h">{FIT.title}</h2>
        <p className="landing-section-lede">{FIT.lede}</p>
      </div>
      <div className="landing-fit-grid">
        <div className="landing-fit-card landing-yes">
          <h3>{FIT.yesTitle}</h3>
          <ul>
            {FIT.yes.map(item => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </div>
        <div className="landing-fit-card landing-no">
          <h3>{FIT.noTitle}</h3>
          <ul>
            {FIT.no.map(item => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </div>
      </div>
      <p className="landing-fit-more">
        <AudienceLink className="landing-textlink" to="developers" href="#format">
          {FIT.crossLink}
        </AudienceLink>
      </p>
    </div>
  </section>
)

export default WhoItsFor
