import { FC, MouseEvent, ReactNode } from 'react'
import { useLanding } from './LandingContext'
import type { Audience } from './useAudience'

const isPlainClick = (event: MouseEvent): boolean =>
  event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey

const idOf = (href: string): string => href.replace(/^#/, '')

/** Scrolls to a section. `main` means the top of the page; the hash route in the URL is never touched. */
const goTo = (id: string, behavior: ScrollBehavior): void => {
  if (id === 'main') {
    window.scrollTo({ top: 0, behavior })
    document.getElementById('main')?.focus({ preventScroll: true })
    return
  }
  document.getElementById(id)?.scrollIntoView({ behavior })
}

interface SectionLinkProps {
  href: string
  className?: string
  ariaLabel?: string
  children: ReactNode
}

/**
 * An in-page anchor. The app uses hash routing, so a plain `#section` href would be read as a route; the click is
 * handled here instead and the URL stays as it is.
 */
export const SectionLink: FC<SectionLinkProps> = ({ href, className, ariaLabel, children }) => (
  <a
    href={href}
    className={className}
    aria-label={ariaLabel}
    onClick={event => {
      if (!isPlainClick(event)) return
      event.preventDefault()
      goTo(idOf(href), 'auto')
    }}
  >
    {children}
  </a>
)

interface AudienceLinkProps extends SectionLinkProps {
  to: Audience
}

/** A link that switches the view, then lands on a section of the other view. Modified clicks are left to the browser. */
export const AudienceLink: FC<AudienceLinkProps> = ({ to, href, className, children }) => {
  const { setAudience } = useLanding()
  return (
    <a
      href={href}
      className={className}
      onClick={event => {
        if (!isPlainClick(event)) return
        event.preventDefault()
        setAudience(to)
        const id = idOf(href)
        // The other view may still be loading; wait for its section to exist.
        let attempts = 0
        const land = (): void => {
          if (document.getElementById(id) || id === 'main' || attempts >= 60) goTo(id, 'instant')
          else {
            attempts += 1
            requestAnimationFrame(land)
          }
        }
        requestAnimationFrame(land)
      }}
    >
      {children}
    </a>
  )
}

export const ExternalLink: FC<{ href: string; className?: string; children: ReactNode }> = ({
  href,
  className,
  children,
}) => (
  <a href={href} className={className} target="_blank" rel="noopener">
    {children}
  </a>
)
