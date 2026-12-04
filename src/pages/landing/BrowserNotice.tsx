import { FC } from 'react'
import { NO_FOLDER_ACCESS_NOTICE } from './content'
import { useLanding } from './LandingContext'

/** Shown instead of the fine print when the browser can't open a folder. */
const BrowserNotice: FC = () => {
  const { audience } = useLanding()
  return (
    <p className="landing-notice" role="note">
      <strong>worth needs Chrome or Edge on a desktop.</strong> {NO_FOLDER_ACCESS_NOTICE[audience]}
    </p>
  )
}

export default BrowserNotice
