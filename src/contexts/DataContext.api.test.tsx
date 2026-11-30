import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, act, waitFor } from '@testing-library/react'
import { DataProvider, useData } from './DataContext'
import { FileStoreTestProvider } from '../test/fileStoreTestUtils'
import { MemoryFileStore } from '../data/storage/adapters/memory'

function Consumer() {
  const { balances, accounts, setBalances, setAccounts } = useData()
  return (
    <div>
      <span data-testid="balances">{JSON.stringify(balances)}</span>
      <span data-testid="accounts">{JSON.stringify(accounts)}</span>
      <button
        onClick={() =>
          setBalances([
            { id: 40, accountId: 1, month: '2024-02', balance: 20 },
            { id: 41, accountId: 1, month: '2023-12', balance: 10 },
          ])
        }
      >
        save balances
      </button>
      <button onClick={() => setAccounts([{ id: 1, name: '', type: 'liquid' } as never])}>save bad accounts</button>
    </div>
  )
}

let store: MemoryFileStore

beforeEach(() => {
  store = new MemoryFileStore()
})

const renderConsumer = () =>
  render(
    <FileStoreTestProvider store={store}>
      <DataProvider>
        <Consumer />
      </DataProvider>
    </FileStoreTestProvider>,
  )

describe('DataContext over the Domain API', () => {
  it('numbers loaded balances 1..n in stored order, since balances have no id on disk', async () => {
    await store.writeCSV('balances/2023.csv', [
      ['month', 'accountId', 'balance'],
      ['2023-12', '1', '10'],
    ])
    await store.writeCSV('balances/2024.csv', [
      ['month', 'accountId', 'balance'],
      ['2024-01', '1', '30'],
    ])

    renderConsumer()

    await waitFor(() =>
      expect(JSON.parse(screen.getByTestId('balances').textContent!)).toEqual([
        { id: 1, accountId: 1, month: '2023-12', balance: 10 },
        { id: 2, accountId: 1, month: '2024-01', balance: 30 },
      ]),
    )
  })

  it('writes balances without ids, one file per year', async () => {
    renderConsumer()
    await waitFor(() => expect(screen.getByTestId('balances')).toHaveTextContent('[]'))

    act(() => screen.getByText('save balances').click())

    await waitFor(async () => expect(await store.exists('balances/2024.csv')).toBe(true))
    expect(await store.readCSV('balances/2023.csv')).toEqual([
      ['month', 'accountId', 'balance'],
      ['2023-12', '1', '10'],
    ])
  })

  it('reads the stored accounts back when a save is refused', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    await store.writeJSON('accounts.json', [
      { id: 1, name: 'Checking', type: 'liquid', owner: 'primary', status: 'active', goalType: 'gw' },
    ])
    renderConsumer()
    await waitFor(() => expect(JSON.parse(screen.getByTestId('accounts').textContent!)).toHaveLength(1))

    act(() => screen.getByText('save bad accounts').click())

    await waitFor(() => expect(errorSpy).toHaveBeenCalledWith('Failed to save accounts:', expect.any(String)))
    await waitFor(() => expect(JSON.parse(screen.getByTestId('accounts').textContent!)[0].name).toBe('Checking'))
    errorSpy.mockRestore()
  })
})
