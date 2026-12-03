import { FC } from 'react'
import { HOW } from './content'
import { useLanding } from './LandingContext'

const HowItWorks: FC = () => {
  const { openGetStarted, canPickFolder } = useLanding()
  return (
    <section id="how" aria-labelledby="how-h" className="landing-flush-top">
      <div className="landing-wrap">
        <div className="landing-center">
          <p className="landing-eyebrow">{HOW.eyebrow}</p>
          <h2 id="how-h">{HOW.title}</h2>
          <p className="landing-section-lede">{HOW.lede}</p>
        </div>
        <ol className="landing-steps">
          {HOW.steps.map(step => (
            <li key={step.title} className="landing-step">
              <h3>{step.title}</h3>
              <p>{step.text}</p>
            </li>
          ))}
        </ol>
        {canPickFolder && (
          <div className="landing-cta-row landing-after-steps">
            <button className="landing-btn landing-btn-primary landing-btn-lg" type="button" onClick={openGetStarted}>
              Get Started
            </button>
          </div>
        )}
      </div>
    </section>
  )
}

export default HowItWorks
