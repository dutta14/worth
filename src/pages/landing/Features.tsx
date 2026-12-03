import { FC } from 'react'
import { FEATURES } from './content'
import { ShotFrame } from './Shot'

const Features: FC = () => (
  <section id="features" aria-labelledby="features-h">
    <div className="landing-wrap">
      <div className="landing-center">
        <p className="landing-eyebrow">{FEATURES.eyebrow}</p>
        <h2 id="features-h">{FEATURES.title}</h2>
        <p className="landing-section-lede">{FEATURES.lede}</p>
      </div>

      {FEATURES.rows.map((row, index) => (
        <div key={row.title} className={`landing-feature${index % 2 === 1 ? ' landing-flip' : ''}`}>
          <div className="landing-feature-copy">
            <h3>{row.title}</h3>
            <p>{row.text}</p>
            <ul>
              {row.points.map(point => (
                <li key={point}>{point}</li>
              ))}
            </ul>
          </div>
          <ShotFrame shot={row.shot} />
        </div>
      ))}

      <div className="landing-grid-cards" role="list">
        {FEATURES.cards.map(card => (
          <div key={card.title} className="landing-card" role="listitem">
            <div className="landing-icon-chip" aria-hidden="true">
              {card.icon}
            </div>
            <h3>{card.title}</h3>
            <p>{card.text}</p>
          </div>
        ))}
      </div>
    </div>
  </section>
)

export default Features
