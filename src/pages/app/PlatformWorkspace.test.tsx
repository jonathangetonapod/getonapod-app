import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useAuth } from '@/contexts/AuthContext'
import { getBillingPortfolio, getWorkspaceBillingOverview, listWorkspaceStaff } from '@/services/workspaceStaff'
import { listWorkspaceDomains } from '@/services/workspaceDomains'
import { listWorkspaceUsers } from '@/services/workspaceUsers'
import PlatformWorkspace from '@/pages/app/PlatformWorkspace'

vi.mock('@/components/workspace/LegacyCreditReview', () => ({ LegacyCreditReview: () => null }))
vi.mock('@/components/workspace/SetupChecklist', () => ({ SetupChecklist: () => <div>Setup checklist</div> }))
vi.mock('@/contexts/AuthContext', () => ({ useAuth: vi.fn() }))
vi.mock('@/components/workspace/WorkspaceLayout', () => ({ WorkspaceLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }))
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))
vi.mock('@/services/workspaceUsers', () => ({ listWorkspaceUsers: vi.fn() }))
vi.mock('@/services/workspaceDomains', () => ({ listWorkspaceDomains: vi.fn() }))
vi.mock('@/services/workspaceStaff', () => ({
  listWorkspaceStaff: vi.fn(),
  getBillingPortfolio: vi.fn(),
  getWorkspaceBillingOverview: vi.fn(),
  listBillingPlans: vi.fn(async () => []),
  runSubscriptionAction: vi.fn(),
  getWorkspaceCreditLedger: vi.fn(async () => ({ entries: [], total: 0, page: 0, pageSize: 25 })),
}))

const samId = '33333333-3333-4333-8333-333333333333'
const ownId = '11111111-1111-4111-8111-111111111111'
const DAY = 86_400_000

const Location = () => {
  const location = useLocation()
  return <div data-testid="location">{location.pathname}{location.search}</div>
}

function renderPage({ search = '', state }: { search?: string; state?: unknown } = {}) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter
        initialEntries={[{ pathname: `/app/platform/workspaces/${samId}`, search, state }]}
        future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
      >
        <Routes>
          <Route path="/app/platform/workspaces/:workspaceId" element={<><PlatformWorkspace /><Location /></>} />
          <Route path="/app/clients" element={<Location />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

describe('PlatformWorkspace', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(useAuth).mockReturnValue({
      isPlatformAdmin: true,
      user: { id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' },
      workspace: { id: ownId },
    } as never)
    vi.mocked(listWorkspaceStaff).mockResolvedValue({
      workspace: { id: samId, name: 'Sam Bylett' },
      members: [
        { id: 'm1', role: 'owner', status: 'active', full_name: 'Sam Bylett', email: 'sam@quantisedmedia.com', invited_at: '2026-10-01T00:00:00Z', accepted_at: '2026-10-02T00:00:00Z' },
        { id: 'm2', role: 'member', status: 'active', full_name: 'Ava Lee', email: 'ava@quantisedmedia.com', invited_at: '2026-10-05T00:00:00Z', accepted_at: '2026-10-06T00:00:00Z' },
        { id: 'm3', role: 'admin', status: 'invited', full_name: null, email: 'new@quantisedmedia.com', invited_at: '2026-11-01T00:00:00Z', accepted_at: null },
        { id: 'm4', role: 'member', status: 'revoked', full_name: 'Gone', email: 'gone@quantisedmedia.com', invited_at: '2026-10-01T00:00:00Z', accepted_at: null },
      ],
    } as never)
    vi.mocked(listWorkspaceUsers).mockResolvedValue([
      { id: 'm1', workspace_id: samId, email: 'sam@quantisedmedia.com', full_name: 'Sam Bylett', role: 'owner', status: 'active', invited_at: '2026-10-01T00:00:00Z', password_change_required: false },
    ] as never)
    vi.mocked(listWorkspaceDomains).mockResolvedValue([
      { id: 'd1', workspace_id: samId, hostname: 'pods.quantisedmedia.com', status: 'active', is_primary: true },
      { id: 'd2', workspace_id: 'someone-else', hostname: 'other.example.com', status: 'active', is_primary: true },
    ] as never)
    vi.mocked(getBillingPortfolio).mockResolvedValue({
      workspaces: [{
        workspace_id: samId,
        name: 'Sam Bylett',
        billing_status: 'past_due',
        plan_key: 'standard',
        plan_name: 'Standard',
        subscription_price_cents: 9900,
        has_subscription: true,
        has_saved_card: true,
        cancel_at_period_end: false,
        current_period_end: null,
        trial_ends_at: null,
        last_active_at: new Date(Date.now() - 3 * DAY).toISOString(),
        monthly_credit_allowance: 0,
        balance: 0,
        credits_spent_this_month: 0,
      }],
    } as never)
    vi.mocked(getWorkspaceBillingOverview).mockResolvedValue({ plan_key: 'standard', billing_status: 'past_due', has_subscription: true } as never)
  })

  it('heads the page with the workspace and its owner, and links into the workspace', async () => {
    renderPage()

    const header = (await screen.findByRole('heading', { level: 1, name: 'Sam Bylett' })).closest('header') as HTMLElement
    expect(within(header).getByText(/sam@quantisedmedia\.com/)).toBeInTheDocument()
    expect(within(header).getByRole('link', { name: /Open workspace/ })).toHaveAttribute('href', `/app/workspaces/${samId}/clients`)
    expect(within(header).getByRole('link', { name: /Settings/ })).toHaveAttribute('href', `/app/workspaces/${samId}/settings`)
    expect(listWorkspaceStaff).toHaveBeenCalledWith(samId)
    expect(getBillingPortfolio).toHaveBeenCalledWith(ownId)
  })

  // The facts that used to live in two different tables.
  it('puts access, billing, activity, team and domain on one overview', async () => {
    renderPage()

    expect(await screen.findByText('Standard')).toBeInTheDocument()
    expect(screen.getByText('$99 a month')).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('Needs attention: Payment failed.')
    expect(screen.getByText('3 days ago')).toBeInTheDocument()
    expect(screen.getByText('Yes')).toBeInTheDocument()
    expect(screen.getByText('pods.quantisedmedia.com')).toBeInTheDocument()
    expect(screen.queryByText('other.example.com')).not.toBeInTheDocument()
    expect(screen.getByText(/2 active members/)).toHaveTextContent('1 invited')
    expect(screen.getByText('Setup checklist')).toBeInTheDocument()
  })

  it('lists every current member on the team tab, owner first, without removed ones', async () => {
    renderPage({ search: '?tab=team' })

    const rows = (await screen.findAllByRole('row')).slice(1)
    expect(rows.map((row) => within(row).getAllByRole('cell')[0].textContent)).toEqual([
      'Sam Bylettsam@quantisedmedia.com',
      'new@quantisedmedia.com',
      'Ava Leeava@quantisedmedia.com',
    ])
    expect(screen.queryByText('gone@quantisedmedia.com')).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Manage team/ })).toHaveAttribute('href', `/app/workspaces/${samId}/settings`)
  })

  it('keeps the tab in the address', async () => {
    renderPage()

    fireEvent.mouseDown(await screen.findByRole('tab', { name: 'Billing' }))
    fireEvent.click(screen.getByRole('tab', { name: 'Billing' }))
    expect(screen.getByTestId('location')).toHaveTextContent(`/app/platform/workspaces/${samId}?tab=billing`)
    expect(await screen.findByText(/ledger below is historical/)).toBeInTheDocument()
  })

  it('goes back to the billing list with the search it was opened from', async () => {
    renderPage({ search: '?tab=billing', state: { from: 'billing', listSearch: '?filter=attention&q=sam' } })

    expect(await screen.findByRole('link', { name: /All workspaces/ }))
      .toHaveAttribute('href', '/app/platform/billing?filter=attention&q=sam')
  })

  it('goes back to the People tab when opened from it', async () => {
    renderPage({ state: { from: 'people' } })

    expect(await screen.findByRole('link', { name: /All workspaces/ })).toHaveAttribute('href', '/app/manage-workspaces?tab=people')
  })

  it('goes back to the Agencies list otherwise', async () => {
    renderPage()

    expect(await screen.findByRole('link', { name: /All workspaces/ })).toHaveAttribute('href', '/app/manage-workspaces')
  })

  it('says so when the workspace cannot be loaded', async () => {
    vi.mocked(listWorkspaceStaff).mockRejectedValue(new Error('Workspace not found'))
    renderPage()

    expect(await screen.findByRole('alert')).toHaveTextContent(/could not be loaded/i)
    expect(screen.queryByRole('tab')).not.toBeInTheDocument()
  })

  it('sends anyone who is not a platform admin away', () => {
    vi.mocked(useAuth).mockReturnValue({ isPlatformAdmin: false, user: { id: 'x' } } as never)
    renderPage()

    expect(screen.getByTestId('location')).toHaveTextContent('/app/clients')
    expect(listWorkspaceStaff).not.toHaveBeenCalled()
  })
})
