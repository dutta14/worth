import { FC } from 'react'
import { CodeFigure } from '../code'
import { BUILD } from '../content'

const Build: FC = () => (
  <section id="build" aria-labelledby="build-h">
    <div className="landing-wrap landing-split landing-top">
      <div>
        <p className="landing-eyebrow">{BUILD.eyebrow}</p>
        <h2 id="build-h">{BUILD.title}</h2>
        <p className="landing-section-lede">{BUILD.lede}</p>
        <table className="landing-stack">
          <caption>{BUILD.stackCaption}</caption>
          <tbody>
            {BUILD.stack.map(row => (
              <tr key={row.label}>
                <th scope="row">{row.label}</th>
                <td>{row.value}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <CodeFigure label="Run worth locally" panes={[{ title: 'terminal', lines: BUILD.terminal }]} />
    </div>
  </section>
)

export default Build
