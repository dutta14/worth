import { FC } from 'react'
import { Inline } from './Inline'
import { ExternalLink } from './links'
import { wikiPage, type FaqEntry } from './content'

interface Props {
  id: string
  eyebrow: string
  title: string
  entries: readonly FaqEntry[]
}

/** Native `details` questions. Each answer is short and ends with a link to the wiki page that owns the full answer. */
const Faq: FC<Props> = ({ id, eyebrow, title, entries }) => (
  <section id={id} aria-labelledby={`${id}-h`}>
    <div className="landing-wrap">
      <div className="landing-center">
        <p className="landing-eyebrow">{eyebrow}</p>
        <h2 id={`${id}-h`}>{title}</h2>
      </div>
      <div className="landing-faq">
        {entries.map(entry => (
          <details key={entry.question}>
            <summary>{entry.question}</summary>
            <p>
              <Inline text={entry.answer} />{' '}
              <ExternalLink href={wikiPage(entry.wikiPage)} className="landing-faq-more">
                {entry.wikiLabel} →
              </ExternalLink>
            </p>
          </details>
        ))}
      </div>
    </div>
  </section>
)

export default Faq
