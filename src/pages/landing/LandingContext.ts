import { createContext, useContext } from 'react'
import type { Audience } from './useAudience'

export interface LandingActions {
  audience: Audience
  setAudience: (audience: Audience) => void
  openGetStarted: () => void
  enterDemo: () => void
  /** False in browsers without the File System Access API: Get Started is hidden and a notice explains why. */
  canPickFolder: boolean
  darkMode: boolean
}

export const LandingContext = createContext<LandingActions | null>(null)

export const useLanding = (): LandingActions => {
  const actions = useContext(LandingContext)
  if (!actions) throw new Error('useLanding must be used inside the landing page')
  return actions
}
