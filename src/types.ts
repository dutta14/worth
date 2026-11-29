import { FC } from 'react'
import type { FinancialGoal, GwGoal } from './api/modules/goals'

export type { FinancialGoal, GwGoal }

export type PageType = 'home' | 'goal' | 'net-worth' | 'budget' | 'transactions' | 'drive' | 'taxes' | 'guide'

export interface NavigationProps {
  currentPage: PageType
  setCurrentPage: (page: PageType) => void
  /** Navigates to a path and, on mobile, closes the sidebar. Defaults to the router's navigate. */
  navigateTo?: (path: string) => void
}

export type PageRenderer = {
  [key in PageType]: FC<Record<string, never>>
}
