import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { FC } from 'react'
import { screen, fireEvent, waitFor, act } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import Home from './Home'
import { budgetWrapper, render } from '../../test/apiTestUtils'
import { createFakeBudget } from '../../test/fakeBudget'
import type { BudgetStore } from '../../api/modules/budget'

/* ─── Mock dependencies ─── */

vi.mock('../../styles/Home.css', () => ({}))

const mockNavigate = vi.fn()
vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual('react-router-dom')
  return { ...actual, useNavigate: () => mockNavigate }
})

vi.mock('../../contexts/GoalsContext', () => ({
  useGoals: vi.fn(() => ({
    visibleGoals: [],
    gwGoals: [],
    profile: { name: '' },
  })),
}))

vi.mock('../../contexts/DataContext', () => ({
  useData: vi.fn(() => ({
    accounts: [
      {
        id: 1,
        name: 'Checking',
        type: 'liquid',
        owner: 'primary',
        status: 'active',
        goalType: 'gw',
        nature: 'asset',
        allocation: 'cash',
      },
    ],
    balances: [{ id: 1, accountId: 1, month: '2025-01', balance: 5000 }],
  })),
}))

vi.mock('../../hooks/useTouchDrag', () => ({
  useTouchDrag: vi.fn(() => ({
    getTouchHandlers: () => ({ onTouchStart: vi.fn(), onTouchMove: vi.fn(), onTouchEnd: vi.fn() }),
    isDragging: false,
    isLongPressing: false,
    dragIdx: null,
    touchMoved: false,
  })),
}))

vi.mock('./NetWorthSummary', () => ({
  default: ({ onNavigate }: { onNavigate: () => void }) => (
    <div data-testid="nw-card">
      Net Worth Card
      <button onClick={onNavigate}>Open net worth details</button>
    </div>
  ),
}))
vi.mock('./MiniCharts', () => ({
  default: ({ onNavigate }: { onNavigate: () => void }) => (
    <div data-testid="charts-card">
      Charts Card
      <button onClick={onNavigate}>Open net worth dashboard</button>
    </div>
  ),
}))
vi.mock('./GoalsPeek', () => ({
  default: ({ onNavigate }: { onNavigate: () => void }) => {
    if (goalsPeekShouldThrow) throw new Error('GoalsPeek boom')
    return (
      <div data-testid="goals-card">
        Goals Card
        <button onClick={onNavigate}>Open goals</button>
      </div>
    )
  },
}))
vi.mock('./AllocationBreakdown', () => ({
  default: ({ onNavigate }: { onNavigate: () => void }) => (
    <div data-testid="alloc-card">
      Allocation Card
      <button onClick={onNavigate}>Open allocation</button>
    </div>
  ),
}))
vi.mock('./SpendingPeek', () => ({
  default: ({ onNavigate, onOpenTargets }: { onNavigate: () => void; onOpenTargets?: () => void }) => (
    <div data-testid="spending-card">
      Spending Card
      <button onClick={onNavigate}>Open budget</button>
      <button onClick={onOpenTargets}>Open targets</button>
    </div>
  ),
}))

let goalsPeekShouldThrow = false
// Capture the SetupProgress mock so we can override it per-test
let setupProgressImpl: FC<{ onDismiss: () => void }>
vi.mock('./SetupProgress', () => ({
  default: (props: { onDismiss: () => void }) => {
    if (setupProgressImpl) return setupProgressImpl(props)
    return <div data-testid="setup-progress">Setup Progress</div>
  },
}))

import { useGoals } from '../../contexts/GoalsContext'
import { useTouchDrag } from '../../hooks/useTouchDrag'

const mockedUseGoals = vi.mocked(useGoals)
const mockedUseTouchDrag = vi.mocked(useTouchDrag)
// The budget now arrives through the Domain API; this stands in for the whole-store read Home makes.
const loadBudgetStore = vi.fn<() => Promise<BudgetStore>>()
const withBudget = { wrapper: budgetWrapper(createFakeBudget({ loadStore: () => loadBudgetStore() })) }

beforeEach(() => {
  vi.clearAllMocks()
  loadBudgetStore.mockResolvedValue({ csvs: {}, configs: {}, years: [], categoryGroups: [] })
  localStorage.clear()
})

afterEach(() => {
  vi.useRealTimers()
})

function renderHome() {
  return render(
    <MemoryRouter>
      <Home />
    </MemoryRouter>,
    withBudget,
  )
}

/* ═══════════════════════════════════════════════════════════════
   Greeting based on time of day
   ═══════════════════════════════════════════════════════════════ */

describe('Home greeting', () => {
  it('shows "Good morning" before noon', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date(2025, 0, 15, 9, 0, 0))
    renderHome()
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Good morning')
  })

  it('shows "Good afternoon" between noon and 5 PM', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date(2025, 0, 15, 14, 0, 0))
    renderHome()
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Good afternoon')
  })

  it('shows "Good evening" after 5 PM', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date(2025, 0, 15, 20, 0, 0))
    renderHome()
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Good evening')
  })

  it('includes the user name in the greeting when profile has a name', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date(2025, 0, 15, 9, 0, 0))
    mockedUseGoals.mockReturnValue({
      visibleGoals: [],
      gwGoals: [],
      profile: { name: 'Anindya' },
    } as unknown as ReturnType<typeof useGoals>)
    renderHome()
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Good morning, Anindya')
  })
})

/* ═══════════════════════════════════════════════════════════════
   Home cards rendering
   ═══════════════════════════════════════════════════════════════ */

describe('Home cards', () => {
  it('renders all five dashboard cards with content', () => {
    renderHome()
    expect(screen.getByTestId('nw-card')).toHaveTextContent('Net Worth Card')
    expect(screen.getByTestId('charts-card')).toHaveTextContent('Charts Card')
    expect(screen.getByTestId('goals-card')).toHaveTextContent('Goals Card')
    expect(screen.getByTestId('alloc-card')).toHaveTextContent('Allocation Card')
    expect(screen.getByTestId('spending-card')).toHaveTextContent('Spending Card')
  })

  it('renders five draggable card slots', () => {
    renderHome()
    const slots = screen.getAllByTestId(/^drag-slot-/)
    expect(slots).toHaveLength(5)
  })

  it('passes the expected navigation targets to each dashboard card', async () => {
    const user = userEvent.setup()
    renderHome()

    await user.click(screen.getByRole('button', { name: 'Open net worth details' }))
    await user.click(screen.getByRole('button', { name: 'Open net worth dashboard' }))
    await user.click(screen.getByRole('button', { name: 'Open goals' }))
    await user.click(screen.getByRole('button', { name: 'Open allocation' }))
    await user.click(screen.getByRole('button', { name: 'Open budget' }))

    expect(mockNavigate.mock.calls).toEqual([
      ['/net-worth/dashboard/details'],
      ['/net-worth/dashboard'],
      ['/goal'],
      ['/net-worth/allocation'],
      ['/budget'],
    ])
  })

  it('sends the spending card targets link to the Budget aggregated view', async () => {
    const user = userEvent.setup()
    renderHome()

    await user.click(screen.getByRole('button', { name: 'Open targets' }))

    expect(mockNavigate.mock.calls).toEqual([['/budget/spreadsheet']])
  })
})

/* ═══════════════════════════════════════════════════════════════
   Card reorder via drag
   ═══════════════════════════════════════════════════════════════ */

describe('Home card reorder via drag', () => {
  it('reorders cards on drag and drop', () => {
    renderHome()
    const slots = screen.getAllByTestId(/^drag-slot-/)

    fireEvent.dragStart(slots[0])
    fireEvent.dragOver(slots[2], { dataTransfer: { dropEffect: '' } })
    fireEvent.drop(slots[2])

    // Verify announcement
    expect(screen.getByText(/moved to position/)).toBeInTheDocument()

    // Verify actual card order: default [NW, Charts, Goals, Alloc] → [Charts, Goals, NW, Alloc]
    const cardOrder = screen.getAllByTestId(/-card$/).map(el => el.getAttribute('data-testid'))
    expect(cardOrder).toEqual(['charts-card', 'goals-card', 'nw-card', 'alloc-card', 'spending-card'])
  })

  it('persists reorder to localStorage', () => {
    renderHome()
    const slots = screen.getAllByTestId(/^drag-slot-/)

    fireEvent.dragStart(slots[0])
    fireEvent.dragOver(slots[1], { dataTransfer: { dropEffect: '' } })
    fireEvent.drop(slots[1])

    const stored = JSON.parse(localStorage.getItem('home-card-order') || '[]')
    expect(stored).toEqual([1, 0, 2, 3, 4])
  })
})

/* ═══════════════════════════════════════════════════════════════
   Mobile move buttons
   ═══════════════════════════════════════════════════════════════ */

describe('Home — SetupProgress conditional rendering', () => {
  it('shows SetupProgress when onboarding is not dismissed', async () => {
    renderHome()
    await waitFor(() => expect(screen.getByTestId('setup-progress')).toBeInTheDocument())
  })

  it('hides SetupProgress when onboarding has been dismissed', () => {
    localStorage.setItem('onboarding-dismissed', '1')
    renderHome()
    expect(screen.queryByTestId('setup-progress')).not.toBeInTheDocument()
  })
})

/* ═══════════════════════════════════════════════════════════════
   Mobile move buttons
   ═══════════════════════════════════════════════════════════════ */

describe('Home mobile move buttons', () => {
  it('renders move up/down buttons for each card', () => {
    renderHome()
    const upButtons = screen.getAllByRole('button', { name: /Move .+ up/i })
    const downButtons = screen.getAllByRole('button', { name: /Move .+ down/i })
    expect(upButtons).toHaveLength(5)
    expect(downButtons).toHaveLength(5)
  })

  it('disables the up button on the first card and down button on the last', () => {
    renderHome()
    const upButtons = screen.getAllByRole('button', { name: /Move .+ up/i })
    const downButtons = screen.getAllByRole('button', { name: /Move .+ down/i })
    expect(upButtons[0]).toBeDisabled()
    expect(downButtons[downButtons.length - 1]).toBeDisabled()
  })

  it('moves a card down when clicking the down button', () => {
    renderHome()
    const downButtons = screen.getAllByRole('button', { name: /Move .+ down/i })
    fireEvent.click(downButtons[0])
    expect(screen.getByText(/moved to position 2/)).toBeInTheDocument()
  })

  it('moves a card up when clicking the up button', () => {
    renderHome()
    // Move second card up
    const upButtons = screen.getAllByRole('button', { name: /Move .+ up/i })
    fireEvent.click(upButtons[1])
    expect(screen.getByText(/moved to position 1/)).toBeInTheDocument()
  })

  it('persists move to localStorage', () => {
    renderHome()
    const downButtons = screen.getAllByRole('button', { name: /Move .+ down/i })
    fireEvent.click(downButtons[0])

    const stored = JSON.parse(localStorage.getItem('home-card-order') || '[]')
    expect(stored).toEqual([1, 0, 2, 3, 4])
  })

  it('does not move card past top boundary', () => {
    renderHome()
    const upButtons = screen.getAllByRole('button', { name: /Move .+ up/i })
    // First button is disabled — clicking it should not produce an announcement
    expect(upButtons[0]).toBeDisabled()
  })

  it('does not move card past bottom boundary', () => {
    renderHome()
    const downButtons = screen.getAllByRole('button', { name: /Move .+ down/i })
    // Last button is disabled
    expect(downButtons[4]).toBeDisabled()
  })
})

/* ═══════════════════════════════════════════════════════════════
   Drag end resets state
   ═══════════════════════════════════════════════════════════════ */

describe('Home drag end', () => {
  it('resets drag state when drag ends without a drop', () => {
    renderHome()
    const slots = screen.getAllByTestId(/^drag-slot-/)

    fireEvent.dragStart(slots[0])
    fireEvent.dragOver(slots[1], { dataTransfer: { dropEffect: '' } })

    // Verify drag-over class is applied
    expect(slots[1]).toHaveClass('home-grid-slot--over')

    fireEvent.dragEnd(slots[0])

    // Drag-over class should be removed
    expect(slots[1]).not.toHaveClass('home-grid-slot--over')
  })
})

/* ═══════════════════════════════════════════════════════════════
   Drag leave clears highlight
   ═══════════════════════════════════════════════════════════════ */

describe('Home drag leave', () => {
  it('clears drag-over highlight on drag leave', () => {
    renderHome()
    const slots = screen.getAllByTestId(/^drag-slot-/)

    fireEvent.dragStart(slots[0])
    fireEvent.dragOver(slots[2], { dataTransfer: { dropEffect: '' } })
    expect(slots[2]).toHaveClass('home-grid-slot--over')

    fireEvent.dragLeave(slots[2])
    expect(slots[2]).not.toHaveClass('home-grid-slot--over')
  })
})

/* ═══════════════════════════════════════════════════════════════
   Card order persistence
   ═══════════════════════════════════════════════════════════════ */

describe('Home card order persistence', () => {
  it('loads card order from localStorage', () => {
    localStorage.setItem('home-card-order', JSON.stringify([3, 2, 1, 0, 4]))
    renderHome()

    const cardOrder = screen.getAllByTestId(/-card$/).map(el => el.getAttribute('data-testid'))
    expect(cardOrder).toEqual(['alloc-card', 'goals-card', 'charts-card', 'nw-card', 'spending-card'])
  })

  it('falls back to default order when localStorage has invalid data', () => {
    localStorage.setItem('home-card-order', JSON.stringify([1, 2]))
    renderHome()

    // Should use default order: NW, Charts, Goals, Alloc
    const cardOrder = screen.getAllByTestId(/-card$/).map(el => el.getAttribute('data-testid'))
    expect(cardOrder).toEqual(['nw-card', 'charts-card', 'goals-card', 'alloc-card', 'spending-card'])
  })
})

/* ═══════════════════════════════════════════════════════════════
   Setup guide link
   ═══════════════════════════════════════════════════════════════ */

describe('Home setup guide link', () => {
  it('shows setup guide link when dismissed but not all sections complete', async () => {
    localStorage.setItem('onboarding-dismissed', '1')
    // Default mock: accounts=[1], balances=[1], goals=[], hasBudgetData=false → not allComplete
    renderHome()

    await waitFor(() => expect(screen.getByText('Setup guide')).toBeInTheDocument())
  })

  it('does not show setup guide link when all sections are complete', async () => {
    localStorage.setItem('onboarding-dismissed', '1')
    mockedUseGoals.mockReturnValue({
      visibleGoals: [{ id: 1, goalName: 'FI' }],
      gwGoals: [],
      profile: { name: '' },
    } as unknown as ReturnType<typeof useGoals>)
    vi.mocked(loadBudgetStore).mockResolvedValue({
      csvs: { '2024': { csv: 'data', month: '2024', uploadedAt: '' } },
      configs: {},
      years: [],
      categoryGroups: [],
    })

    renderHome()

    await waitFor(() => expect(screen.queryByText('Setup guide')).not.toBeInTheDocument())
  })

  it('restores setup progress when setup guide link is clicked', async () => {
    const user = userEvent.setup()
    localStorage.setItem('onboarding-dismissed', '1')
    // Ensure defaults: no goals, no budget → allComplete = false
    mockedUseGoals.mockReturnValue({
      visibleGoals: [],
      gwGoals: [],
      profile: { name: '' },
    } as unknown as ReturnType<typeof useGoals>)
    vi.mocked(loadBudgetStore).mockResolvedValue({ csvs: {}, configs: {}, years: [], categoryGroups: [] })

    renderHome()

    await waitFor(() => expect(screen.getByText('Setup guide')).toBeInTheDocument())
    await user.click(screen.getByText('Setup guide'))

    // SetupProgress should now be visible
    expect(screen.getByTestId('setup-progress')).toBeInTheDocument()
    // onboarding-dismissed should be removed from localStorage
    expect(localStorage.getItem('onboarding-dismissed')).toBeNull()
  })
})

/* ═══════════════════════════════════════════════════════════════
   SetupProgress dismiss
   ═══════════════════════════════════════════════════════════════ */

describe('Home SetupProgress dismiss', () => {
  it('hides SetupProgress and persists to localStorage when onDismiss is called', async () => {
    setupProgressImpl = ({ onDismiss }) => (
      <div data-testid="setup-progress">
        <button onClick={onDismiss}>Dismiss</button>
      </div>
    )

    renderHome()
    await waitFor(() => expect(screen.getByTestId('setup-progress')).toBeInTheDocument())

    fireEvent.click(screen.getByText('Dismiss'))

    expect(screen.queryByTestId('setup-progress')).not.toBeInTheDocument()
    expect(localStorage.getItem('onboarding-dismissed')).toBe('1')

    // Clean up the override
    setupProgressImpl = undefined!
  })
})

/* ═══════════════════════════════════════════════════════════════
   Drop on same position is a no-op
   ═══════════════════════════════════════════════════════════════ */

describe('Home drop on same position', () => {
  it('does not reorder when dropping on the same slot', () => {
    renderHome()
    const slots = screen.getAllByTestId(/^drag-slot-/)

    fireEvent.dragStart(slots[0])
    fireEvent.drop(slots[0])

    // No announcement should appear
    expect(screen.queryByText(/moved to position/)).not.toBeInTheDocument()
    // Order unchanged
    const cardOrder = screen.getAllByTestId(/-card$/).map(el => el.getAttribute('data-testid'))
    expect(cardOrder).toEqual(['nw-card', 'charts-card', 'goals-card', 'alloc-card', 'spending-card'])
  })
})

/* ═══════════════════════════════════════════════════════════════
   loadOrder fallback for non-array storage
   ═══════════════════════════════════════════════════════════════ */

describe('Home card order — invalid storage values', () => {
  it('falls back to default order when localStorage is a string', () => {
    localStorage.setItem('home-card-order', '"not-an-array"')
    renderHome()
    const cardOrder = screen.getAllByTestId(/-card$/).map(el => el.getAttribute('data-testid'))
    expect(cardOrder).toEqual(['nw-card', 'charts-card', 'goals-card', 'alloc-card', 'spending-card'])
  })

  it('falls back to default order when localStorage is null', () => {
    localStorage.setItem('home-card-order', 'null')
    renderHome()
    const cardOrder = screen.getAllByTestId(/-card$/).map(el => el.getAttribute('data-testid'))
    expect(cardOrder).toEqual(['nw-card', 'charts-card', 'goals-card', 'alloc-card', 'spending-card'])
  })
})

/* ═══════════════════════════════════════════════════════════════
   Drag-over class applied during drag
   ═══════════════════════════════════════════════════════════════ */

describe('Home drag-over visual state', () => {
  it('applies drag-over class to the target slot during drag', () => {
    renderHome()
    const slots = screen.getAllByTestId(/^drag-slot-/)

    fireEvent.dragStart(slots[0])
    fireEvent.dragOver(slots[3], { dataTransfer: { dropEffect: '' } })

    expect(slots[3]).toHaveClass('home-grid-slot--over')
  })
})

/* ═══════════════════════════════════════════════════════════════
   Multiple reorders persist correctly
   ═══════════════════════════════════════════════════════════════ */

describe('Home multiple reorders', () => {
  it('persists correct order after two sequential move-down operations', () => {
    renderHome()
    const downButtons = screen.getAllByRole('button', { name: /Move .+ down/i })
    fireEvent.click(downButtons[0]) // NW moves to pos 1
    // Re-query since DOM changed
    const updatedDown = screen.getAllByRole('button', { name: /Move .+ down/i })
    fireEvent.click(updatedDown[0]) // Charts (now pos 0) moves to pos 1

    const stored = JSON.parse(localStorage.getItem('home-card-order') || '[]')
    expect(stored).toHaveLength(5)
  })
})

/* ═══════════════════════════════════════════════════════════════
   Accessibility — live region announces card moves
   ═══════════════════════════════════════════════════════════════ */

describe('Home accessibility — live region', () => {
  it('announces card name and position in the live region', () => {
    renderHome()
    const downButtons = screen.getAllByRole('button', { name: /Move .+ down/i })
    fireEvent.click(downButtons[0])

    const liveRegion = screen.getByText(/moved to position/)
    expect(liveRegion.closest('[aria-live]')).toHaveAttribute('aria-live', 'polite')
  })
})

/* ═══════════════════════════════════════════════════════════════
   Budget data presence flag
   ═══════════════════════════════════════════════════════════════ */

describe('Home hasBudgetData flag', () => {
  it('shows setup guide when no budget data and dismissed', async () => {
    localStorage.setItem('onboarding-dismissed', '1')
    vi.mocked(loadBudgetStore).mockResolvedValue({ csvs: {}, configs: {}, years: [], categoryGroups: [] })
    mockedUseGoals.mockReturnValue({
      visibleGoals: [],
      gwGoals: [],
      profile: { name: '' },
    } as unknown as ReturnType<typeof useGoals>)
    renderHome()
    await waitFor(() => expect(screen.getByText('Setup guide')).toBeInTheDocument())
  })
})

/* ═══════════════════════════════════════════════════════════════
   Per-card ErrorBoundary isolation (#161)
   ═══════════════════════════════════════════════════════════════ */

describe('Home per-card error isolation', () => {
  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })
  afterEach(() => {
    goalsPeekShouldThrow = false
    vi.restoreAllMocks()
  })

  it('renders an inline error alert when one card throws but sibling cards still render', () => {
    goalsPeekShouldThrow = true
    renderHome()

    expect(screen.getByRole('alert')).toBeInTheDocument()
    expect(screen.getByText("This card couldn't load.")).toBeInTheDocument()
    expect(screen.queryByTestId('goals-card')).not.toBeInTheDocument()

    expect(screen.getByTestId('nw-card')).toBeInTheDocument()
    expect(screen.getByTestId('charts-card')).toBeInTheDocument()
    expect(screen.getByTestId('alloc-card')).toBeInTheDocument()
  })
})

/* ═══════════════════════════════════════════════════════════════
   moveCard does nothing when target index is out of bounds
   ═══════════════════════════════════════════════════════════════ */

describe('Home moveCard out-of-bounds', () => {
  it('moveCard does nothing when target index is out of bounds (pos=4, direction=1)', () => {
    renderHome()
    const downButtons = screen.getAllByRole('button', { name: /Move .+ down/i })
    // Last card's down button is disabled, but let's verify the order remains unchanged
    expect(downButtons[4]).toBeDisabled()
    // Force-click it anyway (aria-disabled prevents default, but let's verify no change)
    fireEvent.click(downButtons[4])

    // No announcement should appear
    expect(screen.queryByText(/moved to position/)).not.toBeInTheDocument()
    // Order unchanged
    const cardOrder = screen.getAllByTestId(/-card$/).map(el => el.getAttribute('data-testid'))
    expect(cardOrder).toEqual(['nw-card', 'charts-card', 'goals-card', 'alloc-card', 'spending-card'])
  })

  it('moveCard does nothing when target index is negative (pos=0, direction=-1)', () => {
    renderHome()
    const upButtons = screen.getAllByRole('button', { name: /Move .+ up/i })
    expect(upButtons[0]).toBeDisabled()
    fireEvent.click(upButtons[0])

    expect(screen.queryByText(/moved to position/)).not.toBeInTheDocument()
    const cardOrder = screen.getAllByTestId(/-card$/).map(el => el.getAttribute('data-testid'))
    expect(cardOrder).toEqual(['nw-card', 'charts-card', 'goals-card', 'alloc-card', 'spending-card'])
  })
})

/* ═══════════════════════════════════════════════════════════════
   Reordering cards does not change when dropping on same position
   ═══════════════════════════════════════════════════════════════ */

describe('Home drag-drop same position no-op', () => {
  it('reordering cards does not change when dropping on same position — no aria announcement', () => {
    renderHome()
    const slots = screen.getAllByTestId(/^drag-slot-/)

    fireEvent.dragStart(slots[2])
    fireEvent.drop(slots[2])

    // Verify order unchanged
    const cardOrder = screen.getAllByTestId(/-card$/).map(el => el.getAttribute('data-testid'))
    expect(cardOrder).toEqual(['nw-card', 'charts-card', 'goals-card', 'alloc-card', 'spending-card'])
    // No aria announcement
    expect(screen.queryByText(/moved to position/)).not.toBeInTheDocument()
  })
})

/* ═══════════════════════════════════════════════════════════════
   Branch coverage: loadOrder with non-4-length array
   ═══════════════════════════════════════════════════════════════ */

describe('Home loadOrder branch — non-array parsed value', () => {
  it('falls back to default when stored value is an object (not an array)', () => {
    localStorage.setItem('home-card-order', JSON.stringify({ a: 1 }))
    renderHome()
    const cardOrder = screen.getAllByTestId(/-card$/).map(el => el.getAttribute('data-testid'))
    expect(cardOrder).toEqual(['nw-card', 'charts-card', 'goals-card', 'alloc-card', 'spending-card'])
  })

  it('falls back to default when stored value is a 5-element array', () => {
    localStorage.setItem('home-card-order', JSON.stringify([0, 1, 2, 3, 4]))
    renderHome()
    const cardOrder = screen.getAllByTestId(/-card$/).map(el => el.getAttribute('data-testid'))
    expect(cardOrder).toEqual(['nw-card', 'charts-card', 'goals-card', 'alloc-card', 'spending-card'])
  })

  it('falls back to default when stored value is a number', () => {
    localStorage.setItem('home-card-order', '42')
    renderHome()
    const cardOrder = screen.getAllByTestId(/-card$/).map(el => el.getAttribute('data-testid'))
    expect(cardOrder).toEqual(['nw-card', 'charts-card', 'goals-card', 'alloc-card', 'spending-card'])
  })
})

/* ═══════════════════════════════════════════════════════════════
   Branch coverage: touchDrag isDragging and isLongPressing classes
   ═══════════════════════════════════════════════════════════════ */

describe('Home touch drag CSS classes', () => {
  it('applies touch-dragging class when useTouchDrag reports isDragging', () => {
    mockedUseTouchDrag.mockReturnValue({
      getTouchHandlers: () => ({ onTouchStart: vi.fn(), onTouchMove: vi.fn(), onTouchEnd: vi.fn() }),
      isDragging: true,
      isLongPressing: false,
      dragIdx: 1,
      touchMoved: false,
    })

    renderHome()
    const slots = screen.getAllByTestId(/^drag-slot-/)
    expect(slots[1]).toHaveClass('home-grid-slot--touch-dragging')
    expect(slots[0]).not.toHaveClass('home-grid-slot--touch-dragging')
  })

  it('applies long-press class when useTouchDrag reports isLongPressing', () => {
    mockedUseTouchDrag.mockReturnValue({
      getTouchHandlers: () => ({ onTouchStart: vi.fn(), onTouchMove: vi.fn(), onTouchEnd: vi.fn() }),
      isDragging: false,
      isLongPressing: true,
      dragIdx: 2,
      touchMoved: false,
    })

    renderHome()
    const slots = screen.getAllByTestId(/^drag-slot-/)
    expect(slots[2]).toHaveClass('home-grid-slot--long-press')
    expect(slots[0]).not.toHaveClass('home-grid-slot--long-press')
  })
})

/* ═══════════════════════════════════════════════════════════════
   Branch coverage: touch drag onDragEnd reorders when from !== dragOver
   ═══════════════════════════════════════════════════════════════ */

describe('Home touch drag onDragEnd reorder', () => {
  it('reorders cards when touch drag ends with from !== dragOver', async () => {
    let capturedOnDragEnd: (() => void) | undefined
    let capturedOnDragStart: ((idx: number) => void) | undefined
    let capturedGetSlotFromPoint: ((x: number, y: number) => number | null) | undefined

    mockedUseTouchDrag.mockImplementation(opts => {
      capturedOnDragEnd = opts.onDragEnd
      capturedOnDragStart = opts.onDragStart
      capturedGetSlotFromPoint = opts.getSlotFromPoint
      return {
        getTouchHandlers: () => ({ onTouchStart: vi.fn(), onTouchMove: vi.fn(), onTouchEnd: vi.fn() }),
        isDragging: false,
        isLongPressing: false,
        dragIdx: null,
        touchMoved: false,
      }
    })

    const { rerender } = renderHome()

    const slots = screen.getAllByTestId(/^drag-slot-/)
    const origEFP = document.elementFromPoint
    document.elementFromPoint = vi.fn().mockReturnValue(slots[2])

    act(() => {
      capturedOnDragStart!(0)
      expect(capturedGetSlotFromPoint!(100, 100)).toBe(2)
    })

    rerender(
      <MemoryRouter>
        <Home />
      </MemoryRouter>,
    )

    act(() => {
      capturedOnDragEnd!()
    })

    await waitFor(() => {
      expect(localStorage.getItem('home-card-order')).toBe(JSON.stringify([1, 2, 0, 3, 4]))
    })
    expect(screen.getByText('Net Worth moved to position 3')).toBeInTheDocument()

    document.elementFromPoint = origEFP
  })
})

/* ═══════════════════════════════════════════════════════════════
   Branch coverage: getSlotFromPoint returns null when el is null
   ═══════════════════════════════════════════════════════════════ */

describe('Home getSlotFromPoint null branches', () => {
  it('getSlotFromPoint returns null when elementFromPoint returns null', () => {
    let capturedGetSlotFromPoint: ((x: number, y: number) => number | null) | undefined

    mockedUseTouchDrag.mockImplementation(opts => {
      capturedGetSlotFromPoint = opts.getSlotFromPoint
      return {
        getTouchHandlers: () => ({ onTouchStart: vi.fn(), onTouchMove: vi.fn(), onTouchEnd: vi.fn() }),
        isDragging: false,
        isLongPressing: false,
        dragIdx: null,
        touchMoved: false,
      }
    })

    renderHome()

    const origEFP = document.elementFromPoint
    document.elementFromPoint = vi.fn().mockReturnValue(null)
    const result = capturedGetSlotFromPoint!(100, 100)
    expect(result).toBeNull()
    document.elementFromPoint = origEFP
  })

  it('getSlotFromPoint returns null when closest finds no .home-grid-slot', () => {
    let capturedGetSlotFromPoint: ((x: number, y: number) => number | null) | undefined

    mockedUseTouchDrag.mockImplementation(opts => {
      capturedGetSlotFromPoint = opts.getSlotFromPoint
      return {
        getTouchHandlers: () => ({ onTouchStart: vi.fn(), onTouchMove: vi.fn(), onTouchEnd: vi.fn() }),
        isDragging: false,
        isLongPressing: false,
        dragIdx: null,
        touchMoved: false,
      }
    })

    renderHome()

    // Return a random element that doesn't have .home-grid-slot parent
    const el = document.createElement('div')
    const origEFP = document.elementFromPoint
    document.elementFromPoint = vi.fn().mockReturnValue(el)
    const result = capturedGetSlotFromPoint!(100, 100)
    expect(result).toBeNull()
    document.elementFromPoint = origEFP
  })
})
