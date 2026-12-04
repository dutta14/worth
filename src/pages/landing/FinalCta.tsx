import { FC, ReactNode } from 'react'
import { useLanding } from './LandingContext'

interface Props {
  id: string
  title: string
  text: string
  /** Extra text-link actions beside the buttons. */
  actions?: ReactNode
  /** A line under the buttons. */
  note?: ReactNode
}

/** The closing card, shared by both views. */
const FinalCta: FC<Props> = ({ id, title, text, actions, note }) => {
  const { openGetStarted, enterDemo, canPickFolder } = useLanding()
  return (
    <section className="landing-final landing-flush-top" aria-labelledby={id}>
      <div className="landing-wrap">
        <div className="landing-final-card">
          <h2 id={id}>{title}</h2>
          <p>{text}</p>
          <div className="landing-cta-row">
            {canPickFolder && (
              <button className="landing-btn landing-btn-primary landing-btn-lg" type="button" onClick={openGetStarted}>
                Get Started
              </button>
            )}
            <button className="landing-btn landing-btn-ghost landing-btn-lg" type="button" onClick={enterDemo}>
              Explore with demo data
            </button>
            {actions}
          </div>
          {note}
        </div>
      </div>
    </section>
  )
}

export default FinalCta
