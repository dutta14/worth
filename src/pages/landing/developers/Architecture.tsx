import { FC } from 'react'
import { ARCHITECTURE } from '../content'
import { Inline } from '../Inline'

const Architecture: FC = () => (
  <section id="architecture" aria-labelledby="arch-h">
    <div className="landing-wrap landing-split">
      <div>
        <p className="landing-eyebrow">{ARCHITECTURE.eyebrow}</p>
        <h2 id="arch-h">{ARCHITECTURE.title}</h2>
        <p className="landing-section-lede">{ARCHITECTURE.lede}</p>
        <ul className="landing-points">
          {ARCHITECTURE.points.map(point => (
            <li key={point.lead}>
              <span>
                <b>{point.lead}</b> <Inline text={point.text} />
              </span>
            </li>
          ))}
        </ul>
      </div>
      <ol className="landing-layers" aria-label="Layers of the app, top to bottom">
        {ARCHITECTURE.layers.map(layer =>
          'boundary' in layer ? (
            <li key={layer.boundary} className="landing-boundary" aria-label="Boundary">
              {layer.boundary} <small>{layer.note}</small>
            </li>
          ) : (
            <li key={layer.name} className="landing-layer">
              <b>{layer.name}</b>
              <span>
                {layer.text}{' '}
                {layer.paths.map((path, index) => (
                  <span key={path}>
                    {index > 0 && ', '}
                    <span className="landing-mono">{path}</span>
                  </span>
                ))}
              </span>
              {'adapters' in layer && (
                <div className="landing-adapters">
                  {layer.adapters.map(adapter => (
                    <div key={adapter.name} className="landing-adapter">
                      {adapter.name}
                      <small>{adapter.note}</small>
                    </div>
                  ))}
                </div>
              )}
            </li>
          ),
        )}
      </ol>
    </div>
  </section>
)

export default Architecture
