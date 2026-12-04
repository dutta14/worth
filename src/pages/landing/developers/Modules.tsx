import { FC } from 'react'
import { MODULES } from '../content'
import { Inline } from '../Inline'
import { ShotFrame } from '../Shot'

const Modules: FC = () => (
  <section id="modules" aria-labelledby="modules-h" className="landing-flush-top">
    <div className="landing-wrap">
      <div className="landing-center">
        <p className="landing-eyebrow">{MODULES.eyebrow}</p>
        <h2 id="modules-h">{MODULES.title}</h2>
        <p className="landing-section-lede">{MODULES.lede}</p>
      </div>
      <div className="landing-modules">
        {MODULES.cards.map(card => (
          <div key={card.title} className="landing-module">
            <h3>{card.title}</h3>
            <p>{card.text}</p>
            <ul>
              {card.files.map(file => (
                <li key={file}>
                  <code>{file}</code>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <div className="landing-shots">
        {MODULES.shots.map(item => (
          <figure key={item.shot.name} className="landing-shot-figure">
            <ShotFrame shot={item.shot} />
            <figcaption className="landing-caption">
              <Inline text={item.caption} />
            </figcaption>
          </figure>
        ))}
      </div>
    </div>
  </section>
)

export default Modules
