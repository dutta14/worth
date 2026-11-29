import { FC, ReactElement, ReactNode, useState } from 'react'
import {
  render as rtlRender,
  renderHook as rtlRenderHook,
  type RenderHookOptions,
  type RenderOptions,
} from '@testing-library/react'
import type { DomainApi } from '../api'
import { DomainApiProvider } from '../app/ApiContext'
import { MemoryFileStore } from '../utils/memoryFileStore'
import type { FileStore } from '../utils/fileStoreTypes'

interface Props {
  children: ReactNode
  /** Defaults to a fresh in-memory vault per mount. */
  store?: FileStore
  /** Replaces the composed API entirely. */
  api?: DomainApi
}

/** Mounts the real composed Domain API over an in-memory vault, for hooks and components under test. */
export const ApiTestProvider: FC<Props> = ({ children, store, api }) => {
  const [own] = useState<FileStore>(() => store ?? new MemoryFileStore())
  return (
    <DomainApiProvider fileStore={store ?? own} api={api}>
      {children}
    </DomainApiProvider>
  )
}

type Wrapper = RenderOptions['wrapper']

const withApi = (inner?: Wrapper): FC<{ children: ReactNode }> => {
  const Inner = inner as FC<{ children: ReactNode }> | undefined
  const Wrapped: FC<{ children: ReactNode }> = ({ children }) => (
    <ApiTestProvider>{Inner ? <Inner>{children}</Inner> : children}</ApiTestProvider>
  )
  return Wrapped
}

/** `render` with the Domain API mounted around the tree (outside any wrapper the caller passes). */
export const render = (ui: ReactElement, options: Omit<RenderOptions, 'queries'> = {}) =>
  rtlRender(ui, { ...options, wrapper: withApi(options.wrapper) })

/** `renderHook` with the Domain API mounted around the tree (outside any wrapper the caller passes). */
export const renderHook = <Result, Props>(
  callback: (props: Props) => Result,
  options: Omit<RenderHookOptions<Props>, 'queries'> = {},
) => rtlRenderHook(callback, { ...options, wrapper: withApi(options.wrapper) })
