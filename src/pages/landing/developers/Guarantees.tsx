import { FC } from 'react'
import BandSection from '../BandSection'
import { CodeFigure } from '../code'
import { GUARANTEES } from '../content'

const Guarantees: FC = () => (
  <BandSection
    id="guarantees"
    eyebrow={GUARANTEES.eyebrow}
    title={GUARANTEES.title}
    lede={GUARANTEES.lede}
    points={GUARANTEES.points}
    layout="split"
  >
    <CodeFigure label="Example backup layout" panes={[{ title: GUARANTEES.backupsTitle, lines: GUARANTEES.backups }]} />
  </BandSection>
)

export default Guarantees
