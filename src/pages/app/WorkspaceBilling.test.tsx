import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useAuth } from '@/contexts/AuthContext'
import {
  clearWorkspaceAiKey,
  createWorkspaceBillingPortal,
  createWorkspaceSubscriptionCheckout,
  getWorkspaceAiKeys,
  getWorkspaceSubscriptionOverview,
  setWorkspaceAiKey,
  setWorkspaceAiProvider,
  testWorkspaceAiKey,
} from '@/services/workspaceStaff'
import WorkspaceBilling from './WorkspaceBilling'

vi.mock('@/components/workspace/LegacyCreditReview', () => ({ LegacyCreditReview: () => null }))
vi.mock('@/contexts/AuthContext', () => ({ useAuth: vi.fn() }))
vi.mock('@/components/workspace/WorkspaceLayout', () => ({ WorkspaceLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }))
vi.mock('sonner', () => ({ toast: { info: vi.fn(), success: vi.fn(), error: vi.fn() } }))
vi.mock('@/services/workspaceStaff', () => ({
  getWorkspaceSubscriptionOverview: vi.fn(),
  createWorkspaceBillingPortal: vi.fn(),
  createWorkspaceSubscriptionCheckout: vi.fn(),
  getWorkspaceAiKeys: vi.fn(),
  testWorkspaceAiKey: vi.fn(),
  setWorkspaceAiKey: vi.fn(),
  setWorkspaceAiProvider: vi.fn(),
  clearWorkspaceAiKey: vi.fn(),
}))

const workspaceId = '11111111-1111-4111-8111-111111111111'
const otherWorkspaceId = '22222222-2222-4222-8222-222222222222'
const fixture = { plan_key: 'standard', billing_status: 'trialing', has_subscription: false, has_billing_customer: false, plan_base_price_cents: 9900, subscription_price_cents: null, trial_ends_at: '2099-01-01T00:00:00Z', cancel_at_period_end: false, current_period_end: null }
const active = { ...fixture, billing_status: 'active', has_subscription: true, has_billing_customer: true, subscription_price_cents: 9900, current_period_end: '2099-02-01T00:00:00Z' }
const noKey = { configured: false, last_four: null, updated_at: null }
const claudeKeys = { anthropic: { configured: true, last_four: '2846', updated_at: null }, openai: noKey, openrouter: noKey, default_provider: 'anthropic' as const }
const owner = { canManageWorkspaceStaff: true, isPlatformAdmin: false, user: { id: 'u' }, workspace: { id: workspaceId, name: 'Northstar Studio' }, membership: { role: 'owner' } }

const tree = (path: string) => (
  <MemoryRouter initialEntries={[path]}>
    <Routes>
      <Route path="/app/settings/billing" element={<WorkspaceBilling />} />
      <Route path="/app/clients" element={<div>Client list</div>} />
    </Routes>
  </MemoryRouter>
)
function renderPage(path = '/app/settings/billing') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(<QueryClientProvider client={client}>{tree(path)}</QueryClientProvider>)
}
const planCard = () => screen.getByRole('region', { name: /plan$/ })

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(useAuth).mockReturnValue(owner as never)
  vi.mocked(getWorkspaceSubscriptionOverview).mockResolvedValue(fixture)
  vi.mocked(getWorkspaceAiKeys).mockResolvedValue(claudeKeys)
  // Reject before navigating; jsdom does not implement external navigation.
  vi.mocked(createWorkspaceSubscriptionCheckout).mockRejectedValue(new Error('Payments unavailable'))
  vi.mocked(createWorkspaceBillingPortal).mockRejectedValue(new Error('Payments unavailable'))
})

describe('workspace billing: plan and payments', () => {
  it('offers one workspace subscription without credit controls', async () => {
    renderPage()
    expect(await screen.findByText('$99')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Workspace plan' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: /buy credits/i })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Start subscription' }))
    await waitFor(() => expect(createWorkspaceSubscriptionCheckout).toHaveBeenCalledWith(workspaceId, 'standard'))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Start subscription' })).toBeEnabled())
  })
  it('lists what the plan includes in the plan details panel', async () => {
    renderPage()
    const opener = await screen.findByRole('button', { name: 'Plan details' })
    opener.focus()
    fireEvent.click(opener)
    const panel = await screen.findByRole('dialog', { name: 'Workspace plan' })
    expect(within(panel).getByText('Northstar Studio')).toBeInTheDocument()
    expect(within(panel).getByText('Unlimited clients')).toBeInTheDocument()
    expect(within(panel).getByText('Unlimited team members')).toBeInTheDocument()
    expect(within(panel).getByText(/no per-seat charges/)).toBeInTheDocument()
    // Closing hands focus back to the button that opened the panel.
    fireEvent.click(within(panel).getByRole('button', { name: 'Done' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    await waitFor(() => expect(opener).toHaveFocus())
  })
  it('keeps the sending platform in Client Campaigns', async () => {
    renderPage()
    await screen.findByText('$99')
    expect(screen.getByText('Instantly, Email Bison or ReachInbox')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Sending accounts/ })).toHaveAttribute('href', '/app/client-campaigns')
  })
  it('preserves a subscriber’s actual founding price and opens Stripe for invoices', async () => {
    vi.mocked(getWorkspaceSubscriptionOverview).mockResolvedValue({ ...active, plan_key: 'founding_member', subscription_price_cents: 3900 })
    renderPage()
    expect(await screen.findByText('$39')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Founding member plan' })).toBeInTheDocument()
    expect(within(planCard()).getByText('Renews Feb 1, 2099.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Invoices & receipts/ }))
    fireEvent.click(within(await screen.findByRole('dialog', { name: 'Invoices & receipts' })).getByRole('button', { name: 'View invoices' }))
    await waitFor(() => expect(createWorkspaceBillingPortal).toHaveBeenCalledWith(workspaceId))
    expect(createWorkspaceSubscriptionCheckout).not.toHaveBeenCalled()
  })
  it('opens Stripe from the payment settings panel and never shows card details it was not given', async () => {
    vi.mocked(getWorkspaceSubscriptionOverview).mockResolvedValue(active)
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: /Payment method/ }))
    const panel = await screen.findByRole('dialog', { name: 'Payment settings' })
    expect(within(panel).getByText('Your next workspace payment is $99 USD on Feb 1, 2099.')).toBeInTheDocument()
    expect(document.body.textContent).not.toMatch(/••••|\*{4}/)
    fireEvent.click(within(panel).getByRole('button', { name: 'Open payment settings' }))
    await waitFor(() => expect(createWorkspaceBillingPortal).toHaveBeenCalledWith(workspaceId))
  })
  it('does not present the catalog price as a legacy subscriber’s actual price on Stripe failure', async () => {
    vi.mocked(getWorkspaceSubscriptionOverview).mockResolvedValue({ ...fixture, has_subscription: true, billing_status: 'active' })
    renderPage()
    expect(await screen.findByText(/Price unavailable/)).toBeInTheDocument()
    expect(screen.queryByText('$99')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Manage plan' }))
    expect(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Manage subscription' })).toBeEnabled()
  })
  it('keeps receipts accessible to former subscribers with a billing customer', async () => {
    vi.mocked(getWorkspaceSubscriptionOverview).mockResolvedValue({ ...fixture, billing_status: 'suspended', has_billing_customer: true })
    renderPage()
    expect(await screen.findByText('Your subscription is inactive')).toBeInTheDocument()
    expect(within(planCard()).getByRole('button', { name: 'Start subscription' })).toBeEnabled()
    fireEvent.click(screen.getByRole('button', { name: /Invoices & receipts/ }))
    expect(within(await screen.findByRole('dialog')).getByRole('button', { name: 'View invoices' })).toBeEnabled()
  })
  it('does not offer a paid subscription to complimentary workspaces', async () => {
    vi.mocked(getWorkspaceSubscriptionOverview).mockResolvedValue({ ...fixture, billing_status: 'comped' })
    renderPage()
    expect(await screen.findByText('$0')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Complimentary plan' })).toBeInTheDocument()
    expect(screen.getByText('No subscription required.')).toBeInTheDocument()
    expect(screen.getByText('No card required')).toBeInTheDocument()
    expect(screen.getByText('No invoices yet')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Start subscription' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Invoices & receipts/ }))
    const panel = await screen.findByRole('dialog')
    expect(within(panel).getByText('No workspace invoices yet')).toBeInTheDocument()
    expect(within(panel).queryByRole('button', { name: 'View invoices' })).not.toBeInTheDocument()
  })
  it('treats the house workspace as needing no subscription even after its trial date', async () => {
    vi.mocked(useAuth).mockReturnValue({ ...owner, isPlatformAdmin: true, workspace: { id: workspaceId, name: 'Get On A Pod', is_default: true } } as never)
    vi.mocked(getWorkspaceSubscriptionOverview).mockResolvedValue({ ...fixture, trial_ends_at: '2000-01-01T00:00:00Z' })
    renderPage()
    expect(await screen.findByText('No subscription required.')).toBeInTheDocument()
    expect(screen.getByText('$0')).toBeInTheDocument()
    expect(screen.queryByText(/Your trial has ended/i)).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Start subscription' })).not.toBeInTheDocument()
  })
  it('shows when a cancelled subscription ends and that campaigns keep running', async () => {
    vi.mocked(getWorkspaceSubscriptionOverview).mockResolvedValue({ ...active, cancel_at_period_end: true })
    renderPage()
    expect(await screen.findByText('Access ends Feb 1, 2099. It will not renew.')).toBeInTheDocument()
    expect(within(planCard()).getByText('Ends Feb 1')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Manage plan' }))
    const panel = await screen.findByRole('dialog')
    expect(within(panel).getByRole('heading', { name: 'Cancellation scheduled' })).toBeInTheDocument()
    expect(within(panel).getByText(/Campaigns already running on your sending platform/)).toBeInTheDocument()
  })
  it('says a trial has ended and offers the subscription', async () => {
    vi.mocked(getWorkspaceSubscriptionOverview).mockResolvedValue({ ...fixture, trial_ends_at: '2000-01-01T00:00:00Z' })
    renderPage()
    expect(await screen.findByText('Your trial has ended')).toBeInTheDocument()
    expect(within(planCard()).getByText('Trial ended')).toBeInTheDocument()
  })
  it('does not treat a forged success URL as a confirmed payment', async () => {
    renderPage('/app/settings/billing?plan=updated')
    expect(await screen.findByText('Checking your subscription with Stripe…')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Start subscription' })).toBeDisabled()
    expect(createWorkspaceSubscriptionCheckout).not.toHaveBeenCalled()
  })
  it('clears pending checkout after a late confirmation is found by refreshing', async () => {
    vi.useFakeTimers()
    try {
      renderPage('/app/settings/billing?plan=updated')
      await act(async () => { await vi.advanceTimersByTimeAsync(100) })
      expect(screen.getByText('Checking your subscription with Stripe…')).toBeInTheDocument()
      await act(async () => { await vi.advanceTimersByTimeAsync(60_100) })
      expect(screen.getByText(/Your subscription is not confirmed yet/)).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Start subscription' })).toBeDisabled()
      vi.mocked(getWorkspaceSubscriptionOverview).mockResolvedValue(active)
      fireEvent.click(screen.getByRole('button', { name: 'Refresh' }))
      await act(async () => { await vi.advanceTimersByTimeAsync(100) })
      expect(screen.getByRole('button', { name: 'Manage plan' })).toBeEnabled()
      expect(screen.queryByText(/Your subscription is not confirmed yet/)).not.toBeInTheDocument()
    } finally {
      vi.useRealTimers()
    }
  })
  it('acknowledges an abandoned checkout without claiming a payment result', async () => {
    renderPage('/app/settings/billing?plan=cancelled')
    expect(await screen.findByText(/Checkout wasn’t completed/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Start subscription' })).toBeEnabled()
    expect(createWorkspaceSubscriptionCheckout).not.toHaveBeenCalled()
  })
  it('makes payment recovery the prominent action for a past-due subscription', async () => {
    vi.mocked(getWorkspaceSubscriptionOverview).mockResolvedValue({ ...active, billing_status: 'past_due' })
    renderPage()
    const warning = await screen.findByRole('alert')
    expect(warning).toHaveTextContent('Payment failed')
    expect(within(planCard()).getByText('Past due')).toBeInTheDocument()
    expect(screen.getByText('A payment needs attention')).toBeInTheDocument()
    fireEvent.click(within(warning).getByRole('button', { name: 'Update payment method' }))
    await waitFor(() => expect(createWorkspaceBillingPortal).toHaveBeenCalledWith(workspaceId))
    expect(createWorkspaceSubscriptionCheckout).not.toHaveBeenCalled()
  })
  it('shows a recovery state, never a plan, when the overview fails', async () => {
    vi.mocked(getWorkspaceSubscriptionOverview).mockRejectedValue(new Error('offline'))
    renderPage()
    expect(await screen.findByRole('alert')).toHaveTextContent('couldn’t load')
    expect(screen.getByRole('button', { name: 'Try again' })).toBeEnabled()
    expect(screen.queryByText('$0')).not.toBeInTheDocument()
    expect(screen.queryByText(/Complimentary/)).not.toBeInTheDocument()
  })
  it('keeps the last loaded details and says they may be stale when a refresh fails', async () => {
    vi.mocked(getWorkspaceSubscriptionOverview).mockResolvedValue(active)
    renderPage()
    expect(await screen.findByText('$99')).toBeInTheDocument()
    vi.mocked(getWorkspaceSubscriptionOverview).mockRejectedValue(new Error('offline'))
    fireEvent.click(screen.getByRole('button', { name: 'Refresh' }))
    expect(await screen.findByText(/may be out of date/)).toBeInTheDocument()
    expect(screen.getByText('$99')).toBeInTheDocument()
  })
  it('redirects members without requesting billing details', async () => {
    vi.mocked(useAuth).mockReturnValue({ canManageWorkspaceStaff: false, workspace: { id: workspaceId } } as never)
    renderPage('/app/settings/billing?plan=updated')
    expect(await screen.findByText('Client list')).toBeInTheDocument()
    expect(getWorkspaceSubscriptionOverview).not.toHaveBeenCalled()
    expect(getWorkspaceAiKeys).not.toHaveBeenCalled()
  })
})

describe('workspace billing: AI provider', () => {
  it('lets admins manage billing but reserves provider credentials for owners', async () => {
    vi.mocked(useAuth).mockReturnValue({ ...owner, membership: { role: 'admin' } } as never)
    renderPage()
    expect(await screen.findByText(/Ask your workspace owner/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Manage' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Test connection' })).not.toBeInTheDocument()
    expect(getWorkspaceAiKeys).not.toHaveBeenCalled()
  })
  it('shows the provider in use and reports a passed test beside the button', async () => {
    vi.mocked(testWorkspaceAiKey).mockResolvedValue('valid')
    renderPage()
    expect(await screen.findByText('Claude')).toBeInTheDocument()
    expect(screen.getByText('Connected')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Test connection' }))
    expect(await screen.findByText('Connection test passed.')).toBeInTheDocument()
    expect(testWorkspaceAiKey).toHaveBeenCalledWith(workspaceId, 'anthropic')
  })
  it('marks a rejected key as needing attention and leads to replacing it', async () => {
    vi.mocked(testWorkspaceAiKey).mockResolvedValue('invalid')
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: 'Test connection' }))
    expect(await screen.findByText(/The provider rejected this key/)).toBeInTheDocument()
    expect(screen.getByText('Needs attention')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Replace key' })).toBeInTheDocument()
  })
  it('does not call a key bad when the provider simply did not answer', async () => {
    vi.mocked(testWorkspaceAiKey).mockRejectedValue(new Error('timeout'))
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: 'Test connection' }))
    expect(await screen.findByText(/The provider did not answer/)).toBeInTheDocument()
    expect(screen.getByText('Connected')).toBeInTheDocument()
  })
  it('offers a connection, not a test, when no key is saved', async () => {
    vi.mocked(getWorkspaceAiKeys).mockResolvedValue({ anthropic: noKey, openai: noKey, openrouter: noKey, default_provider: null })
    renderPage()
    expect(await screen.findByText('Not connected')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Test connection' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Connect provider' }))
    expect(within(await screen.findByRole('dialog', { name: 'AI provider' })).getByRole('button', { name: 'Connect Claude' })).toBeInTheDocument()
  })
  it('shows a saved key only by its last four characters', async () => {
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: 'Manage' }))
    const panel = await screen.findByRole('dialog', { name: 'AI provider' })
    expect(within(panel).getByText('sk-ant-…2846')).toBeInTheDocument()
    expect(within(panel).getByText('In use')).toBeInTheDocument()
  })
  it('treats choosing another provider as a draft until a key is saved', async () => {
    vi.mocked(setWorkspaceAiKey).mockResolvedValue(undefined)
    vi.mocked(setWorkspaceAiProvider).mockResolvedValue(undefined)
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: 'Manage' }))
    const panel = await screen.findByRole('dialog', { name: 'AI provider' })
    fireEvent.click(within(panel).getByRole('button', { name: 'OpenAI' }))
    expect(within(panel).getByText(/Claude stays in use until you save an OpenAI key/)).toBeInTheDocument()
    expect(setWorkspaceAiProvider).not.toHaveBeenCalled()
    fireEvent.click(within(panel).getByRole('button', { name: 'Switch to OpenAI' }))
    const keyPanel = await screen.findByRole('dialog', { name: 'Connect OpenAI' })
    const input = within(keyPanel).getByLabelText('OpenAI API key')
    expect(input).toHaveAttribute('type', 'password')
    fireEvent.change(input, { target: { value: 'sk-test-fixture-key-000000' } })
    fireEvent.click(within(keyPanel).getByRole('button', { name: 'Save and use OpenAI' }))
    await waitFor(() => expect(setWorkspaceAiKey).toHaveBeenCalledWith(workspaceId, 'openai', 'sk-test-fixture-key-000000'))
    await waitFor(() => expect(setWorkspaceAiProvider).toHaveBeenCalledWith(workspaceId, 'openai'))
    expect(await screen.findByRole('dialog', { name: 'AI provider' })).toBeInTheDocument()
    expect(document.body.textContent).not.toContain('sk-test-fixture-key-000000')
  })
  it('keeps the working key and explains why when a replacement is rejected', async () => {
    vi.mocked(setWorkspaceAiKey).mockRejectedValue(new Error('The provider rejected this API key. Check that you copied an active key'))
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: 'Manage' }))
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Replace' }))
    const keyPanel = await screen.findByRole('dialog', { name: 'Replace Claude key' })
    fireEvent.change(within(keyPanel).getByLabelText('Claude API key'), { target: { value: 'sk-ant-test-fixture-expired' } })
    fireEvent.click(within(keyPanel).getByRole('button', { name: 'Save key' }))
    const error = await within(keyPanel).findByRole('alert')
    expect(error).toHaveTextContent('The provider rejected this API key')
    expect(error).toHaveTextContent('Your current connection is unchanged.')
    expect(setWorkspaceAiProvider).not.toHaveBeenCalled()
    expect(within(keyPanel).getByLabelText('Claude API key')).toHaveValue('sk-ant-test-fixture-expired')
  })
  it('removes a key only after a confirmation that names the provider and workspace', async () => {
    vi.mocked(clearWorkspaceAiKey).mockResolvedValue(undefined)
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: 'Manage' }))
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Remove key' }))
    const ask = await screen.findByRole('alertdialog', { name: 'Remove the Claude key?' })
    expect(ask).toHaveTextContent('Everyone in Northstar Studio will lose AI research, pitches and replies')
    expect(ask).toHaveTextContent('does not revoke the key with Claude')
    fireEvent.click(within(ask).getByRole('button', { name: 'Keep the key' }))
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument())
    expect(clearWorkspaceAiKey).not.toHaveBeenCalled()
    await waitFor(() => expect(within(screen.getByRole('dialog')).getByRole('button', { name: 'Remove key' })).toHaveFocus())
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Remove key' }))
    fireEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Remove key' }))
    await waitFor(() => expect(clearWorkspaceAiKey).toHaveBeenCalledWith(workspaceId, 'anthropic'))
  })
  it('recovers when the provider status cannot be loaded', async () => {
    vi.mocked(getWorkspaceAiKeys).mockRejectedValue(new Error('offline'))
    renderPage()
    expect(await screen.findByText(/We couldn’t load your AI provider/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Try again' })).toBeEnabled()
    expect(screen.queryByText('Not connected')).not.toBeInTheDocument()
  })
  it('closes panels and drops the last workspace’s details when the workspace changes', async () => {
    vi.mocked(testWorkspaceAiKey).mockResolvedValue('valid')
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    const view = render(<QueryClientProvider client={client}>{tree('/app/settings/billing')}</QueryClientProvider>)
    fireEvent.click(await screen.findByRole('button', { name: 'Test connection' }))
    expect(await screen.findByText('Connection test passed.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Manage' }))
    expect(await screen.findByRole('dialog')).toBeInTheDocument()

    vi.mocked(useAuth).mockReturnValue({ ...owner, workspace: { id: otherWorkspaceId, name: 'Beacon Media' } } as never)
    vi.mocked(getWorkspaceSubscriptionOverview).mockReturnValue(new Promise(() => undefined))
    vi.mocked(getWorkspaceAiKeys).mockReturnValue(new Promise(() => undefined))
    view.rerender(<QueryClientProvider client={client}>{tree('/app/settings/billing')}</QueryClientProvider>)
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(screen.queryByText('Connection test passed.')).not.toBeInTheDocument()
    expect(screen.queryByText('$99')).not.toBeInTheDocument()
    expect(screen.queryByText('Claude')).not.toBeInTheDocument()
    expect(getWorkspaceSubscriptionOverview).toHaveBeenLastCalledWith(otherWorkspaceId)
  })
})
