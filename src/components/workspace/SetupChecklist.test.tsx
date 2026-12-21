import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { SetupChecklist } from '@/components/workspace/SetupChecklist'
import { getWorkspaceClients } from '@/services/clients'
import { getWorkspaceCampaignOverview, getWorkspaceMailboxes } from '@/services/workspaceCampaigns'
import { getWorkspaceGmailConnection } from '@/services/workspaceGmail'
import { listWorkspaceOnboarding } from '@/services/workspaceOnboarding'
import { getWorkspaceMailboxConnection } from '@/services/workspaceMailbox'
import { getWorkspaceOwnDomain } from '@/services/workspaceOwnDomain'
import { getWorkspaceSubscriptionOverview, listWorkspaceStaff } from '@/services/workspaceStaff'

vi.mock('@/services/clients', () => ({ getWorkspaceClients: vi.fn() }))
vi.mock('@/services/workspaceCampaigns', () => ({
  getWorkspaceCampaignOverview: vi.fn(),
  getWorkspaceMailboxes: vi.fn(),
}))
vi.mock('@/services/workspaceGmail', () => ({ getWorkspaceGmailConnection: vi.fn() }))
vi.mock('@/services/workspaceMailbox', () => ({ getWorkspaceMailboxConnection: vi.fn() }))
vi.mock('@/services/workspaceOnboarding', () => ({ listWorkspaceOnboarding: vi.fn() }))
vi.mock('@/services/workspaceOwnDomain', () => ({ getWorkspaceOwnDomain: vi.fn() }))
vi.mock('@/services/workspaceStaff', () => ({
  getWorkspaceSubscriptionOverview: vi.fn(),
  listWorkspaceStaff: vi.fn(),
}))

const workspaceId = '11111111-1111-4111-8111-111111111111'
const baseHref = '/app'

const connectedIntegration = {
  connected: true,
  status: 'connected' as const,
  provider_workspace_id: 'ws',
  provider_workspace_name: 'Acme Sending',
  api_key_last_four: '1234',
  accounts: [],
  active_account_count: 1,
  connected_at: '2026-07-22T00:00:00.000Z',
  last_verified_at: null,
  last_error: null,
  can_manage: true,
  required_scopes: [],
}

const linkedMailbox = {
  email: 'send@example.com',
  first_name: null,
  last_name: null,
  status: 1,
  status_message: null,
  warmup_status: null,
  daily_limit: null,
  sent_today: null,
  warmup_emails: null,
  warmup_limit: null,
  health_score: null,
  tags: [],
  campaigns: [{ campaign_id: 'c1', campaign_name: 'Acme outreach', campaign_status: 'active', client_id: 'cl1', client_name: 'Acme' }],
}

const gmailConnection = {
  available: true,
  can_manage: true,
  connect_origin: 'https://getonapod.com',
  connected: false,
  status: null,
  google_email: null,
  connected_at: null,
  last_error: null,
  last_error_at: null,
  last_sent_at: null,
  reply_to: 'hello@acme.test',
  google_verified: false,
}

const ownDomain = {
  id: '22222222-2222-4222-8222-222222222222',
  hostname: 'podcasts.acme.test',
  status: 'awaiting_dns' as const,
  is_primary: false,
  dns_record_type: 'CNAME',
  dns_record_name: 'podcasts',
  dns_record_value: 'ssl.getonapod.com',
  last_error: null,
  last_checked_at: null,
  activated_at: null,
}

const noMailbox = {
  can_manage: false,
  connected: false,
  status: null,
  host: null,
  username: null,
  from_email: null,
  connected_at: null,
  last_error: null,
  last_error_at: null,
  last_sent_at: null,
  reply_to: null,
  gmail_connected: false,
}

function primeAllDone() {
  vi.mocked(getWorkspaceMailboxConnection).mockResolvedValue(noMailbox)
  vi.mocked(getWorkspaceOwnDomain).mockResolvedValue({ can_manage: true, platform_host: 'getonapod.com', cname_target: null, domains: [] })
  vi.mocked(getWorkspaceGmailConnection).mockResolvedValue(gmailConnection)
  vi.mocked(getWorkspaceClients).mockResolvedValue([{ id: 'cl1', name: 'Acme' } as never])
  vi.mocked(getWorkspaceCampaignOverview).mockResolvedValue({
    integration: connectedIntegration,
    can_manage_campaigns: true,
    campaigns: [],
    provider_campaigns: [],
    provider_campaigns_error: null,
  })
  vi.mocked(getWorkspaceMailboxes).mockResolvedValue({
    connected: true,
    provider_workspace_name: 'Acme Sending',
    accounts: [linkedMailbox],
    last_synced_at: null,
    analytics_errors: [],
  })
  vi.mocked(listWorkspaceOnboarding).mockResolvedValue({ templates: [{ status: 'draft' }] } as never)
  vi.mocked(listWorkspaceStaff).mockResolvedValue({
    workspace: { client_brand_name: '', client_contact_email: 'hello@acme.test' },
    members: [{ status: 'active' }],
  } as never)
  vi.mocked(getWorkspaceSubscriptionOverview).mockResolvedValue({ has_subscription: true, billing_status: 'active' } as never)
}

function renderChecklist(canManage = true, props: Partial<React.ComponentProps<typeof SetupChecklist>> = {}) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <SetupChecklist workspaceId={workspaceId} baseHref={baseHref} canManage={canManage} startExpanded {...props} />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

describe('SetupChecklist', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    window.localStorage.clear()
    primeAllDone()
  })

  it('folds to one line once only one required step is left, and opens to every step', async () => {
    vi.mocked(getWorkspaceMailboxes).mockResolvedValue({
      connected: true,
      provider_workspace_name: 'Acme Sending',
      accounts: [{ ...linkedMailbox, campaigns: [] }],
      last_synced_at: null,
      analytics_errors: [],
    })
    renderChecklist(true, { startExpanded: false })

    const line = await screen.findByTestId('setup-checklist')
    expect(line).toHaveAttribute('data-compact', 'true')
    expect(screen.getByText('Setup 4 of 5 done')).toBeInTheDocument()
    expect(screen.getByText('Next: Connect a sending mailbox to a client')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Continue setup' })).toHaveAttribute('href', '/app/mailboxes')
    expect(screen.queryByRole('list', { name: 'Required setup steps' })).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Show all steps' }))
    expect(screen.getByText('4 of 5 required steps done')).toBeInTheDocument()
  })

  it('folds a finished setup to one line that can be dismissed', async () => {
    renderChecklist(true, { startExpanded: false })
    expect(await screen.findByText('Setup complete')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }))
    await waitFor(() => expect(screen.queryByTestId('setup-checklist')).not.toBeInTheDocument())
  })

  it('reports setup complete once every required step is done, and offers to dismiss', async () => {
    renderChecklist()

    expect(await screen.findByText('Setup complete')).toBeInTheDocument()
    expect(screen.getByText('5 of 5 required steps done')).toBeInTheDocument()
    // Optional steps still list, with their tag, whether or not they are done.
    expect(screen.getByText('Invite your team').closest('li')).toHaveAttribute('data-done', 'false')
    fireEvent.click(screen.getByText('Optional: branding, your own web address, client intake and team'))
    expect(screen.getByRole('link', { name: 'Open Invite your team' })).toHaveAttribute('href', '/app/settings#workspace-access')

    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }))
    await waitFor(() => expect(screen.queryByTestId('setup-checklist')).not.toBeInTheDocument())
    expect(window.localStorage.getItem(`setup-checklist-dismissed-v2:${workspaceId}`)).toBe('1')
  })

  it('shows a missing required step as not done, with a link to where it is finished', async () => {
    vi.mocked(getWorkspaceMailboxes).mockResolvedValue({
      connected: true,
      provider_workspace_name: 'Acme Sending',
      accounts: [{ ...linkedMailbox, campaigns: [] }],
      last_synced_at: null,
      analytics_errors: [],
    })
    renderChecklist()

    expect(await screen.findByText('Set up your workspace')).toBeInTheDocument()
    expect(screen.getByText('Start with your first client, then prepare your workspace for outreach. Your progress saves as you go.')).toBeInTheDocument()
    expect(screen.getByText('4 of 5 required steps done')).toBeInTheDocument()
    const step = screen.getByText('Connect a sending mailbox to a client').closest('li')
    expect(step).toHaveAttribute('data-done', 'false')
    expect(step).toHaveTextContent('Required')
    expect(screen.getByRole('link', { name: 'Open Connect a sending mailbox to a client' })).toHaveAttribute('href', '/app/mailboxes')
    expect(screen.getByText('Connect a sending platform').closest('li')).toHaveAttribute('data-done', 'true')
    expect(screen.queryByRole('button', { name: 'Dismiss' })).not.toBeInTheDocument()
  })

  it.each(['past_due', 'suspended'])('keeps billing incomplete for a %s workspace even with a Stripe subscription', async (billingStatus) => {
    vi.mocked(getWorkspaceSubscriptionOverview).mockResolvedValue({ has_subscription: true, billing_status: billingStatus } as never)
    renderChecklist()

    expect(await screen.findByText('Set up your workspace')).toBeInTheDocument()
    expect(screen.getByText('Activate your workspace subscription').closest('li')).toHaveAttribute('data-done', 'false')
    expect(screen.getByText('4 of 5 required steps done')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Open Activate your workspace subscription' })).toHaveAttribute('href', '/app/settings/billing')
  })

  it('recognizes manually active access without a Stripe subscription', async () => {
    vi.mocked(getWorkspaceSubscriptionOverview).mockResolvedValue({ has_subscription: false, billing_status: 'active' } as never)
    renderChecklist()

    expect(await screen.findByText('Setup complete')).toBeInTheDocument()
    expect(screen.getByText('Activate your workspace subscription').closest('li')).toHaveAttribute('data-done', 'true')
  })

  it('holds setup open while the reply-to email is empty', async () => {
    vi.mocked(listWorkspaceStaff).mockResolvedValue({
      workspace: { client_brand_name: '', client_contact_email: null },
      members: [{ status: 'active' }],
    } as never)
    renderChecklist()

    expect(await screen.findByText('Set up your workspace')).toBeInTheDocument()
    expect(screen.getByText('4 of 5 required steps done')).toBeInTheDocument()
    const step = screen.getByText('Set the email clients reply to').closest('li')
    expect(step).toHaveAttribute('data-done', 'false')
    expect(step).toHaveTextContent('Required')
    expect(screen.getByRole('link', { name: 'Open Set the email clients reply to' })).toHaveAttribute('href', '/app/settings#client-contact-email')
  })

  // A failed read is not a step left undone: telling an agency to connect
  // Instantly when it already has is wrong in a way they act on.
  it('marks a step whose read failed as unknown, not as not done, without an error', async () => {
    vi.mocked(getWorkspaceClients).mockRejectedValue(new Error('Clients could not be loaded.'))
    renderChecklist()

    expect(await screen.findByText('Set up your workspace')).toBeInTheDocument()
    const step = screen.getByText('Add your first client').closest('li')
    expect(step).toHaveAttribute('data-done', 'unknown')
    expect(step).toHaveTextContent('Could not be checked right now')
    expect(screen.getByText('4 of 5 required steps done (1 could not be checked)')).toBeInTheDocument()
    expect(screen.queryByText('Clients could not be loaded.')).not.toBeInTheDocument()
  })

  it('waits for every read before showing the card', async () => {
    let releaseBilling: (value: unknown) => void = () => undefined
    vi.mocked(getWorkspaceSubscriptionOverview).mockImplementation(() => new Promise((resolve) => { releaseBilling = resolve }) as never)
    renderChecklist()

    await waitFor(() => expect(getWorkspaceClients).toHaveBeenCalled())
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(screen.queryByTestId('setup-checklist')).not.toBeInTheDocument()

    releaseBilling({ has_subscription: true, billing_status: 'active' })
    expect(await screen.findByText('Setup complete')).toBeInTheDocument()
  })

  it('does not let an old required-step dismissal complete or hide setup', async () => {
    window.localStorage.setItem(`setup-checklist-dismissed-steps:${workspaceId}`, JSON.stringify(['mailbox']))
    window.localStorage.setItem(`setup-checklist-dismissed:${workspaceId}`, '1')
    vi.mocked(getWorkspaceMailboxes).mockResolvedValue({
      connected: true,
      provider_workspace_name: 'Acme Sending',
      accounts: [{ ...linkedMailbox, campaigns: [] }],
      last_synced_at: null,
      analytics_errors: [],
    })
    renderChecklist()

    expect(await screen.findByText('Set up your workspace')).toBeInTheDocument()
    expect(screen.getByText('4 of 5 required steps done')).toBeInTheDocument()
    expect(screen.getByText('Connect a sending mailbox to a client')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Dismiss Connect a sending mailbox to a client' })).not.toBeInTheDocument()
    expect(screen.queryByText('Setup complete')).not.toBeInTheDocument()
  })

  it('lets an agency defer and restore optional steps without changing completion', async () => {
    renderChecklist()
    await screen.findByText('Setup complete')
    fireEvent.click(screen.getByText('Optional: branding, your own web address, client intake and team'))
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss Invite your team' }))
    expect(screen.queryByText('Invite your team')).not.toBeInTheDocument()
    expect(screen.getByText('5 of 5 required steps done')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Show 1 dismissed step' }))
    expect(screen.getByText('Invite your team')).toBeInTheDocument()
  })

  it('offers the agency its own web address and its own Gmail as optional steps', async () => {
    renderChecklist()
    await screen.findByText('Setup complete')
    // Neither holds setup open: an agency can run on the platform's address.
    expect(screen.getByText('5 of 5 required steps done')).toBeInTheDocument()
    fireEvent.click(screen.getByText('Optional: branding, your own web address, client intake and team'))

    const address = screen.getByText('Put client pages on your own web address').closest('li')
    expect(address).toHaveAttribute('data-done', 'false')
    expect(within(address as HTMLElement).getByRole('link')).toHaveAttribute('href', '/app/settings?section=domain#own-domain')
    const gmail = screen.getByText('Send client emails from your own address').closest('li')
    expect(gmail).toHaveAttribute('data-done', 'false')
    expect(within(gmail as HTMLElement).getByRole('link')).toHaveAttribute('href', '/app/settings?section=email')
  })

  it('keeps the web address step open while the address waits on its DNS record', async () => {
    vi.mocked(getWorkspaceOwnDomain).mockResolvedValue({ can_manage: true, platform_host: 'getonapod.com', cname_target: null, domains: [ownDomain] })
    renderChecklist()
    await screen.findByText('Setup complete')
    fireEvent.click(screen.getByText('Optional: branding, your own web address, client intake and team'))

    expect(screen.queryByText('Put client pages on your own web address')).not.toBeInTheDocument()
    expect(screen.getByText('Finish setting up your own web address').closest('li')).toHaveAttribute('data-done', 'false')
  })

  it('counts the web address done only once it is serving and client links use it', async () => {
    vi.mocked(getWorkspaceOwnDomain).mockResolvedValue({
      can_manage: true,
      platform_host: 'getonapod.com',
      cname_target: null,
      domains: [{ ...ownDomain, status: 'active', is_primary: false }],
    })
    renderChecklist()
    await screen.findByText('Setup complete')
    fireEvent.click(screen.getByText('Optional: branding, your own web address, client intake and team'))
    expect(screen.getByText('Put client pages on your own web address').closest('li')).toHaveAttribute('data-done', 'false')
  })

  it('marks the web address and Gmail steps done when both are in use', async () => {
    vi.mocked(getWorkspaceOwnDomain).mockResolvedValue({
      can_manage: true,
      platform_host: 'getonapod.com',
      cname_target: null,
      domains: [{ ...ownDomain, status: 'active', is_primary: true }],
    })
    vi.mocked(getWorkspaceGmailConnection).mockResolvedValue({ ...gmailConnection, connected: true, status: 'connected', google_email: 'owner@acme.test' })
    renderChecklist()
    await screen.findByText('Setup complete')
    fireEvent.click(screen.getByText('Optional: branding, your own web address, client intake and team'))
    expect(screen.getByText('Put client pages on your own web address').closest('li')).toHaveAttribute('data-done', 'true')
    expect(screen.getByText('Send client emails from your own address').closest('li')).toHaveAttribute('data-done', 'true')
  })

  it('asks for Gmail to be reconnected when the connection has stopped working', async () => {
    vi.mocked(getWorkspaceGmailConnection).mockResolvedValue({ ...gmailConnection, status: 'reconnect_needed', google_email: 'owner@acme.test' })
    renderChecklist()
    await screen.findByText('Setup complete')
    fireEvent.click(screen.getByText('Optional: branding, your own web address, client intake and team'))
    expect(screen.getByText('Reconnect Gmail for client emails').closest('li')).toHaveAttribute('data-done', 'false')
  })

  it('leaves the Gmail step out while connecting is not switched on', async () => {
    vi.mocked(getWorkspaceGmailConnection).mockResolvedValue({ ...gmailConnection, available: false, can_manage: false })
    renderChecklist()
    await screen.findByText('Setup complete')
    fireEvent.click(screen.getByText('Optional: branding, your own web address, client intake and team'))
    expect(screen.getByText('Put client pages on your own web address')).toBeInTheDocument()
    expect(screen.queryByText('Send client emails from your own address')).not.toBeInTheDocument()
  })

  it('marks the email step done when a mailbox that is not Gmail is connected', async () => {
    // Gmail is not switched on here at all; the other kind of mailbox still counts.
    vi.mocked(getWorkspaceGmailConnection).mockResolvedValue({ ...gmailConnection, available: false })
    vi.mocked(getWorkspaceMailboxConnection).mockResolvedValue({
      ...noMailbox, can_manage: true, connected: true, status: 'connected', from_email: 'miri@acme.test',
    })
    renderChecklist()
    await screen.findByText('Setup complete')
    fireEvent.click(screen.getByText('Optional: branding, your own web address, client intake and team'))
    expect(screen.getByText('Send client emails from your own address').closest('li')).toHaveAttribute('data-done', 'true')
  })

  it('asks for the mailbox password when the mail server stopped accepting it', async () => {
    vi.mocked(getWorkspaceMailboxConnection).mockResolvedValue({
      ...noMailbox, can_manage: true, status: 'reconnect_needed', last_error: 'auth_refused', from_email: 'miri@acme.test',
    })
    renderChecklist()
    await screen.findByText('Setup complete')
    fireEvent.click(screen.getByText('Optional: branding, your own web address, client intake and team'))
    expect(screen.getByText('Update your mailbox password for client emails').closest('li')).toHaveAttribute('data-done', 'false')
  })

  it('starts with the first client and opens creation directly', async () => {
    vi.mocked(getWorkspaceClients).mockResolvedValue([])
    const onAddClient = vi.fn()
    renderChecklist(true, { onAddClient })
    expect(await screen.findByText('Next: Add your first client')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Add your first client' }))
    expect(onAddClient).toHaveBeenCalledOnce()
    const steps = within(screen.getByRole('list', { name: 'Required setup steps' })).getAllByRole('listitem')
    expect(steps[0]).toHaveAttribute('data-step', 'client')
    expect(steps[3]).toHaveAttribute('data-step', 'instantly')
    expect(steps[4]).toHaveAttribute('data-step', 'mailbox')
  })

  it.each([
    { billing_status: 'past_due', trial_ends_at: null },
    { billing_status: 'suspended', trial_ends_at: null },
    { billing_status: 'trialing', trial_ends_at: '2020-01-01T00:00:00Z' },
  ])('resolves $billing_status billing before offering first-client creation', async (billing) => {
    vi.mocked(getWorkspaceClients).mockResolvedValue([])
    vi.mocked(getWorkspaceSubscriptionOverview).mockResolvedValue(billing as never)
    const onAddClient = vi.fn()
    renderChecklist(true, { onAddClient })

    expect(await screen.findByText('Next: Activate your workspace subscription')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Continue setup' })).toHaveAttribute('href', '/app/settings/billing')
    expect(screen.queryByRole('button', { name: 'Add your first client' })).not.toBeInTheDocument()
    expect(onAddClient).not.toHaveBeenCalled()
  })

  it('keeps client creation first during an eligible trial', async () => {
    vi.mocked(getWorkspaceClients).mockResolvedValue([])
    vi.mocked(getWorkspaceSubscriptionOverview).mockResolvedValue({
      billing_status: 'trialing', trial_ends_at: new Date(Date.now() + 86_400_000).toISOString(),
    } as never)
    renderChecklist(true, { onAddClient: vi.fn() })

    expect(await screen.findByText('Next: Add your first client')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Add your first client' })).toBeInTheDocument()
  })

  it.each(['expired', 'unavailable'])('honors the default-workspace subscription exemption when billing is %s', async (billing) => {
    vi.mocked(getWorkspaceClients).mockResolvedValue([])
    vi.mocked(listWorkspaceStaff).mockResolvedValue({
      workspace: { is_default: true, client_brand_name: '', client_contact_email: 'hello@example.test' },
      members: [{ status: 'active' }],
    } as never)
    if (billing === 'unavailable') vi.mocked(getWorkspaceSubscriptionOverview).mockRejectedValue(new Error('Unavailable'))
    else vi.mocked(getWorkspaceSubscriptionOverview).mockResolvedValue({
      billing_status: 'trialing', trial_ends_at: '2020-01-01T00:00:00Z',
    } as never)
    renderChecklist(true, { onAddClient: vi.fn() })

    expect(await screen.findByText('Next: Add your first client')).toBeInTheDocument()
    expect(screen.getByText('No subscription needed for this workspace').closest('li')).toHaveAttribute('data-done', 'true')
    expect(screen.getByText('4 of 5 required steps done')).toBeInTheDocument()
    expect(screen.queryByText('Next: Activate your workspace subscription')).not.toBeInTheDocument()
  })

  it('rechecks an unknown prerequisite before recommending later steps', async () => {
    vi.mocked(getWorkspaceClients).mockRejectedValueOnce(new Error('Unavailable'))
    renderChecklist()
    expect(await screen.findByText('Check setup progress')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Continue setup' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Check again' }))
    expect(await screen.findByText('Setup complete')).toBeInTheDocument()
  })

  it('shows saved setup during platform review and links billing to the selected agency', async () => {
    window.localStorage.setItem(`setup-checklist-dismissed-v2:${workspaceId}`, '1')
    window.localStorage.setItem(`setup-checklist-dismissed-steps:${workspaceId}`, JSON.stringify(['team']))
    vi.mocked(getWorkspaceSubscriptionOverview).mockResolvedValue({ billing_status: 'past_due' } as never)
    renderChecklist(true, { review: true, baseHref: `/app/workspaces/${workspaceId}` })
    expect(await screen.findByText('Next: Activate your workspace subscription')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Open this step' })).toHaveAttribute('href', `/app/platform/workspaces/${workspaceId}?tab=billing`)
    fireEvent.click(screen.getByText('Optional: branding, your own web address, client intake and team'))
    expect(screen.getByText('Invite your team')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Dismiss/ })).not.toBeInTheDocument()
    expect(getWorkspaceClients).toHaveBeenCalledWith(workspaceId)
    expect(listWorkspaceStaff).toHaveBeenCalledWith(workspaceId)
  })

  it('remembers dismissed steps for the workspace', async () => {
    window.localStorage.setItem(`setup-checklist-dismissed-steps:${workspaceId}`, JSON.stringify(['team', 'client-brand']))
    renderChecklist()

    expect(await screen.findByText('Setup complete')).toBeInTheDocument()
    expect(screen.queryByText('Invite your team')).not.toBeInTheDocument()
    expect(screen.queryByText('Name what your clients see')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Show 2 dismissed steps' })).toBeInTheDocument()
  })

  it('keeps a completed checklist hidden after dismissal', async () => {
    window.localStorage.setItem(`setup-checklist-dismissed-v2:${workspaceId}`, '1')
    renderChecklist()

    expect(screen.queryByTestId('setup-checklist')).not.toBeInTheDocument()
    await waitFor(() => expect(getWorkspaceClients).toHaveBeenCalled())
    await waitFor(() => expect(screen.queryByRole('status')).not.toBeInTheDocument())
    expect(screen.queryByTestId('setup-checklist')).not.toBeInTheDocument()
  })

  it('renders nothing for someone who cannot manage the workspace', () => {
    renderChecklist(false)

    expect(screen.queryByTestId('setup-checklist')).not.toBeInTheDocument()
    expect(getWorkspaceClients).not.toHaveBeenCalled()
  })
})
