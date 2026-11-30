import { render, RenderOptions } from '@testing-library/react'
import { ReactElement } from 'react'
import { MemoryRouter } from 'react-router-dom'
import { SettingsProvider } from '../contexts/SettingsContext'
import { VaultProvider, useVault } from '../app/VaultContext'
import { LayoutProvider } from '../contexts/LayoutContext'
import { GoalsProvider } from '../contexts/GoalsContext'
import { DataProvider } from '../contexts/DataContext'
import { FlagProvider } from '../flags/FlagContext'
import { composeProviders } from '../utils/composeProviders'
import { DomainApiProvider } from '../app/ApiContext'
import type { FC, ReactNode } from 'react'

/** Composes the Domain API over whatever vault the surrounding VaultContext provides, as App.tsx does. */
const VaultApiProvider: FC<{ children: ReactNode }> = ({ children }) => {
  const { fileStore } = useVault()
  return <DomainApiProvider fileStore={fileStore}>{children}</DomainApiProvider>
}

/**
 * All app providers composed in dependency order, wrapped in MemoryRouter
 * for test use. Mirrors the provider stack in App.tsx.
 */
const AllProviders = composeProviders(
  MemoryRouter,
  VaultProvider,
  VaultApiProvider,
  SettingsProvider,
  LayoutProvider,
  GoalsProvider,
  DataProvider,
  FlagProvider,
)

export function renderWithProviders(ui: ReactElement, options?: Omit<RenderOptions, 'wrapper'>) {
  return render(ui, { wrapper: AllProviders, ...options })
}
