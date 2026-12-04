import { FC } from 'react'
import { DEV_FACTS } from '../content'

const Facts: FC = () => (
  <div className="landing-wrap landing-facts">
    <ul>
      {DEV_FACTS.map(fact => (
        <li key={fact.value}>
          <strong>{fact.value}</strong>
          <span>{fact.text}</span>
        </li>
      ))}
    </ul>
  </div>
)

export default Facts
