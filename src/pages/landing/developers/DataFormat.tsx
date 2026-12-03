import { FC } from 'react'
import { CodeFigure } from '../code'
import { DATA_FORMAT } from '../content'
import { Inline } from '../Inline'

const DataFormat: FC = () => (
  <section id="format" aria-labelledby="format-h" className="landing-flush-top">
    <div className="landing-wrap">
      <div className="landing-split landing-top">
        <div>
          <p className="landing-eyebrow">{DATA_FORMAT.eyebrow}</p>
          <h2 id="format-h">{DATA_FORMAT.title}</h2>
          <p className="landing-section-lede">{DATA_FORMAT.lede}</p>
          <ul className="landing-points">
            {DATA_FORMAT.points.map(point => (
              <li key={point.lead}>
                <span>
                  <b>{point.lead}</b> <Inline text={point.text} />
                </span>
              </li>
            ))}
          </ul>
        </div>
        <CodeFigure label="Folder layout" panes={[{ title: DATA_FORMAT.treeTitle, lines: DATA_FORMAT.tree }]} />
      </div>
    </div>
  </section>
)

export default DataFormat
