import { describe, it, expect } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { FileStoreTestProvider } from '../test/fileStoreTestUtils'
import { MemoryFileStore } from '../data/storage/adapters/memory'
import { useSearchIndexData } from './useSearchIndexData'

const groups = [{ id: 'food', name: 'Food', categories: ['Groceries'] }]

const makeWrapper = (store: MemoryFileStore) =>
  function Wrapper({ children }: { children: ReactNode }) {
    return <FileStoreTestProvider store={store}>{children}</FileStoreTestProvider>
  }

describe('useSearchIndexData', () => {
  it('loads the slices from the API while enabled', async () => {
    const store = new MemoryFileStore()
    await store.writeJSON('budget/categories.json', { categoryGroups: groups })
    await store.writeJSON('allocation.json', [{ id: 'r1', name: 'Aggressive', scope: 'primary' }])
    const { result } = renderHook(() => useSearchIndexData(true), { wrapper: makeWrapper(store) })

    await waitFor(() => expect(result.current.categoryGroups?.map(g => g.id)).toContain('food'))
    expect(result.current.allocationRatios).toEqual([{ id: 'r1', name: 'Aggressive', scope: 'primary' }])
  })

  it('reads nothing from the data folder while disabled', async () => {
    const store = new MemoryFileStore()
    await store.writeJSON('budget/categories.json', { categoryGroups: groups })
    const { result } = renderHook(() => useSearchIndexData(false), { wrapper: makeWrapper(store) })

    expect(result.current.categoryGroups).toEqual([])
  })

  it('reads again when an indexed file changes while enabled', async () => {
    const store = new MemoryFileStore()
    const { result } = renderHook(() => useSearchIndexData(true), { wrapper: makeWrapper(store) })
    await waitFor(() => expect(result.current.allocationRatios).toEqual([]))

    await act(async () => {
      await store.writeJSON('allocation.json', [{ id: 'r2', name: 'Cautious', scope: 'primary' }])
    })

    await waitFor(() =>
      expect(result.current.allocationRatios).toEqual([{ id: 'r2', name: 'Cautious', scope: 'primary' }]),
    )
  })
})
