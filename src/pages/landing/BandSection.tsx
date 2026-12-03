import { FC, ReactNode } from 'react'
import { Inline } from './Inline'
import type { Point } from './content'

interface Props {
  id: string
  eyebrow: string
  title: string
  lede: string
  points: readonly Point[]
  /** `band-grid` for the users view, `split` for the developers view. */
  layout: 'band-grid' | 'split'
  /** Shown under the list, left column. */
  footer?: ReactNode
  /** The right column. */
  children: ReactNode
}

/** The dark band used by "Your data" and "Guarantees": copy and a list on the left, a code figure on the right. */
const BandSection: FC<Props> = ({ id, eyebrow, title, lede, points, layout, footer, children }) => (
  <section className="landing-band" id={id} aria-labelledby={`${id}-h`}>
    <div className={`landing-wrap landing-${layout}`}>
      <div>
        <p className="landing-eyebrow">{eyebrow}</p>
        <h2 id={`${id}-h`}>{title}</h2>
        <p className="landing-section-lede">{lede}</p>
        <ul className={layout === 'split' ? 'landing-points' : undefined}>
          {points.map(point => (
            <li key={point.lead}>
              <span>
                <b>{point.lead}</b> <Inline text={point.text} />
              </span>
            </li>
          ))}
        </ul>
        {footer}
      </div>
      {children}
    </div>
  </section>
)

export default BandSection
