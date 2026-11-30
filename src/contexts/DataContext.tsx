import { createContext, useContext, useState, useCallback, useEffect, useMemo, useRef, FC, ReactNode } from 'react'
import type { DomainApi } from '../api'
import type { Balance } from '../api/modules/balances'
import { useApi } from '../app/ApiContext'
import { useModuleSnapshot } from '../app/useModuleSnapshot'
import type { Account, BalanceEntry } from '../pages/data/types'

interface DataContextValue {
  accounts: Account[]
  balances: BalanceEntry[]
  allMonths: string[]
  /** True once the first read of accounts and balances has settled, so an empty list is real data. */
  isLoaded: boolean
  /** True while the latest read of accounts or balances failed; the lists then hold the last good data, or nothing. */
  loadFailed?: boolean
  setAccounts: (accounts: Account[]) => void
  setBalances: (balances: BalanceEntry[]) => void
  /** Reads accounts and balances again, e.g. to retry after a failed load. */
  reload?: () => void
}

const DataContext = createContext<DataContextValue>({
  accounts: [],
  balances: [],
  allMonths: [],
  isLoaded: true,
  setAccounts: () => {},
  setBalances: () => {},
})

export const useData = () => useContext(DataContext)

const selectAccounts = (api: DomainApi) => api.accounts.list()
const selectBalances = (api: DomainApi) => api.balances.list()

/**
 * Follow-up: remove with BalanceEntry. Balances are identified by (accountId, month) and have no id on disk or in
 * the API, but the Data page and the CSV import still read and assign `BalanceEntry.id`. Nothing relies on an id
 * surviving a reload, so each load numbers the rows 1..n by position.
 */
const withSyntheticIds = (balances: readonly Balance[]): BalanceEntry[] => balances.map((b, i) => ({ id: i + 1, ...b }))

const withoutIds = (balances: readonly BalanceEntry[]): Balance[] =>
  balances.map(({ accountId, month, balance }) => ({ accountId, month, balance }))

/**
 * Accounts and balances for the pages that still read them from context. Edits show immediately and are saved in
 * the background; a failed save reads the stored data back.
 */
export const DataProvider: FC<{ children: ReactNode }> = ({ children }) => {
  const api = useApi()
  const accountsSnapshot = useModuleSnapshot('accounts', selectAccounts)
  const balancesSnapshot = useModuleSnapshot('balances', selectBalances)
  const [accounts, setAccountsState] = useState<Account[]>([])
  const [balances, setBalancesState] = useState<BalanceEntry[]>([])
  const pendingAccounts = useRef(0)
  const pendingBalances = useRef(0)
  const { reload: reloadAccounts } = accountsSnapshot
  const { reload: reloadBalances } = balancesSnapshot
  const loadedAccounts = accountsSnapshot.status === 'ready' ? accountsSnapshot.value : null
  const loadedBalances = balancesSnapshot.status === 'ready' ? balancesSnapshot.value : null
  const accountsError = accountsSnapshot.error
  const balancesError = balancesSnapshot.error

  useEffect(() => {
    if (loadedAccounts && pendingAccounts.current === 0) setAccountsState([...loadedAccounts])
  }, [loadedAccounts])

  useEffect(() => {
    if (loadedBalances && pendingBalances.current === 0) setBalancesState(withSyntheticIds(loadedBalances))
  }, [loadedBalances])

  useEffect(() => {
    if (accountsError) console.error('Failed to load accounts:', accountsError.message)
  }, [accountsError])

  useEffect(() => {
    if (balancesError) console.error('Failed to load balances:', balancesError.message)
  }, [balancesError])

  const setAccounts = useCallback(
    (updated: Account[]) => {
      setAccountsState(updated)
      pendingAccounts.current++
      api.accounts
        .replace(updated)
        .then(result => {
          if (!result.ok) {
            console.error('Failed to save accounts:', result.error.message)
            reloadAccounts()
          }
        })
        .catch(console.error)
        .finally(() => {
          pendingAccounts.current--
        })
    },
    [api, reloadAccounts],
  )

  const setBalances = useCallback(
    (updated: BalanceEntry[]) => {
      setBalancesState(updated)
      pendingBalances.current++
      api.balances
        .replace(withoutIds(updated))
        .then(result => {
          if (!result.ok) {
            console.error('Failed to save balances:', result.error.message)
            reloadBalances()
          }
        })
        .catch(console.error)
        .finally(() => {
          pendingBalances.current--
        })
    },
    [api, reloadBalances],
  )

  const reload = useCallback(() => {
    reloadAccounts()
    reloadBalances()
  }, [reloadAccounts, reloadBalances])

  const allMonths = useMemo(() => [...new Set(balances.map(b => b.month))].sort(), [balances])
  const isLoaded = accountsSnapshot.status !== 'loading' && balancesSnapshot.status !== 'loading'
  const loadFailed = accountsSnapshot.status === 'error' || balancesSnapshot.status === 'error'

  const value = useMemo<DataContextValue>(
    () => ({ accounts, balances, allMonths, isLoaded, loadFailed, setAccounts, setBalances, reload }),
    [accounts, balances, allMonths, isLoaded, loadFailed, setAccounts, setBalances, reload],
  )

  return <DataContext.Provider value={value}>{children}</DataContext.Provider>
}

export default DataContext
