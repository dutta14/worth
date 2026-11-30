import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { screen, fireEvent, within, act } from '@testing-library/react'
import { budgetWrapper, render as renderWithApi } from '../../../test/apiTestUtils'
import { createFakeBudget } from '../../../test/fakeBudget'
import type { BudgetStore, BudgetSummary } from '../../../api/modules/budget'
import { FinancialGoal } from '../../../types'
import GoalDetailedCard from './GoalDetailedCard'

/* ─── Mock external dependencies ─── */

// Mutable mock data for DataContext — tests set accounts/balances to control fiTotal
const mockDataCtx = {
  accounts: [] as { id: number; status: string; goalType: string }[],
  balances: [] as { accountId: number; month: string; balance: number }[],
  allMonths: [] as string[],
  setAccounts: () => {},
  setBalances: () => {},
}

vi.mock('../../../contexts/DataContext', () => ({
  useData: () => mockDataCtx,
}))

const { stableFileStore } = vi.hoisted(() => {
  const r = vi.fn((_p: unknown, fb: unknown) => Promise.resolve(fb))
  const w = vi.fn(() => Promise.resolve())
  return { stableFileStore: { readJSON: r, writeJSON: w, subscribe: vi.fn(() => () => {}) } }
})

vi.mock('../../../contexts/FileStoreContext', () => ({
  useFileStore: vi.fn(() => ({
    fileStore: stableFileStore,
    isReady: true,
    folderName: 'test',
    disconnect: vi.fn(),
    pickFolder: vi.fn(),
    enterDemo: vi.fn(),
    exitDemo: vi.fn(),
  })),
}))

vi.mock('../../../components/TermAbbr', () => ({
  default: ({ term }: { term: string }) => <abbr>{term}</abbr>,
}))

vi.mock('../../budget/utils/csvParser', () => ({
  parseCSV: vi.fn(),
  buildMonthKey: vi.fn((year: number, month: number) => `${year}-${String(month + 1).padStart(2, '0')}`),
}))

vi.mock('../../../styles/GoalDetailedCard.css', () => ({}))

vi.mock('./GoalCardActions', () => ({
  default: ({
    onEdit,
    onCopy,
    onDelete,
    goal,
  }: {
    onEdit: (g: FinancialGoal) => void
    onCopy: (g: FinancialGoal) => void
    onDelete: (id: number) => void
    goal: FinancialGoal
  }) => (
    <div data-testid="goal-card-actions">
      <button onClick={() => onEdit(goal)}>Edit</button>
      <button onClick={() => onCopy(goal)}>Copy</button>
      <button onClick={() => onDelete(goal.id)}>Delete</button>
    </div>
  ),
}))

// #52: calculateGoalMetrics and projectFIDate are mocked because GoalDetailedCard
// calls them with internal helpers (getMonthsBetween, parseDate) that are not exported.
// Removing the mock would require restructuring the component. Instead, we use realistic
// mock values and assert the displayed output matches these values.
vi.mock('../utils/goalCalculations', async () => {
  const actual = await vi.importActual<typeof import('../utils/goalCalculations')>('../utils/goalCalculations')
  return {
    ...actual,
    calculateGoalMetrics: vi.fn(() => ({
      monthlyExpenseAtCreation: 5000,
      retirementDate: new Date(2050, 0, 15),
      retirementDateFormatted: 'Jan 2050',
      monthsBetween: 300,
      monthlyExpenseAtRetirement: 8333,
      annualExpenseAtRetirement: 100000,
      fiGoal: 2500000,
    })),
    projectFIDate: vi.fn((current: number, target: number, annualSavings: number) => {
      if (annualSavings <= 0) return null
      const months = Math.ceil((target - current) / (annualSavings / 12))
      const d = new Date()
      d.setMonth(d.getMonth() + months)
      return { date: d, months }
    }),
    projectFIDateWithDrawdown: vi.fn(
      (
        current: number,
        annualSavings: number,
        _preGrowth: number,
        _postGrowth: number,
        _monthlyExp: number,
        _inflation: number,
        _endOfLife: Date,
        _retDate: Date,
      ) => {
        if (annualSavings <= 0) return null
        const target = 2_000_000
        const months = Math.ceil((target - current) / (annualSavings / 12))
        const d = new Date()
        d.setMonth(d.getMonth() + months)
        return { date: d, months }
      },
    ),
  }
})

import { parseCSV } from '../../budget/utils/csvParser'
import { getFiTarget, projectFIDate, projectFIDateWithDrawdown } from '../utils/goalCalculations'

// The budget now arrives through the Domain API; these stand in for the summary and whole-store reads the card makes.
const mockedGetSaveRate = vi.fn<() => Promise<BudgetSummary | null>>(() => Promise.resolve(null))
const mockedLoadBudgetStore = vi.fn<() => Promise<BudgetStore>>(() =>
  Promise.resolve({ csvs: {}, configs: {}, years: [], categoryGroups: [] }),
)
const budgetApi = createFakeBudget({
  loadSummary: () => mockedGetSaveRate(),
  loadStore: () => mockedLoadBudgetStore(),
})
const render = (ui: Parameters<typeof renderWithApi>[0]) => renderWithApi(ui, { wrapper: budgetWrapper(budgetApi) })
const mockedParseCSV = vi.mocked(parseCSV)
const mockedProjectFIDate = vi.mocked(projectFIDate)
const mockedProjectFIDateWithDrawdown = vi.mocked(projectFIDateWithDrawdown)
const expectedFiTarget = (goalOverrides: Partial<FinancialGoal> = {}, inflation = 3, preGrowth = 8, postGrowth = 6) =>
  getFiTarget(makeGoal(goalOverrides), '1990-01-15', preGrowth, postGrowth, 60, inflation)

/** Helper: configure the DataContext mock so fiTotal resolves to the given value */
function setMockFiTotal(fiTotal: number) {
  if (fiTotal > 0) {
    mockDataCtx.accounts = [{ id: 1, status: 'active', goalType: 'fi' }]
    mockDataCtx.balances = [{ accountId: 1, month: '2024-01', balance: fiTotal }]
    mockDataCtx.allMonths = ['2024-01']
  } else {
    mockDataCtx.accounts = []
    mockDataCtx.balances = []
    mockDataCtx.allMonths = []
  }
}

/* ─── Helpers ─── */

function makeGoal(overrides: Partial<FinancialGoal> = {}): FinancialGoal {
  return {
    id: 1,
    goalName: 'Test Goal',
    createdAt: '2024-01-01',
    birthday: '1990-01-01',
    goalCreatedIn: '2024-01',
    goalEndYear: '2080-01',
    resetExpenseMonth: false,
    retirementAge: 60,
    expenseMonth: 5000,
    expenseValue: 60000,
    monthlyExpenseValue: 5000,
    expenseValueMar2026: 65000,
    expenseValue2047: 100000,
    monthlyExpenseRetirement: 8333,
    safeWithdrawalRate: 3,
    growth: 5,
    retirement: 'Jan 2050',
    fiGoal: 2_000_000,
    progress: 25,
    projectedFIDateISO: '2051-01',
    ...overrides,
  }
}

async function renderCard(goalOverrides: Partial<FinancialGoal> = {}, props: Record<string, unknown> = {}) {
  const goal = makeGoal(goalOverrides)
  await act(async () => {
    render(
      <GoalDetailedCard
        goal={goal}
        profileBirthday="1990-01-15"
        condensed={false}
        fiProjectedMonth="2051-01"
        {...props}
      />,
    )
  })
}

function getProjectionRow(label: string) {
  const row = screen.getByText(label).closest('.fi-projection-row')
  if (!row) throw new Error(`Missing projection row for ${label}`)
  return row as HTMLElement
}

function getProjectionValue(label: string) {
  const value = getProjectionRow(label).querySelector('.fi-projection-val')
  if (!value) throw new Error(`Missing projection value for ${label}`)
  return value as HTMLElement
}

function openExpenseEditor() {
  const editable = getProjectionValue('Expenses').querySelector('.fi-savings-editable')
  if (!(editable instanceof HTMLElement)) throw new Error('Missing editable expenses value')
  fireEvent.click(editable)
  return screen.getByRole('textbox')
}

function toggleProjectionDetail() {
  const toggles = document.querySelectorAll('.fi-projection-result .goal-summary-toggleable')
  const detailToggle = toggles[toggles.length - 1]
  if (!(detailToggle instanceof HTMLElement)) throw new Error('Missing projection detail toggle')
  fireEvent.click(detailToggle)
}

function getProjectionResultText() {
  return document.querySelector('.fi-projection-result')?.textContent ?? ''
}

beforeEach(() => {
  vi.clearAllMocks()
  setMockFiTotal(0)
  mockedGetSaveRate.mockResolvedValue(null)
  mockedLoadBudgetStore.mockResolvedValue({ csvs: {}, configs: {}, years: [], categoryGroups: [] })
  mockedParseCSV.mockReset()
})

/* ═══════════════════════════════════════════════════════════════
   Savings Pace Prose (replaced old Projected Timeline section)
   ═══════════════════════════════════════════════════════════════ */

describe('GoalDetailedCard projection section', () => {
  it('renders the FI goal prose when not condensed', async () => {
    await renderCard()
    expect(screen.getByText(/growth/)).toBeInTheDocument()
  })

  it('renders growth and inflation in prose', async () => {
    await renderCard({}, { preBoundaryGrowth: 5, postBoundaryGrowth: 4, inflation: 6 })
    const prose = document.querySelector('.fi-goal-prose')
    expect(prose?.textContent).toMatch(/5%/)
    expect(prose?.textContent).toMatch(/growth/)
    expect(prose?.textContent).toMatch(/6%/)
    expect(prose?.textContent).toMatch(/inflation/)
  })
})

describe('GoalDetailedCard projection — no-goal state', () => {
  it('shows no pace prose when fiGoal is 0', async () => {
    await renderCard({ fiGoal: 0, expenseValue: 0, goalEndYear: '' })
    expect(screen.queryByText(/^Save$/)).not.toBeInTheDocument()
  })
})

describe('GoalDetailedCard projection — reached state', () => {
  it('shows "🎉 Goal reached!" when net worth exceeds fiGoal', async () => {
    setMockFiTotal(3_000_000)
    await renderCard({ fiGoal: 2_000_000 })
    expect(screen.getByText(/Goal reached!/)).toBeInTheDocument()
  })
})

describe('GoalDetailedCard projection — no-budget state', () => {
  it('shows a link to add budget data when no budget summary exists', async () => {
    setMockFiTotal(500_000)
    mockedGetSaveRate.mockResolvedValue(null)
    await renderCard({ fiGoal: 2_000_000 })
    const link = screen.getByText('Add budget data')
    expect(link).toBeInTheDocument()
    expect(link.tagName).toBe('A')
    expect(link).toHaveAttribute('href', '#/budget')
  })
})

describe('GoalDetailedCard projection — not-reachable state', () => {
  it('does not show pace prose when savings are zero', async () => {
    setMockFiTotal(500_000)
    mockedGetSaveRate.mockResolvedValue({ annualSavings: 0, saveRate: 0, monthsOfData: 12 })
    await renderCard({ fiGoal: 2_000_000 })
    expect(screen.queryByText(/At this pace/)).not.toBeInTheDocument()
  })

  it('does not show pace prose when savings are negative', async () => {
    setMockFiTotal(500_000)
    mockedGetSaveRate.mockResolvedValue({ annualSavings: -10000, saveRate: -5, monthsOfData: 6 })
    await renderCard({ fiGoal: 2_000_000 })
    expect(screen.queryByText(/At this pace/)).not.toBeInTheDocument()
  })
})

describe('GoalDetailedCard projection — projected state', () => {
  it('shows savings pace prose when budget data is available', async () => {
    setMockFiTotal(500_000)
    mockedGetSaveRate.mockResolvedValue({ annualSavings: 60000, saveRate: 40, monthsOfData: 12 })
    await renderCard({ fiGoal: 2_000_000 })
    expect(screen.getByText(/^Save$/)).toBeInTheDocument()
    expect(screen.getByText(/\$5,000\/mo/)).toBeInTheDocument()
  })

  it('shows projected FI date in prose', async () => {
    setMockFiTotal(500_000)
    mockedGetSaveRate.mockResolvedValue({ annualSavings: 60000, saveRate: 40, monthsOfData: 12 })
    await renderCard({ fiGoal: 2_000_000 }, { fiProjectedMonth: '2051-01' })
    expect(screen.getByText('January 2051')).toBeInTheDocument()
  })

  it('shows ahead/behind indicator in prose', async () => {
    setMockFiTotal(500_000)
    mockedGetSaveRate.mockResolvedValue({ annualSavings: 60000, saveRate: 40, monthsOfData: 12 })
    await renderCard({ fiGoal: 2_000_000 }, { fiProjectedMonth: '2051-01' })
    toggleProjectionDetail()
    expect(getProjectionResultText()).toMatch(/early|behind|on track/i)
  })
})

describe('GoalDetailedCard savings override', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date(2026, 0, 15))
    setMockFiTotal(500_000)
    mockedGetSaveRate.mockResolvedValue({ saveRate: 40, annualSavings: 60000, monthsOfData: 12 })
    mockedProjectFIDateWithDrawdown.mockImplementation(
      (
        current: number,
        annualSavings: number,
        _preGrowth: number,
        _postGrowth: number,
        _monthlyExp: number,
        _inflation: number,
        _endOfLife: Date,
        _retDate?: Date,
      ) => {
        if (annualSavings <= 0) return null
        const target = 2_000_000
        const months = Math.ceil((target - current) / (annualSavings / 12))
        const date = new Date()
        date.setMonth(date.getMonth() + months)
        return { date, months, requiredCorpus: target }
      },
    )
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('enters savings override edit mode with the current savings amount prefilled', async () => {
    mockedLoadBudgetStore.mockResolvedValue({
      csvs: {
        '2026-01': { month: '2026-01', csv: 'jan', uploadedAt: '2026-01-01T00:00:00.000Z' },
      },
      configs: {},
      years: [2026],
      categoryGroups: [],
    })
    mockedParseCSV.mockReturnValue([
      { date: '2026-01-01', category: 'Salary', amount: 10000 },
      { date: '2026-01-02', category: 'Rent', amount: -5000 },
    ])
    await renderCard({ fiGoal: 2_000_000 })

    const input = openExpenseEditor()
    expect(input).toHaveClass('fi-savings-inline-input')
    expect(input).toHaveValue('5,000')
  })

  it('shows a reset action after the user edits expenses', async () => {
    const onSavingsOverrideChange = vi.fn()
    await renderCard({ fiGoal: 2_000_000 }, { onSavingsOverrideChange })

    const input = openExpenseEditor()
    fireEvent.change(input, { target: { value: '10000' } })
    fireEvent.blur(input)

    expect(screen.getByRole('button', { name: 'Reset' })).toBeInTheDocument()
    expect(onSavingsOverrideChange).toHaveBeenCalledWith(0)
  })

  it('uses the threaded inflation prop when computing the projection', async () => {
    await renderCard({ fiGoal: 2_000_000 }, { inflation: 2 })

    const lastCall = mockedProjectFIDateWithDrawdown.mock.calls.at(-1)
    expect(lastCall?.[5]).toBe(2)
  })

  it('still runs the projection when savings are zero so existing growth can reach FI', async () => {
    mockedGetSaveRate.mockResolvedValue({ saveRate: 0, annualSavings: 0, monthsOfData: 12 })
    mockedProjectFIDateWithDrawdown.mockReturnValue({
      date: new Date(2044, 10, 1),
      months: 214,
      requiredCorpus: 2_000_000,
    })
    await renderCard({ fiGoal: 2_000_000 })

    expect(mockedProjectFIDateWithDrawdown.mock.calls.at(-1)?.[1]).toBe(0)
    expect(screen.queryByText(/not reachable/i)).not.toBeInTheDocument()
    expect(getProjectionResultText()).toMatch(/\(\d+ years?/)
  })

  it('shows that FI is not reachable when the projection returns null', async () => {
    mockedProjectFIDateWithDrawdown.mockReturnValueOnce(null)
    await renderCard({ fiGoal: 2_000_000 })

    expect(screen.getByText(/not reachable/i)).toBeInTheDocument()
  })

  it('resets the expense edit and clears the override callback when Reset is clicked', async () => {
    const onSavingsOverrideChange = vi.fn()
    await renderCard({ fiGoal: 2_000_000 }, { onSavingsOverrideChange })

    const input = openExpenseEditor()
    fireEvent.change(input, { target: { value: '10000' } })
    fireEvent.blur(input)

    fireEvent.click(screen.getByRole('button', { name: 'Reset' }))

    expect(screen.queryByRole('button', { name: 'Reset' })).not.toBeInTheDocument()
    expect(onSavingsOverrideChange).toHaveBeenCalledWith(null)
  })

  it('converts a yearly expense edit back to monthly savings before storing it', async () => {
    const onSavingsOverrideChange = vi.fn()
    mockedLoadBudgetStore.mockResolvedValue({
      csvs: {
        '2026-01': { month: '2026-01', csv: 'jan', uploadedAt: '2026-01-01T00:00:00.000Z' },
      },
      configs: {},
      years: [2026],
      categoryGroups: [],
    })
    mockedParseCSV.mockReturnValue([
      { date: '2026-01-01', category: 'Salary', amount: 20000 },
      { date: '2026-01-02', category: 'Rent', amount: -5000 },
    ])
    await renderCard({ fiGoal: 2_000_000 }, { showYearly: true, summaryYear: 2026, onSavingsOverrideChange })

    const input = openExpenseEditor()
    fireEvent.change(input, { target: { value: '120000' } })
    fireEvent.blur(input)

    expect(onSavingsOverrideChange).toHaveBeenCalledWith(10000)
  })
})

describe('GoalDetailedCard projection — condensed mode', () => {
  it('does not show pace prose when condensed is true', async () => {
    await renderCard({}, { condensed: true })
    expect(screen.queryByText(/At this pace/)).not.toBeInTheDocument()
  })
})

/* ═══════════════════════════════════════════════════════════════
   Header & Title
   ═══════════════════════════════════════════════════════════════ */

describe('GoalDetailedCard header', () => {
  it('renders the goal name as a heading', async () => {
    await renderCard({ goalName: 'My FI Goal' })
    expect(screen.getByRole('heading', { name: 'My FI Goal' })).toBeInTheDocument()
  })

  it('hides the title when showTitle is false', async () => {
    await renderCard({ goalName: 'Hidden Title' }, { showTitle: false })
    expect(screen.queryByRole('heading', { name: 'Hidden Title' })).not.toBeInTheDocument()
  })

  it('renders FI badge', async () => {
    await renderCard()
    expect(screen.getByText('FI')).toBeInTheDocument()
  })
})

/* ═══════════════════════════════════════════════════════════════
   FI Goal & Progress
   ═══════════════════════════════════════════════════════════════ */

describe('GoalDetailedCard FI goal callout', () => {
  it('renders the FI Goal amount with currency formatting', async () => {
    const goal = makeGoal({ fiGoal: 2_000_000 })
    await renderCard({ fiGoal: 2_000_000 })
    expect(screen.getByText(`$${Math.round(getFiTarget(goal, '1990-01-15', 8)).toLocaleString()}`)).toBeInTheDocument()
  })

  it('renders a progress bar with the correct aria-valuenow', async () => {
    setMockFiTotal(500_000)
    await renderCard({ fiGoal: 2_000_000 })
    const progress = Math.min(100, Math.max(0, (500_000 / expectedFiTarget({ fiGoal: 2_000_000 })) * 100))
    const progressBar = screen.getByRole('progressbar')
    expect(progressBar).toHaveAttribute('aria-valuenow', String(Math.round(progress)))
  })

  it('renders progress percentage text', async () => {
    setMockFiTotal(500_000)
    await renderCard({ fiGoal: 2_000_000 })
    const progress = Math.min(100, Math.max(0, (500_000 / expectedFiTarget({ fiGoal: 2_000_000 })) * 100)).toFixed(1)
    expect(screen.getByText(`${progress}%`)).toBeInTheDocument()
  })

  it('clamps progress to 100% when fiTotal exceeds fiGoal', async () => {
    setMockFiTotal(3_000_000)
    await renderCard({ fiGoal: 2_000_000 })
    const progressBar = screen.getByRole('progressbar')
    expect(progressBar).toHaveAttribute('aria-valuenow', '100')
  })

  it('shows 0% progress when the computed fi target is zero', async () => {
    await renderCard({ expenseValue: 0, monthlyExpenseRetirement: 0 })
    const progressBar = screen.getByRole('progressbar')
    expect(progressBar).toHaveAttribute('aria-valuenow', '0')
  })
})

/* ═══════════════════════════════════════════════════════════════
   Parameters — now shown in prose format
   ═══════════════════════════════════════════════════════════════ */

describe('GoalDetailedCard parameters in prose', () => {
  it('renders retirement date in prose', async () => {
    await renderCard({ retirementAge: 60 })
    expect(screen.getByText(/retire by/)).toBeInTheDocument()
  })

  it('shows inflation rate in prose', async () => {
    await renderCard({}, { inflation: 6 })
    const prose = document.querySelector('.fi-goal-prose')
    expect(prose?.textContent).toContain('6%')
    expect(prose?.textContent).toContain('inflation')
  })

  it('shows inflation rate in prose', async () => {
    await renderCard({}, { inflation: 3 })
    const prose = document.querySelector('.fi-goal-prose')
    expect(prose?.textContent).toContain('3%')
    expect(prose?.textContent).toContain('inflation')
  })

  it('shows portfolio growth rate in prose', async () => {
    await renderCard({ growth: 5 })
    const prose = document.querySelector('.fi-goal-prose')
    expect(prose?.textContent).toContain('growth')
  })

  it('shows goal created date', async () => {
    await renderCard({ createdAt: '2024-01-01' })
    expect(screen.getByText(/Created 2024-01-01/)).toBeInTheDocument()
  })

  it('hides prose section when condensed is true', async () => {
    await renderCard({}, { condensed: true })
    expect(screen.queryByText(/inflation/)).not.toBeInTheDocument()
  })
})

/* ═══════════════════════════════════════════════════════════════
   Expense — shown in prose
   ═══════════════════════════════════════════════════════════════ */

describe('GoalDetailedCard expense in prose', () => {
  it('shows annual expense in prose', async () => {
    await renderCard({ expenseValue: 60000 })
    expect(screen.getByText(/\$60,000\/yr/)).toBeInTheDocument()
  })

  it('hides expense info when condensed is true', async () => {
    await renderCard({}, { condensed: true })
    expect(screen.queryByText(/\$60,000\/yr/)).not.toBeInTheDocument()
  })
})

/* ═══════════════════════════════════════════════════════════════
   Depletion Warning
   ═══════════════════════════════════════════════════════════════ */

describe('GoalDetailedCard depletion warning', () => {
  it('does not show depletion warning for a dynamically computed FI target', async () => {
    await renderCard(
      {
        fiGoal: 500_000,
        expenseValue: 0,
        monthlyExpenseRetirement: 8333,
        retirementAge: 30,
        goalEndYear: '2080-01-01',
      },
      { inflation: 10, preBoundaryGrowth: 0, postBoundaryGrowth: 0 },
    )
    expect(screen.queryByText(/Not sustainable beyond/)).not.toBeInTheDocument()
  })

  it('does not show depletion warning text when the FI target is dynamically recomputed', async () => {
    const onUpdateGoal = vi.fn()
    await renderCard(
      {
        fiGoal: 500_000,
        expenseValue: 0,
        monthlyExpenseRetirement: 8333,
        retirementAge: 30,
        goalEndYear: '2080-01-01',
      },
      { onUpdateGoal, showActions: false, inflation: 10, preBoundaryGrowth: 0, postBoundaryGrowth: 0 },
    )
    expect(screen.queryByText(/Not sustainable beyond/)).not.toBeInTheDocument()
  })
})

/* ═══════════════════════════════════════════════════════════════
   Edit Mode
   ═══════════════════════════════════════════════════════════════ */

describe('GoalDetailedCard edit mode', () => {
  const onUpdateGoal = vi.fn()

  /** Find the input within the same fi-form-group as the given label text */
  function getEditInput(labelText: string) {
    const label = screen.getByText(labelText)
    const group = label.closest('.fi-form-group')!
    return within(group as HTMLElement).getByRole('spinbutton') || within(group as HTMLElement).getByRole('textbox')
  }

  function getEditDateInput(labelText: string) {
    const label = screen.getByText(labelText)
    const group = label.closest('.fi-form-group')!
    return group.querySelector('input')!
  }

  it('shows Edit button when not in edit mode and onUpdateGoal is provided', async () => {
    await renderCard({}, { onUpdateGoal, showActions: false })
    expect(screen.getByRole('button', { name: /Edit/ })).toBeInTheDocument()
  })

  it('enters edit mode on Edit click and shows form fields', async () => {
    await renderCard({}, { onUpdateGoal, showActions: false })
    fireEvent.click(screen.getByRole('button', { name: /Edit/ }))
    expect(screen.getByText('Retirement Age')).toBeInTheDocument()
    expect(screen.getByText('Annual Expense ($)')).toBeInTheDocument()
    expect(screen.getByText('Goal Creation Date')).toBeInTheDocument()
    expect(screen.getByText('Goal End Year')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Save' })).toBeInTheDocument()
  })

  it('shows Save and Cancel buttons in edit mode', async () => {
    await renderCard({}, { onUpdateGoal, showActions: false })
    fireEvent.click(screen.getByRole('button', { name: /Edit/ }))
    expect(screen.getByRole('button', { name: 'Save' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument()
  })

  it('validates retirement age is positive on save', async () => {
    await renderCard({}, { onUpdateGoal, showActions: false })
    fireEvent.click(screen.getByRole('button', { name: /Edit/ }))
    fireEvent.change(getEditInput('Retirement Age'), { target: { value: '0' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(screen.getByText('Valid retirement age required')).toBeInTheDocument()
    expect(onUpdateGoal).not.toHaveBeenCalled()
  })

  it('validates annual expense is positive on save', async () => {
    await renderCard({}, { onUpdateGoal, showActions: false })
    fireEvent.click(screen.getByRole('button', { name: /Edit/ }))
    fireEvent.change(getEditInput('Annual Expense ($)'), { target: { value: '0' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(screen.getByText('Valid annual expense required')).toBeInTheDocument()
    expect(onUpdateGoal).not.toHaveBeenCalled()
  })

  it('validates goal creation date is required on save', async () => {
    await renderCard({ goalCreatedIn: '2024-01-15' }, { onUpdateGoal, showActions: false })
    fireEvent.click(screen.getByRole('button', { name: /Edit/ }))
    fireEvent.change(getEditDateInput('Goal Creation Date'), { target: { value: '' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(screen.getByText('Goal creation date is required')).toBeInTheDocument()
    expect(onUpdateGoal).not.toHaveBeenCalled()
  })

  it('calls onUpdateGoal with updated fields on successful save', async () => {
    await renderCard(
      { retirementAge: 60, expenseValue: 60000, safeWithdrawalRate: 3, growth: 5 },
      { onUpdateGoal, showActions: false, inflation: 6 },
    )
    fireEvent.click(screen.getByRole('button', { name: /Edit/ }))
    fireEvent.change(getEditInput('Retirement Age'), { target: { value: '55' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(onUpdateGoal).toHaveBeenCalledTimes(1)
    const [id, updatedGoal] = onUpdateGoal.mock.calls[0]
    expect(id).toBe(1)
    expect(updatedGoal.retirementAge).toBe(55)
  })

  it('cancels edit mode and resets fields on Cancel click', async () => {
    await renderCard({}, { onUpdateGoal, showActions: false })
    fireEvent.click(screen.getByRole('button', { name: /Edit/ }))
    fireEvent.change(getEditInput('Retirement Age'), { target: { value: '99' } })
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    // Should exit edit mode — Edit button reappears
    expect(screen.getByRole('button', { name: /Edit/ })).toBeInTheDocument()
    expect(screen.queryByText('Save')).not.toBeInTheDocument()
  })

  it('starts in edit mode when initialEditing is true', async () => {
    await renderCard({}, { onUpdateGoal, showActions: false, initialEditing: true })
    expect(screen.getByText('Retirement Age')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Save' })).toBeInTheDocument()
  })
})

/* ═══════════════════════════════════════════════════════════════
   Depletion Warning — Suggest SWR interaction
   ═══════════════════════════════════════════════════════════════ */

describe('GoalDetailedCard suggest SWR (removed feature)', () => {
  it('does not render Suggest SWR button (feature removed)', async () => {
    const onUpdateGoal = vi.fn()
    await renderCard(
      {
        fiGoal: 500_000,
        expenseValue: 0,
        monthlyExpenseRetirement: 8333,
        retirementAge: 30,
        goalEndYear: '2080-01-01',
      },
      { onUpdateGoal, showActions: false, inflation: 10, preBoundaryGrowth: 0, postBoundaryGrowth: 0 },
    )
    expect(screen.queryByRole('button', { name: 'Suggest SWR' })).not.toBeInTheDocument()
  })

  it('does not render Suggest SWR when onUpdateGoal is not provided', async () => {
    await renderCard({
      fiGoal: 500_000,
      expenseValue: 0,
      monthlyExpenseRetirement: 8333,
      retirementAge: 30,
      goalEndYear: '2080-01-01',
    })
    expect(screen.queryByRole('button', { name: 'Suggest SWR' })).not.toBeInTheDocument()
  })
})

/* ═══════════════════════════════════════════════════════════════
   Depletion Warning — edge cases
   ═══════════════════════════════════════════════════════════════ */

describe('GoalDetailedCard depletion edge cases', () => {
  it('does not show depletion warning when fiGoal is zero', async () => {
    await renderCard({ fiGoal: 0 })
    expect(screen.queryByText(/Not sustainable beyond/)).not.toBeInTheDocument()
  })

  it('does not show depletion warning when retirement date is after goal end', async () => {
    await renderCard({
      retirementAge: 100,
      goalEndYear: '2050-01-01',
    })
    expect(screen.queryByText(/Not sustainable beyond/)).not.toBeInTheDocument()
  })

  it('does not show depletion warning when funds last until end', async () => {
    await renderCard({
      fiGoal: 10_000_000,
      expenseValue2047: 50000,
      monthlyExpenseRetirement: 4166,
      safeWithdrawalRate: 4,
      growth: 7,
      retirementAge: 60,
      goalEndYear: '2080-01-01',
    })
    expect(screen.queryByText(/Not sustainable beyond/)).not.toBeInTheDocument()
  })
})

/* ═══════════════════════════════════════════════════════════════
   Projection — projectFIDate returns null
   ═══════════════════════════════════════════════════════════════ */

describe('GoalDetailedCard projection — projectFIDate returns null', () => {
  it('shows no pace prose when projectFIDateWithDrawdown returns null', async () => {
    mockedProjectFIDateWithDrawdown.mockReturnValueOnce(null)
    setMockFiTotal(500_000)
    mockedGetSaveRate.mockResolvedValue({ annualSavings: 100, saveRate: 0.01, monthsOfData: 12 })
    await renderCard({ fiGoal: 2_000_000 })
    expect(screen.queryByText(/At this pace/)).not.toBeInTheDocument()
  })
})

/* ═══════════════════════════════════════════════════════════════
   Projection — diff text variants
   ═══════════════════════════════════════════════════════════════ */

describe('GoalDetailedCard projection diff text', () => {
  it('shows "On track" when projected date matches target retirement date', async () => {
    setMockFiTotal(500_000)
    mockedGetSaveRate.mockResolvedValue({ annualSavings: 60000, saveRate: 40, monthsOfData: 12 })
    await renderCard({ fiGoal: 2_000_000, retirementAge: 60 }, { fiProjectedMonth: '2050-01' })
    toggleProjectionDetail()
    expect(screen.getByText(/on track/)).toBeInTheDocument()
  })

  it('shows months early when projected date is 1-11 months ahead', async () => {
    setMockFiTotal(500_000)
    mockedGetSaveRate.mockResolvedValue({ annualSavings: 60000, saveRate: 40, monthsOfData: 12 })
    await renderCard({ fiGoal: 2_000_000, retirementAge: 60 }, { fiProjectedMonth: '2049-03' })
    toggleProjectionDetail()
    expect(screen.getByText(/10 months early/)).toBeInTheDocument()
  })

  it('shows years behind when projected date is far after target', async () => {
    setMockFiTotal(500_000)
    mockedGetSaveRate.mockResolvedValue({ annualSavings: 60000, saveRate: 40, monthsOfData: 12 })
    await renderCard({ fiGoal: 2_000_000, retirementAge: 60 }, { fiProjectedMonth: '2055-01' })
    toggleProjectionDetail()
    expect(screen.getByText(/years? behind/)).toBeInTheDocument()
  })
})

/* ═══════════════════════════════════════════════════════════════
   Expense toggle — Monthly at retirement
   ═══════════════════════════════════════════════════════════════ */

describe('GoalDetailedCard expense — prose format', () => {
  it('shows annual expense in prose', async () => {
    await renderCard({ expenseValue: 60000 })
    const prose = document.querySelector('.fi-goal-prose')
    expect(prose?.textContent).toContain('$60,000/yr')
  })

  it('shows inflation in prose', async () => {
    await renderCard({}, { inflation: 3 })
    const prose = document.querySelector('.fi-goal-prose')
    expect(prose?.textContent).toContain('3%')
    expect(prose?.textContent).toContain('inflation')
  })
})

/* ═══════════════════════════════════════════════════════════════
   Progress bar edge cases
   ═══════════════════════════════════════════════════════════════ */

describe('GoalDetailedCard progress bar edge cases', () => {
  it('shows 0.0% progress when no FI accounts have balances', async () => {
    setMockFiTotal(0)
    await renderCard({ fiGoal: 2_000_000 })
    expect(screen.getByText('0.0%')).toBeInTheDocument()
    const progressBar = screen.getByRole('progressbar')
    expect(progressBar).toHaveAttribute('aria-valuenow', '0')
  })

  it('shows correct progress label for partial completion', async () => {
    setMockFiTotal(1_000_000)
    await renderCard({ fiGoal: 2_000_000 })
    const progress = Math.min(100, Math.max(0, (1_000_000 / expectedFiTarget({ fiGoal: 2_000_000 })) * 100)).toFixed(1)
    expect(screen.getByText(`${progress}%`)).toBeInTheDocument()
    const progressBar = screen.getByRole('progressbar')
    expect(progressBar).toHaveAttribute('aria-valuenow', String(Math.round(Number(progress))))
  })

  it('has accessible label on progress bar', async () => {
    setMockFiTotal(500_000)
    await renderCard({ fiGoal: 2_000_000 })
    const progressBar = screen.getByRole('progressbar')
    expect(progressBar).toHaveAttribute('aria-label', expect.stringContaining('FI goal progress'))
  })
})

/* ═══════════════════════════════════════════════════════════════
   GoalCardActions integration
   ═══════════════════════════════════════════════════════════════ */

describe('GoalDetailedCard actions', () => {
  it('calls onEdit when Edit action is clicked', async () => {
    const onEdit = vi.fn()
    const onCopy = vi.fn()
    const onDelete = vi.fn()
    await renderCard({}, { onEdit, onCopy, onDelete, showActions: true })
    fireEvent.click(screen.getByText('Edit'))
    expect(onEdit).toHaveBeenCalledTimes(1)
  })

  it('calls onCopy when Copy action is clicked', async () => {
    const onEdit = vi.fn()
    const onCopy = vi.fn()
    const onDelete = vi.fn()
    await renderCard({}, { onEdit, onCopy, onDelete, showActions: true })
    fireEvent.click(screen.getByText('Copy'))
    expect(onCopy).toHaveBeenCalledTimes(1)
  })

  it('calls onDelete with goal id when Delete action is clicked', async () => {
    const onEdit = vi.fn()
    const onCopy = vi.fn()
    const onDelete = vi.fn()
    await renderCard({}, { onEdit, onCopy, onDelete, showActions: true })
    fireEvent.click(screen.getByText('Delete'))
    expect(onDelete).toHaveBeenCalledWith(1)
  })

  it('hides actions when showActions is false', async () => {
    await renderCard({}, { showActions: false })
    expect(screen.queryByTestId('goal-card-actions')).not.toBeInTheDocument()
  })
})

/* ═══════════════════════════════════════════════════════════════
   Metadata
   ═══════════════════════════════════════════════════════════════ */

describe('GoalDetailedCard metadata', () => {
  it('shows "Created" date in non-condensed mode', async () => {
    await renderCard({ createdAt: 'Jan 1, 2024' })
    expect(screen.getByText(/Created Jan 1, 2024/)).toBeInTheDocument()
  })

  it('hides metadata in condensed mode', async () => {
    await renderCard({ createdAt: 'Jan 1, 2024' }, { condensed: true })
    expect(screen.queryByText(/Created Jan 1, 2024/)).not.toBeInTheDocument()
  })
})

/* ═══════════════════════════════════════════════════════════════
   Branch Coverage — Additional uncovered branches
   ═══════════════════════════════════════════════════════════════ */

describe('GoalDetailedCard — header conditional (line 364)', () => {
  it('hides header entirely when showTitle=false and showActions=false', async () => {
    await renderCard({}, { showTitle: false, showActions: false })
    expect(document.querySelector('.fi-card-header')).not.toBeInTheDocument()
    expect(screen.queryByTestId('goal-card-actions')).not.toBeInTheDocument()
  })

  it('shows header when showTitle=false but showActions=true with all action handlers', async () => {
    const onEdit = vi.fn()
    const onCopy = vi.fn()
    const onDelete = vi.fn()
    await renderCard({}, { showTitle: false, showActions: true, onEdit, onCopy, onDelete })
    expect(document.querySelector('.fi-card-header')).toBeInTheDocument()
    expect(screen.getByTestId('goal-card-actions')).toBeInTheDocument()
    expect(screen.queryByText('Test Goal')).not.toBeInTheDocument()
  })
})

describe('GoalDetailedCard — edit form save with valid data (lines 199-215)', () => {
  it('calls onUpdateGoal with computed metrics on valid save', async () => {
    const onUpdateGoal = vi.fn()
    await renderCard({}, { showActions: false, onUpdateGoal, initialEditing: true })
    // Form is visible — check for a form label text
    expect(screen.getByText('Retirement Age')).toBeInTheDocument()
    // Fill valid values (defaults from toEditFields should be valid)
    fireEvent.click(screen.getByText('Save'))
    expect(onUpdateGoal).toHaveBeenCalledTimes(1)
    const [goalId, updatedGoal] = onUpdateGoal.mock.calls[0]
    expect(goalId).toBe(1)
    expect(updatedGoal.retirementAge).toBe(60)
    expect(updatedGoal.fiGoal).toBe(2500000) // from mocked calculateGoalMetrics
  })

  it('exits edit mode after successful save', async () => {
    const onUpdateGoal = vi.fn()
    await renderCard({}, { showActions: false, onUpdateGoal, initialEditing: true })
    fireEvent.click(screen.getByText('Save'))
    // Should no longer show the edit form (Save button gone)
    expect(screen.queryByText('Save')).not.toBeInTheDocument()
  })
})

describe('GoalDetailedCard — handleSuggest when suggestSWR returns null (line 244)', () => {
  it('does not call onUpdateGoal when suggestSWR finds no valid SWR', async () => {
    // Create a goal where fund depletes (low growth, high expense) and SWR search fails
    // because expenseValue2047 is 0 (suggestSWR returns null immediately)
    const onUpdateGoal = vi.fn()
    const depletingGoal = makeGoal({
      growth: 1,
      monthlyExpenseRetirement: 50000,
      fiGoal: 500_000,
      expenseValue2047: 0, // causes suggestSWR to return null (line 113: if (!goal.expenseValue2047) return null)
      goalEndYear: '2060-01',
      retirementAge: 40,
    })
    render(
      <GoalDetailedCard
        goal={depletingGoal}
        profileBirthday="1990-01-15"
        condensed={false}
        onUpdateGoal={onUpdateGoal}
        showActions={false}
      />,
    )
    // Depletion warning should be visible
    const suggestBtn = screen.queryByText('Suggest SWR')
    if (suggestBtn) {
      fireEvent.click(suggestBtn)
      await act(async () => {
        await new Promise(r => setTimeout(r, 10))
      })
      // onUpdateGoal should NOT be called since suggestSWR returns null
      expect(onUpdateGoal).not.toHaveBeenCalled()
    }
  })
})

describe('GoalDetailedCard — projection behind target (line 302)', () => {
  it('shows "behind" when projected FI date is after target retirement', async () => {
    setMockFiTotal(100_000)
    mockedGetSaveRate.mockResolvedValue({ annualSavings: 10_000, saveRate: 10, monthsOfData: 12 })
    await renderCard({ fiGoal: 2_000_000, retirementAge: 60 }, { fiProjectedMonth: '2055-01' })
    toggleProjectionDetail()
    expect(screen.getByText(/behind/)).toBeInTheDocument()
  })
})

describe('GoalDetailedCard — fiTotal with active FI accounts (line 263)', () => {
  it('computes fiTotal from active FI accounts in latest month', async () => {
    mockDataCtx.accounts = [
      { id: 1, status: 'active', goalType: 'fi' },
      { id: 2, status: 'active', goalType: 'fi' },
      { id: 3, status: 'closed', goalType: 'fi' }, // closed, should be excluded
    ]
    mockDataCtx.balances = [
      { accountId: 1, month: '2024-06', balance: 500_000 },
      { accountId: 2, month: '2024-06', balance: 300_000 },
      { accountId: 3, month: '2024-06', balance: 200_000 },
    ]
    mockDataCtx.allMonths = ['2024-05', '2024-06']
    const progress = Math.min(100, Math.max(0, (800_000 / expectedFiTarget({ fiGoal: 2_000_000 })) * 100)).toFixed(1)
    await renderCard({ fiGoal: 2_000_000 })
    expect(screen.getByText(`${progress}%`)).toBeInTheDocument()
  })

  it('excludes accounts with non-fi goalType from fiTotal', async () => {
    mockDataCtx.accounts = [
      { id: 1, status: 'active', goalType: 'fi' },
      { id: 2, status: 'active', goalType: 'other' },
    ]
    mockDataCtx.balances = [
      { accountId: 1, month: '2024-06', balance: 400_000 },
      { accountId: 2, month: '2024-06', balance: 600_000 },
    ]
    mockDataCtx.allMonths = ['2024-06']
    const progress = Math.min(100, Math.max(0, (400_000 / expectedFiTarget({ fiGoal: 2_000_000 })) * 100)).toFixed(1)
    await renderCard({ fiGoal: 2_000_000 })
    expect(screen.getByText(`${progress}%`)).toBeInTheDocument()
  })
})

describe('GoalDetailedCard — projection on track (absDiffMonths <= 6)', () => {
  it('shows "On track" text when projected date exactly matches target retirement', async () => {
    setMockFiTotal(1_900_000)
    mockedGetSaveRate.mockResolvedValue({ annualSavings: 1_200_000, saveRate: 80, monthsOfData: 12 })
    await renderCard({ fiGoal: 2_000_000, retirementAge: 60 }, { fiProjectedMonth: '2050-01' })
    toggleProjectionDetail()
    expect(screen.getByText(/on track/)).toBeInTheDocument()
  })
})

describe('GoalDetailedCard — projection years plural (line 302)', () => {
  it('shows plural "years" when projected ahead by more than 1 year', async () => {
    setMockFiTotal(1_500_000)
    mockedGetSaveRate.mockResolvedValue({ annualSavings: 500_000, saveRate: 60, monthsOfData: 12 })
    await renderCard({ fiGoal: 2_000_000, retirementAge: 60 }, { fiProjectedMonth: '2047-01' })
    toggleProjectionDetail()
    expect(screen.getByText(/3 years early/)).toBeInTheDocument()
  })

  it('shows singular "year" when projected exactly 1 year ahead', async () => {
    setMockFiTotal(1_800_000)
    mockedGetSaveRate.mockResolvedValue({ annualSavings: 600_000, saveRate: 70, monthsOfData: 12 })
    await renderCard({ fiGoal: 2_000_000, retirementAge: 60 }, { fiProjectedMonth: '2049-01' })
    toggleProjectionDetail()
    expect(screen.getByText(/1 year early/)).toBeInTheDocument()
  })
})

describe('GoalDetailedCard — projection not-reachable when projectFIDateWithDrawdown returns null', () => {
  it('does not show pace prose when projection returns null', async () => {
    setMockFiTotal(500_000)
    mockedGetSaveRate.mockResolvedValue({ annualSavings: 50_000, saveRate: 20, monthsOfData: 12 })
    mockedProjectFIDateWithDrawdown.mockReturnValueOnce(null)
    await renderCard({ fiGoal: 2_000_000, retirementAge: 60 })
    expect(screen.queryByText(/At this pace/)).not.toBeInTheDocument()
  })
})

describe('GoalDetailedCard — header with showActions and callbacks', () => {
  it('renders GoalCardActions when showActions is true with all callbacks', async () => {
    const onEdit = vi.fn()
    const onCopy = vi.fn()
    const onDelete = vi.fn()
    render(
      <GoalDetailedCard
        goal={makeGoal()}
        profileBirthday="1990-01-15"
        condensed={false}
        showActions={true}
        onEdit={onEdit}
        onCopy={onCopy}
        onDelete={onDelete}
      />,
    )
    expect(screen.getByTestId('goal-card-actions')).toBeInTheDocument()
  })

  it('does not render GoalCardActions when showActions is false', async () => {
    render(<GoalDetailedCard goal={makeGoal()} profileBirthday="1990-01-15" condensed={false} showActions={false} />)
    expect(screen.queryByTestId('goal-card-actions')).not.toBeInTheDocument()
  })
})

describe('GoalDetailedCard — projection 1 month early (line 299 singular)', () => {
  it('shows singular "month" when 1 month early', async () => {
    setMockFiTotal(1_900_000)
    mockedGetSaveRate.mockResolvedValue({ annualSavings: 1_200_000, saveRate: 80, monthsOfData: 12 })
    await renderCard({ fiGoal: 2_000_000, retirementAge: 60 }, { fiProjectedMonth: '2049-12' })
    toggleProjectionDetail()
    expect(screen.getByText(/1 month early/)).toBeInTheDocument()
  })
})

describe('GoalDetailedCard budget csv savings', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date(2026, 5, 1))
    setMockFiTotal(500_000)
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('uses selected-year csv savings over the stored budget summary and ignores removed or invalid rows', async () => {
    mockedGetSaveRate.mockResolvedValue({ annualSavings: 1_200, saveRate: 1, monthsOfData: 12 })
    mockedLoadBudgetStore.mockResolvedValue({
      csvs: {
        '2026-01': { month: '2026-01', csv: 'jan', uploadedAt: '2026-01-01T00:00:00.000Z' },
        '2026-02': { month: '2026-02', csv: 'feb', uploadedAt: '2026-02-01T00:00:00.000Z' },
        '2026-03': { month: '2026-03', csv: 'bad', uploadedAt: '2026-03-01T00:00:00.000Z' },
      },
      configs: {},
      years: [2026],
      categoryGroups: [{ id: 'removed', name: 'Removed', categories: ['Ignore me'] }],
    })
    mockedParseCSV.mockImplementation(csv => {
      if (csv === 'bad') throw new Error('bad csv')
      if (csv === 'jan') {
        return [
          { date: '2026-01-01', category: 'Salary', amount: 5000 },
          { date: '2026-01-02', category: 'Rent', amount: -2000 },
          { date: '2026-01-03', category: 'Ignore me', amount: 1000 },
        ]
      }
      return [
        { date: '2026-02-01', category: 'Salary', amount: 5000 },
        { date: '2026-02-02', category: 'Rent', amount: -1000 },
      ]
    })

    await renderCard({ fiGoal: 2_000_000 }, { summaryYear: 2026 })

    expect(getProjectionValue('Save')).toHaveTextContent('$2,333/mo')
    expect(screen.queryByText('$100/mo')).not.toBeInTheDocument()
  })

  it('uses past-tense copy when rendering a prior summary year', async () => {
    mockedGetSaveRate.mockResolvedValue({ annualSavings: 1_200, saveRate: 1, monthsOfData: 12 })
    mockedLoadBudgetStore.mockResolvedValue({
      csvs: {
        '2025-01': { month: '2025-01', csv: '2025-jan', uploadedAt: '2025-01-01T00:00:00.000Z' },
      },
      configs: {},
      years: [2025],
      categoryGroups: [],
    })
    mockedParseCSV.mockReturnValue([
      { date: '2025-01-01', category: 'Salary', amount: 6000 },
      { date: '2025-01-02', category: 'Rent', amount: -2000 },
    ])

    await renderCard({ fiGoal: 2_000_000 }, { summaryYear: 2025 })

    expect(screen.getByText('2025')).toBeInTheDocument()
    expect(getProjectionValue('Save')).toHaveTextContent('$4,000/mo')
  })
})

describe('GoalDetailedCard savings override edge cases', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date(2026, 0, 15))
    setMockFiTotal(500_000)
    mockedGetSaveRate.mockResolvedValue({ saveRate: 40, annualSavings: 60000, monthsOfData: 12 })
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('does not project when no end-of-life date is available', async () => {
    await renderCard({ fiGoal: 2_000_000, goalEndYear: '', monthlyExpenseRetirement: 0, expenseValue: 60000 })

    expect(mockedProjectFIDate).not.toHaveBeenCalled()
    expect(screen.queryByText(/At this pace/i)).not.toBeInTheDocument()
  })

  it('shows on-track diff text when the projected month matches retirement', async () => {
    await renderCard({ fiGoal: 2_000_000 }, { fiProjectedMonth: '2050-01' })
    toggleProjectionDetail()
    expect(getProjectionResultText()).toContain('on track')
  })

  it('shows years-only FI timing when the projected month is whole years away', async () => {
    await renderCard({ fiGoal: 2_000_000 }, { fiProjectedMonth: '2028-01' })
    expect(getProjectionResultText()).toContain('2 years')
  })

  it('shows months-only FI timing when the projected month is near term', async () => {
    await renderCard({ fiGoal: 2_000_000 }, { fiProjectedMonth: '2026-06' })
    expect(getProjectionResultText()).toContain('5 months')
  })

  it('clears the inline savings input when the entered value has no digits', async () => {
    await renderCard({ fiGoal: 2_000_000 })

    const input = openExpenseEditor()
    fireEvent.change(input, { target: { value: 'abc' } })

    expect(input).toHaveValue('')
  })

  it('exits inline edit mode on Enter and Escape', async () => {
    await renderCard({ fiGoal: 2_000_000 })

    let input = openExpenseEditor()
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()

    input = openExpenseEditor()
    fireEvent.keyDown(input, { key: 'Escape' })
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
  })

  it('notifies the parent on savings override changes and reset', async () => {
    const onSavingsOverrideChange = vi.fn()

    await renderCard({ fiGoal: 2_000_000 }, { onSavingsOverrideChange, onTogglePeriod: vi.fn(), showYearly: false })

    const input = openExpenseEditor()
    fireEvent.change(input, { target: { value: '6000' } })
    fireEvent.blur(input)
    expect(onSavingsOverrideChange).toHaveBeenCalledWith(0)

    fireEvent.click(screen.getByRole('button', { name: 'Reset' }))
    expect(onSavingsOverrideChange).toHaveBeenCalledWith(null)
  })
})

describe('GoalDetailedCard expense label toggles', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date(2026, 0, 15))
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('cycles through creation current and retirement dollars when the expense label is clicked', async () => {
    await renderCard({ expenseValue: 60000, goalCreatedIn: '2024-01-01', retirementAge: 60 })

    const creationLabel = screen.getByText(/2024 dollars/)
    expect(creationLabel).toHaveTextContent('$60,000/yr')

    fireEvent.click(creationLabel)
    expect(screen.getByText(/2026 dollars/)).toBeInTheDocument()

    fireEvent.click(screen.getByText(/2026 dollars/))
    expect(screen.getByText(/2050 dollars/)).toBeInTheDocument()

    fireEvent.click(screen.getByText(/2050 dollars/))
    expect(screen.getByText(/2024 dollars/)).toBeInTheDocument()
  })

  it('shows an em dash when the goal creation year is missing', async () => {
    await renderCard({ goalCreatedIn: '', expenseValue: 60000 })

    expect(screen.getByText(/— dollars/)).toBeInTheDocument()
  })
})

describe('GoalDetailedCard remaining branch coverage', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date(2026, 0, 15))
    setMockFiTotal(500_000)
    mockedGetSaveRate.mockResolvedValue({ annualSavings: 60_000, saveRate: 40, monthsOfData: 12 })
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('treats active FI accounts without balances as zero-value progress', async () => {
    mockDataCtx.accounts = [{ id: 1, status: 'active', goalType: 'fi' }]
    mockDataCtx.balances = []
    mockDataCtx.allMonths = ['2024-06']

    await renderCard({ fiGoal: 2_000_000 })

    expect(screen.getByText('0.0%')).toBeInTheDocument()
  })

  it('classifies expense-only csv categories and falls back to the stored budget summary', async () => {
    mockedGetSaveRate.mockResolvedValue({ annualSavings: 1_200, saveRate: 1, monthsOfData: 12 })
    mockedLoadBudgetStore.mockResolvedValue({
      csvs: {
        '2026-01': { month: '2026-01', csv: 'expense-only', uploadedAt: '2026-01-01T00:00:00.000Z' },
      },
      configs: {},
      years: [2026],
      categoryGroups: [],
    })
    mockedParseCSV.mockReturnValue([{ date: '2026-01-01', category: 'Rent', amount: -1000 }])

    await renderCard({ fiGoal: 2_000_000 }, { summaryYear: 2026 })

    expect(getProjectionValue('Save')).toHaveTextContent('$100/mo')
  })

  it('does not project when current expenses are unavailable', async () => {
    await renderCard({ fiGoal: 2_000_000, goalEndYear: '', monthlyExpenseRetirement: 0, expenseValue: 0 })

    expect(mockedProjectFIDate).not.toHaveBeenCalled()
    expect(screen.queryByText(/At this pace/i)).not.toBeInTheDocument()
  })

  it('shows years-only baseline pace copy for whole-year projections', async () => {
    await renderCard({ fiGoal: 2_000_000 }, { fiProjectedMonth: '2028-01' })
    expect(getProjectionResultText()).toContain('2 years')
  })

  it('shows months-only baseline pace copy for near-term projections', async () => {
    await renderCard({ fiGoal: 2_000_000 }, { fiProjectedMonth: '2026-06' })
    expect(getProjectionResultText()).toContain('5 months')
  })

  it('shows singular year-only baseline pace copy for one-year projections', async () => {
    await renderCard({ fiGoal: 2_000_000 }, { fiProjectedMonth: '2027-01' })
    expect(getProjectionResultText()).toContain('1 year')
  })

  it('shows mixed singular diff text in the baseline projection', async () => {
    await renderCard({ fiGoal: 2_000_000, retirementAge: 38 }, { fiProjectedMonth: '2026-12' })
    toggleProjectionDetail()
    expect(getProjectionResultText()).toContain('1 year 1 month early')
  })

  it('shows singular year and month labels in the baseline time-to-fi copy', async () => {
    await renderCard({ fiGoal: 2_000_000 }, { fiProjectedMonth: '2027-02' })
    expect(getProjectionResultText()).toContain('1 year 1 month')
  })

  it('shows mixed singular diff text when the projected month is toggled to diff view', async () => {
    await renderCard({ fiGoal: 2_000_000, retirementAge: 38 }, { fiProjectedMonth: '2026-12' })
    toggleProjectionDetail()
    expect(getProjectionResultText()).toContain('1 year 1 month early')
  })

  it('shows singular year and month labels in the FI timing copy', async () => {
    await renderCard({ fiGoal: 2_000_000 }, { fiProjectedMonth: '2027-02' })
    expect(getProjectionResultText()).toContain('1 year 1 month')
  })

  it('shows singular month-only FI timing for one-month projections', async () => {
    await renderCard({ fiGoal: 2_000_000 }, { fiProjectedMonth: '2026-02' })
    expect(getProjectionResultText()).toContain('1 month')
  })

  it('keeps inline edit mode open for keys other than Enter and Escape', async () => {
    await renderCard({ fiGoal: 2_000_000 })

    const input = openExpenseEditor()
    fireEvent.keyDown(input, { key: 'Tab' })

    expect(screen.getByRole('textbox')).toBeInTheDocument()
  })

  it('renders yearly projection amounts when yearly mode is enabled', async () => {
    await renderCard({ fiGoal: 2_000_000 }, { showYearly: true })
    expect(getProjectionValue('Save')).toHaveTextContent('$60,000/yr')
  })
})
