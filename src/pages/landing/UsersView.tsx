import { FC } from 'react'
import Faq from './Faq'
import FinalCta from './FinalCta'
import Features from './Features'
import Hero from './Hero'
import HowItWorks from './HowItWorks'
import TrustStrip from './TrustStrip'
import WhoItsFor from './WhoItsFor'
import YourData from './YourData'
import { USER_FAQ, USER_FINAL } from './content'

/** The plain-language view. It is the default and the one search engines see. */
const UsersView: FC = () => (
  <div className="landing-aud-users" id="panel-users">
    <Hero />
    <TrustStrip />
    <WhoItsFor />
    <Features />
    <HowItWorks />
    <YourData />
    <Faq id="faq" eyebrow={USER_FAQ.eyebrow} title={USER_FAQ.title} entries={USER_FAQ.entries} />
    <FinalCta id="final-h" title={USER_FINAL.title} text={USER_FINAL.text} />
  </div>
)

export default UsersView
