import { FC } from 'react'
import { useLanding } from './LandingContext'
import { SHOT_SIZE, type Shot as ShotContent } from './content'

/** One screenshot in the current theme. Only the matching image is requested. */
const Shot: FC<{ shot: ShotContent; eager?: boolean }> = ({ shot, eager = false }) => {
  const { darkMode } = useLanding()
  return (
    <img
      src={`${import.meta.env.BASE_URL}landing/${shot.name}-${darkMode ? 'dark' : 'light'}.webp`}
      alt={shot.alt}
      width={SHOT_SIZE.width}
      height={SHOT_SIZE.height}
      loading={eager ? 'eager' : 'lazy'}
      decoding="async"
    />
  )
}

export default Shot

/** The browser-window frame the screenshots sit in. */
export const ShotFrame: FC<{ shot: ShotContent; eager?: boolean; showAddressBar?: boolean }> = ({
  shot,
  eager,
  showAddressBar = false,
}) => (
  <div className="landing-frame">
    {showAddressBar && (
      <div className="landing-frame-bar" aria-hidden="true">
        <i />
        <i />
        <i />
        <span>anindya.dev/worth</span>
      </div>
    )}
    <Shot shot={shot} eager={eager} />
  </div>
)
