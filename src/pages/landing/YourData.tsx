import { FC } from 'react'
import BandSection from './BandSection'
import { CodeLines } from './code'
import { FOLDER_TREE_SUMMARY, USER_DATA } from './content'
import { AudienceLink } from './links'

const YourData: FC = () => (
  <BandSection
    id="privacy"
    eyebrow={USER_DATA.eyebrow}
    title={USER_DATA.title}
    lede={USER_DATA.lede}
    points={USER_DATA.points}
    layout="band-grid"
    footer={
      <p className="landing-band-more">
        <AudienceLink className="landing-textlink" to="developers" href="#format">
          {USER_DATA.crossLink}
        </AudienceLink>
      </p>
    }
  >
    <pre className="landing-tree" aria-label="Example of the files worth keeps in your folder">
      <CodeLines lines={FOLDER_TREE_SUMMARY} />
    </pre>
  </BandSection>
)

export default YourData
