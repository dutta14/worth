import { FC, ReactElement, ReactNode, useMemo } from 'react'
import {
  render as rtlRender,
  renderHook as rtlRenderHook,
  type RenderHookOptions,
  type RenderOptions,
} from '@testing-library/react'
import type { DomainApi } from '../api'
import type { BudgetApi } from '../api/modules/budget'
import { DomainApiProvider, useApi } from '../app/ApiContext'
import { useFileStore } from '../contexts/FileStoreContext'

interface Props {
  children: ReactNode
  /** Replaces the composed API entirely. */
  api?: DomainApi
}

/**
 * Mounts the real composed Domain API over the FileStore of the surrounding FileStoreContext (its in-memory default
 * when there is none). A FileStoreTestProvider inside mounts its own API over its own store, which then wins.
 */
export const ApiTestProvider: FC<Props> = ({ children, api }) => {
  const { fileStore } = useFileStore()
  return (
    <DomainApiProvider fileStore={fileStore} api={api}>
      {children}
    </DomainApiProvider>
  )
}

type Wrapper = RenderOptions['wrapper']

const BudgetOverlay: FC<{ budget: Partial<BudgetApi>; children: ReactNode }> = ({ budget, children }) => {
  const real = useApi()
  const { fileStore } = useFileStore()
  const api = useMemo(() => ({ ...real, budget: { ...real.budget, ...budget } }) as DomainApi, [real, budget])
  return (
    <DomainApiProvider fileStore={fileStore} api={api}>
      {children}
    </DomainApiProvider>
  )
}

/** A wrapper that answers the given budget methods itself and leaves the rest of the composed API alone. */
export const budgetWrapper =
  (budget: Partial<BudgetApi>): FC<{ children: ReactNode }> =>
  ({ children }) => <BudgetOverlay budget={budget}>{children}</BudgetOverlay>

const withApi = (inner?: Wrapper): FC<{ children: ReactNode }> => {
  const Inner = inner as FC<{ children: ReactNode }> | undefined
  const Wrapped: FC<{ children: ReactNode }> = ({ children }) => (
    <ApiTestProvider>{Inner ? <Inner>{children}</Inner> : children}</ApiTestProvider>
  )
  return Wrapped
}

/** `render` with the Domain API mounted around the tree. */
export const render = (ui: ReactElement, options: Omit<RenderOptions, 'queries'> = {}) =>
  rtlRender(ui, { ...options, wrapper: withApi(options.wrapper) })

/** `renderHook` with the Domain API mounted around the tree. */
export const renderHook = <Result, Props>(
  callback: (props: Props) => Result,
  options: Omit<RenderHookOptions<Props>, 'queries'> = {},
) => rtlRenderHook(callback, { ...options, wrapper: withApi(options.wrapper) })
