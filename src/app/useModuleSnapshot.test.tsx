import { act, render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { DomainApi, Result, Snapshot } from '../api'
import { err, ok } from '../api/result'
import { InMemoryChangeFeed } from '../data/changeFeed'
import { MemoryFileStore } from '../data/storage/adapters/memory'
import { DomainApiProvider } from './ApiContext'
import { useModuleSnapshot } from './useModuleSnapshot'

const snap = (value: string, revision = 'r1'): Result<Snapshot<string>> => ok({ value, revision })

const harness = () => {
  const feed = new InMemoryChangeFeed()
  const api = { subscribe: (h, f) => feed.subscribe(h, f) } as DomainApi
  return { feed, api }
}

const Probe = ({ select }: { select: (api: DomainApi) => Promise<Result<Snapshot<string>>> }) => {
  const s = useModuleSnapshot('accounts', select)
  return (
    <div>
      <span data-testid="status">{s.status}</span>
      <span data-testid="value">{s.value ?? ''}</span>
      <span data-testid="revision">{s.revision ?? ''}</span>
      <span data-testid="error">{s.error?.code ?? ''}</span>
      <button onClick={s.reload}>reload</button>
    </div>
  )
}

const mount = (api: DomainApi, select: (api: DomainApi) => Promise<Result<Snapshot<string>>>) =>
  render(
    <DomainApiProvider fileStore={new MemoryFileStore()} api={api}>
      <Probe select={select} />
    </DomainApiProvider>,
  )

describe('useModuleSnapshot', () => {
  it('starts in loading and becomes ready with the value and revision', async () => {
    const { api } = harness()
    mount(api, async () => snap('hello', 'r7'))
    expect(screen.getByTestId('status')).toHaveTextContent('loading')
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('ready'))
    expect(screen.getByTestId('value')).toHaveTextContent('hello')
    expect(screen.getByTestId('revision')).toHaveTextContent('r7')
  })

  it('reports the error of a failed result', async () => {
    const { api } = harness()
    mount(api, async () => err('Corrupt', 'bad'))
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('error'))
    expect(screen.getByTestId('error')).toHaveTextContent('Corrupt')
  })

  it('turns a rejected call into an Internal error', async () => {
    const { api } = harness()
    mount(api, async () => {
      throw new Error('boom')
    })
    await waitFor(() => expect(screen.getByTestId('error')).toHaveTextContent('Internal'))
  })

  it('reloads when its module changes and ignores other modules', async () => {
    const { api, feed } = harness()
    let n = 0
    const select = vi.fn(async () => snap(`v${++n}`))
    mount(api, select)
    await waitFor(() => expect(screen.getByTestId('value')).toHaveTextContent('v1'))

    act(() => feed.emit({ module: 'budget', cause: 'local', revision: 'x' }))
    expect(select).toHaveBeenCalledTimes(1)

    act(() => feed.emit({ module: 'accounts', cause: 'external', revision: 'x' }))
    await waitFor(() => expect(screen.getByTestId('value')).toHaveTextContent('v2'))
  })

  it('reloads on demand', async () => {
    const { api } = harness()
    let n = 0
    mount(api, async () => snap(`v${++n}`))
    await waitFor(() => expect(screen.getByTestId('value')).toHaveTextContent('v1'))
    act(() => screen.getByText('reload').click())
    await waitFor(() => expect(screen.getByTestId('value')).toHaveTextContent('v2'))
  })

  it('drops a stale result that resolves after a newer load', async () => {
    const { api, feed } = harness()
    const resolvers: Array<(r: Result<Snapshot<string>>) => void> = []
    mount(api, () => new Promise(resolve => resolvers.push(resolve)))
    act(() => feed.emit({ module: 'accounts', cause: 'local', revision: 'x' }))
    await act(async () => resolvers[1](snap('new')))
    await act(async () => resolvers[0](snap('old')))
    expect(screen.getByTestId('value')).toHaveTextContent('new')
  })

  it('does not update after unmount', async () => {
    const { api, feed } = harness()
    let resolve: (r: Result<Snapshot<string>>) => void = () => undefined
    const { unmount } = mount(api, () => new Promise(r => (resolve = r)))
    unmount()
    const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    await act(async () => resolve(snap('late')))
    feed.emit({ module: 'accounts', cause: 'local', revision: 'x' })
    expect(errors).not.toHaveBeenCalled()
    errors.mockRestore()
  })

  it('useApi throws outside a provider', () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    expect(() => render(<Probe select={async () => snap('x')} />)).toThrow('DomainApiProvider')
    errors.mockRestore()
  })
})
