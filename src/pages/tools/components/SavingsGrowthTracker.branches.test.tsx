import { beforeEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor, within } from '@testing-library/react'
import { render } from '../../../test/apiTestUtils'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import SavingsGrowthTracker from './SavingsGrowthTracker'
import { parseCSV } from '../../budget/utils/csvParser'
import type { BudgetStore } from '../../budget/types'

const { mockReadJSON, mockWriteJSON, stableFileStore } = vi.hoisted(() => {
  const r = vi.fn((_p: string, fb: unknown) => Promise.resolve(fb))
  const w = vi.fn(() => Promise.resolve())
  return {
    mockReadJSON: r,
    mockWriteJSON: w,
    stableFileStore: {
      readJSON: r,
      writeJSON: w,
      exists: vi.fn((_path: string) => Promise.resolve(false)),
      listFiles: vi.fn((_dir: string) => Promise.resolve([] as string[])),
      readCSV: vi.fn((_path: string) => Promise.resolve([] as string[][])),
      subscribe: vi.fn(() => () => {}),
    },
  }
})

const mockUseData = vi.fn(() => ({
  accounts: [] as Array<{
    id: number
    name: string
    type: string
    owner: string
    status: 'active' | 'inactive'
    goalType: string
    nature: string
    allocation: string
  }>,
  balances: [] as Array<{ id: number; accountId: number; month: string; balance: number }>,
  allMonths: [] as string[],
  setAccounts: vi.fn(),
  setBalances: vi.fn(),
}))

vi.mock('../../../contexts/DataContext', () => ({
  useData: () => mockUseData(),
}))

vi.mock('../../../app/budgetRules', async importOriginal => ({
  ...(await importOriginal<typeof import('../../../app/budgetRules')>()),
  getIncomeGroups: vi.fn((groups: Array<{ type?: string; id?: string }>) =>
    groups.filter(g => g.type === 'income' || g.id === 'income-others'),
  ),
}))

// The calculations read the budget through the Domain API over the file store, so the staged store is served as files.
const loadBudgetStore = vi.fn<() => Promise<BudgetStore>>()

vi.mock('../../budget/utils/csvParser', () => ({
  parseCSV: vi.fn(() => []),
}))

vi.mock('../../../app/VaultContext', () => ({
  useVault: vi.fn(() => ({
    fileStore: stableFileStore,
    isReady: true,
    folderName: 'test',
    disconnect: vi.fn(),
    pickFolder: vi.fn(),
    enterDemo: vi.fn(),
    exitDemo: vi.fn(),
  })),
}))

vi.mock('../../../styles/SavingsGrowthTracker.css', () => ({}))

const baseAccount = {
  id: 1,
  name: 'Checking',
  type: 'liquid',
  owner: 'primary',
  status: 'active' as const,
  goalType: 'gw',
  nature: 'asset',
  allocation: 'cash',
}

const renderTracker = (initialRoute = '/net-worth/growth') =>
  render(
    <MemoryRouter initialEntries={[initialRoute]}>
      <SavingsGrowthTracker />
    </MemoryRouter>,
  )

beforeEach(() => {
  vi.clearAllMocks()
  mockReadJSON.mockImplementation(async (p: string, fb: unknown) => {
    if (p !== 'budget/categories.json') return fb
    const store = await loadBudgetStore()
    return { version: 1, years: store.years, categoryGroups: store.categoryGroups }
  })
  mockWriteJSON.mockResolvedValue(undefined)
  loadBudgetStore.mockResolvedValue({ csvs: {}, categoryGroups: [], configs: {}, years: [] })
  const stagedMonth = (path: string): string => path.replace(/^.*\//, '').replace(/\.csv$/, '')
  stableFileStore.listFiles.mockImplementation(async dir => {
    const store = await loadBudgetStore()
    if (dir === 'transactions') return store.years.map(String)
    const year = /^transactions\/(\d{4})$/.exec(dir)?.[1]
    return Object.keys(store.csvs)
      .filter(month => month.startsWith(`${year}-`))
      .map(month => `${month}.csv`)
  })
  stableFileStore.exists.mockImplementation(async path => {
    const store = await loadBudgetStore()
    return path.endsWith('.csv') && stagedMonth(path) in store.csvs
  })
  stableFileStore.readCSV.mockImplementation(async path => {
    const store = await loadBudgetStore()
    return [[store.csvs[stagedMonth(path)].csv]]
  })
  vi.mocked(parseCSV).mockReturnValue([])
  mockUseData.mockReturnValue({
    accounts: [baseAccount],
    balances: [],
    allMonths: [],
    setAccounts: vi.fn(),
    setBalances: vi.fn(),
  })
})

describe('SavingsGrowthTracker branch coverage', () => {
  it('falls back to the latest non-December month for year-end net worth', () => {
    mockUseData.mockReturnValue({
      accounts: [baseAccount],
      balances: [
        { id: 1, accountId: 1, month: '2024-06', balance: 80000 },
        { id: 2, accountId: 1, month: '2024-09', balance: 95000 },
      ],
      allMonths: ['2024-06', '2024-09'],
      setAccounts: vi.fn(),
      setBalances: vi.fn(),
    })

    renderTracker()

    expect(within(screen.getByTestId('year-card-2024')).getByText('$95,000')).toBeInTheDocument()
  })

  it('swallows budget parsing failures and still renders a net-worth-only savings row', async () => {
    vi.mocked(loadBudgetStore).mockResolvedValue({
      csvs: { '2024-01': { csv: 'bad-csv', month: '2024-01', uploadedAt: '' } },
      categoryGroups: [],
      configs: {},
      years: [2024],
    })
    vi.mocked(parseCSV).mockImplementation(() => {
      throw new Error('bad csv')
    })
    mockUseData.mockReturnValue({
      accounts: [baseAccount],
      balances: [{ id: 1, accountId: 1, month: '2024-12', balance: 42000 }],
      allMonths: ['2024-12'],
      setAccounts: vi.fn(),
      setBalances: vi.fn(),
    })

    renderTracker()

    const card = await screen.findByTestId('year-card-2024')
    expect(within(card).getByText('$42,000')).toBeInTheDocument()
    expect(card.querySelector('[data-sgt-field="netIncome"]')).toHaveTextContent('—')
  })

  it('falls back to empty overrides when fileStore readJSON rejects', async () => {
    mockReadJSON.mockRejectedValue(new Error('broken storage'))
    mockUseData.mockReturnValue({
      accounts: [baseAccount],
      balances: [{ id: 1, accountId: 1, month: '2024-12', balance: 42000 }],
      allMonths: ['2024-12'],
      setAccounts: vi.fn(),
      setBalances: vi.fn(),
    })

    renderTracker('/net-worth/growth/income')

    await waitFor(() => {
      expect(screen.getByTestId('year-card-2024')).toBeInTheDocument()
    })
    expect(screen.queryByText('$100,000')).not.toBeInTheDocument()
  })

  it('renders a savings row from overrides alone and shows N/A net worth', async () => {
    mockReadJSON.mockResolvedValue({ 2025: { netIncome: 90000, savings: 30000 } })

    renderTracker()

    const card = await screen.findByTestId('year-card-2025')
    expect(within(card).getByText('Net Worth')).toBeInTheDocument()
    expect(card.querySelector('[data-sgt-field="netWorth"]')).toHaveTextContent('N/A')
    await waitFor(() => {
      expect(card.querySelector('[data-sgt-field="netIncome"]')).toHaveTextContent('$90,000')
    })
  })

  it('clears a saved override when the edited value is blank', async () => {
    const user = userEvent.setup()
    mockReadJSON.mockResolvedValue({ 2024: { grossIncome: 100000 } })
    mockUseData.mockReturnValue({
      accounts: [baseAccount],
      balances: [{ id: 1, accountId: 1, month: '2024-12', balance: 10000 }],
      allMonths: ['2024-12'],
      setAccounts: vi.fn(),
      setBalances: vi.fn(),
    })

    renderTracker('/net-worth/growth/income')

    const btn = await screen.findByRole('button', { name: '$100,000' })
    await user.click(btn)
    const input = document.querySelector('.sgt-edit-input') as HTMLInputElement
    await user.clear(input)
    await user.tab()

    expect(mockWriteJSON).toHaveBeenCalledWith('savings-tracker-overrides.json', {})
  })

  it('shows zero deltas as dashes on the savings tab even after switching to percentage mode', async () => {
    const user = userEvent.setup()
    vi.mocked(loadBudgetStore).mockResolvedValue({
      csvs: {
        '2023-01': { csv: '2023-csv', month: '2023-01', uploadedAt: '' },
        '2024-01': { csv: '2024-csv', month: '2024-01', uploadedAt: '' },
      },
      categoryGroups: [{ id: 'income-others', name: 'Income', categories: ['Salary'], type: 'income' }],
      configs: {},
      years: [2023, 2024],
    })
    vi.mocked(parseCSV).mockImplementation(csv => {
      if (csv === '2023-csv' || csv === '2024-csv') {
        return [
          { date: '2024-01-15', amount: 10000, category: 'Salary' },
          { date: '2024-01-20', amount: -4000, category: 'Rent' },
        ]
      }
      return []
    })
    mockUseData.mockReturnValue({
      accounts: [baseAccount],
      balances: [
        { id: 1, accountId: 1, month: '2023-12', balance: 80000 },
        { id: 2, accountId: 1, month: '2024-12', balance: 86000 },
      ],
      allMonths: ['2023-12', '2024-12'],
      setAccounts: vi.fn(),
      setBalances: vi.fn(),
    })

    renderTracker()

    const card = await screen.findByTestId('year-card-2024')
    expect(within(card).getAllByText('—').length).toBeGreaterThanOrEqual(2)

    await user.click(screen.getByRole('button', { name: /Show YoY change as percentage/i }))
    expect(within(card).getAllByText('—').length).toBeGreaterThanOrEqual(2)
  })

  it('renders tax-rate deltas in points and percentages for falling tax rates', async () => {
    const user = userEvent.setup()
    mockReadJSON.mockResolvedValue({
      2023: { grossIncome: 100000, taxes: 30000 },
      2024: { grossIncome: 100000, taxes: 20000 },
    })
    mockUseData.mockReturnValue({
      accounts: [baseAccount],
      balances: [
        { id: 1, accountId: 1, month: '2023-12', balance: 50000 },
        { id: 2, accountId: 1, month: '2024-12', balance: 75000 },
      ],
      allMonths: ['2023-12', '2024-12'],
      setAccounts: vi.fn(),
      setBalances: vi.fn(),
    })

    renderTracker('/net-worth/growth/income')

    const card = await screen.findByTestId('year-card-2024')
    await waitFor(() => {
      expect(within(card).getByText('▼ 10.0 pts')).toBeInTheDocument()
    })

    await user.click(screen.getByRole('button', { name: /Show YoY change as percentage/i }))
    expect(within(card).getAllByText('▼ 33.3%').length).toBeGreaterThanOrEqual(2)
  })

  it('does not make budget-derived net income editable on the savings tab', async () => {
    vi.mocked(loadBudgetStore).mockResolvedValue({
      csvs: { '2024-01': { csv: '2024-csv', month: '2024-01', uploadedAt: '' } },
      categoryGroups: [{ id: 'income-others', name: 'Income', categories: ['Salary'], type: 'income' }],
      configs: {},
      years: [2024],
    })
    vi.mocked(parseCSV).mockReturnValue([
      { date: '2024-01-15', amount: 5000, category: 'Salary' },
      { date: '2024-01-20', amount: -2000, category: 'Rent' },
    ])
    mockUseData.mockReturnValue({
      accounts: [baseAccount],
      balances: [{ id: 1, accountId: 1, month: '2024-12', balance: 50000 }],
      allMonths: ['2024-12'],
      setAccounts: vi.fn(),
      setBalances: vi.fn(),
    })

    renderTracker()

    await screen.findByTestId('year-card-2024')
    expect(screen.queryByRole('button', { name: '$5,000' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '$3,000' })).not.toBeInTheDocument()
  })

  it('opens editing from an editable dash when Space is pressed', async () => {
    const user = userEvent.setup()
    mockUseData.mockReturnValue({
      accounts: [baseAccount],
      balances: [{ id: 1, accountId: 1, month: '2024-12', balance: 10000 }],
      allMonths: ['2024-12'],
      setAccounts: vi.fn(),
      setBalances: vi.fn(),
    })

    renderTracker('/net-worth/growth/income')

    const editableDash = screen.getAllByRole('button', { name: '—' })[0]
    editableDash.focus()
    await user.keyboard(' ')

    expect(document.querySelector('.sgt-edit-input')).toBeInTheDocument()
  })
})
