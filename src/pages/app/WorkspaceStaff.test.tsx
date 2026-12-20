import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, useLocation, useNavigate } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import WorkspaceStaff from '@/pages/app/WorkspaceStaff'
import { useAuth } from '@/contexts/AuthContext'
import { getWorkspaceClients } from '@/services/clients'
import { getWorkspaceCampaignOverview, getWorkspaceMailboxes } from '@/services/workspaceCampaigns'
import { getWorkspaceGmailConnection } from '@/services/workspaceGmail'
import { listWorkspaceOnboarding } from '@/services/workspaceOnboarding'
import { getWorkspaceOwnDomain } from '@/services/workspaceOwnDomain'
import {
  createWorkspaceStaffTemporaryPassword,
  inviteWorkspaceStaff,
  listWorkspaceStaff,
  mutateWorkspaceStaff,
  resetWorkspaceStaffTemporaryPassword,
  retryWorkspaceStaffTemporaryPassword,
  removeMemberAvatar,
  removeWorkspaceLogo,
  uploadMemberAvatar,
  updateWorkspaceBookingLink,
  updateWorkspaceClientBranding,
  updateWorkspaceLogo,
  updateWorkspaceName,
  updateWorkspaceStaffRole,
  type WorkspaceStaffMember,
  type WorkspaceStaffView,
  getWorkspaceSubscriptionOverview,
  getWorkspaceAiKeys,
  grantWorkspaceCredits,
  setWorkspaceAiKey,
  testWorkspaceAiKey,
} from '@/services/workspaceStaff'

const { toastError, toastSuccess } = vi.hoisted(() => ({
  toastError: vi.fn(),
  toastSuccess: vi.fn(),
}))

// The Gmail notices read their own data and have their own tests.
vi.mock('@/components/workspace/WorkspaceGmailNotices', () => ({ GmailReconnectBanner: () => null, GmailSenderHint: () => null }))
vi.mock('sonner', () => ({ toast: { error: toastError, success: toastSuccess, warning: vi.fn() } }))
vi.mock('@/contexts/AuthContext', () => ({ useAuth: vi.fn() }))
vi.mock('@/components/admin/WorkspaceSwitcher', () => ({
  WorkspaceSwitcher: () => <div>Workspace switcher</div>,
}))
// The setup-progress line in the header reads the same sources the clients
// page checklist does. None of them matter to these tests beyond answering;
// their answers are primed in beforeEach, since clearAllMocks empties them.
vi.mock('@/services/clients', () => ({ getWorkspaceClients: vi.fn() }))
vi.mock('@/services/workspaceCampaigns', () => ({
  getWorkspaceCampaignOverview: vi.fn(),
  getWorkspaceMailboxes: vi.fn(),
}))
vi.mock('@/services/workspaceOnboarding', () => ({ listWorkspaceOnboarding: vi.fn() }))
// The AI models card has its own data and is not under test here.
vi.mock('@/components/workspace/WorkspaceAiModelsCard', () => ({ WorkspaceAiModelsCard: () => null }))
// The Gmail sender card has its own data and its own tests.
vi.mock('@/components/workspace/WorkspaceGmailCard', () => ({ WorkspaceGmailCard: () => null }))
vi.mock('@/components/workspace/WorkspaceOwnDomainCard', () => ({ WorkspaceOwnDomainCard: () => null }))
// The setup badge reads both; left unmocked they would reach for the network.
vi.mock('@/services/workspaceGmail', () => ({
  getWorkspaceGmailConnection: vi.fn(),
  workspaceGmailQueryKey: (id: string) => ['workspace-gmail-connection', id],
}))
vi.mock('@/services/workspaceOwnDomain', () => ({
  getWorkspaceOwnDomain: vi.fn(),
  workspaceOwnDomainQueryKey: (id: string) => ['workspace-own-domain', id],
}))
vi.mock('@/services/workspaceStaff', () => ({
  createWorkspaceStaffTemporaryPassword: vi.fn(),
  getWorkspaceAiKeys: vi.fn(),
  setWorkspaceAiKey: vi.fn(),
  setWorkspaceAiProvider: vi.fn(),
  clearWorkspaceAiKey: vi.fn(),
  testWorkspaceAiKey: vi.fn(),
  getWorkspaceSubscriptionOverview: vi.fn(),
  grantWorkspaceCredits: vi.fn(),
  inviteWorkspaceStaff: vi.fn(),
  listWorkspaceStaff: vi.fn(),
  mutateWorkspaceStaff: vi.fn(),
  resetWorkspaceStaffTemporaryPassword: vi.fn(),
  retryWorkspaceStaffTemporaryPassword: vi.fn(),
  removeMemberAvatar: vi.fn(),
  removeWorkspaceLogo: vi.fn(),
  uploadMemberAvatar: vi.fn(),
  updateWorkspaceBookingLink: vi.fn().mockResolvedValue(undefined),
  updateWorkspaceClientBranding: vi.fn(),
  updateWorkspaceLogo: vi.fn(),
  updateWorkspaceName: vi.fn(),
  updateWorkspaceStaffRole: vi.fn(),
}))

const mockedUseAuth = vi.mocked(useAuth)
const mockedCreatePassword = vi.mocked(createWorkspaceStaffTemporaryPassword)
const mockedInvite = vi.mocked(inviteWorkspaceStaff)
const mockedList = vi.mocked(listWorkspaceStaff)
const mockedMutate = vi.mocked(mutateWorkspaceStaff)
const mockedResetPassword = vi.mocked(resetWorkspaceStaffTemporaryPassword)
const mockedRetryPassword = vi.mocked(retryWorkspaceStaffTemporaryPassword)
const mockedRemoveAvatar = vi.mocked(removeMemberAvatar)
const mockedRemoveLogo = vi.mocked(removeWorkspaceLogo)
const mockedUploadAvatar = vi.mocked(uploadMemberAvatar)
const mockedUpdateClientBrand = vi.mocked(updateWorkspaceClientBranding)
const mockedUpdateLogo = vi.mocked(updateWorkspaceLogo)
const mockedUpdateWorkspaceName = vi.mocked(updateWorkspaceName)
const mockedUpdateRole = vi.mocked(updateWorkspaceStaffRole)

const workspaceId = '11111111-1111-4111-8111-111111111111'
const otherWorkspaceId = '22222222-2222-4222-8222-222222222222'
const userId = '33333333-3333-4333-8333-333333333333'
const ownerId = '44444444-4444-4444-8444-444444444444'
const adminId = '55555555-5555-4555-8555-555555555555'
const invitedAt = '2026-07-22T00:00:00.000Z'
const temporaryPassword = `Tmp-Aa2-${'b'.repeat(20)}`

const owner: WorkspaceStaffMember = {
  id: ownerId,
  email: 'owner@example.com',
  full_name: 'Workspace Owner',
  role: 'owner',
  status: 'active',
  setup_method: 'admin_temporary_password',
  invited_at: invitedAt,
  invite_expires_at: null,
  accepted_at: '2026-07-22T00:10:00.000Z',
  suspended_at: null,
  pending_review: false,
  allowed_actions: [],
}

const admin: WorkspaceStaffMember = {
  id: adminId,
  email: 'admin@example.com',
  full_name: 'Agency Admin',
  role: 'admin',
  status: 'active',
  setup_method: 'email_invite',
  invited_at: invitedAt,
  invite_expires_at: null,
  accepted_at: '2026-07-22T00:20:00.000Z',
  suspended_at: null,
  pending_review: false,
  allowed_actions: ['reset_password', 'update_role', 'transfer_owner', 'suspend', 'revoke'],
}

const ownerView: WorkspaceStaffView = {
  workspace: {
    id: workspaceId,
    name: 'Acme Workspace',
    updated_at: '2026-07-22T00:25:00.000Z',
    status: 'active',
    is_default: false,
    logo_path: null,
    logo_updated_at: null,
    client_brand_name: 'Acme Agency',
    client_brand_primary_color: '#0D1B2A',
    client_brand_accent_color: '#C7794F',
    booking_embed_url: null,
    client_brand_updated_at: '2026-07-22T00:30:00.000Z',
    client_contact_email: null,
  },
  capabilities: {
    read_only: false,
    invite_roles: ['admin', 'member'],
    can_generate_password: true,
    can_manage_branding: true,
    can_manage_client_branding: true,
    can_manage_workspace_name: true,
    can_update_roles: true,
    can_transfer_owner: true,
  },
  members: [owner, admin],
}

const refreshAccount = vi.fn()
const refreshSession = vi.fn()
const signOut = vi.fn()

const mediumDate = (value: string) => new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(new Date(value))

/**
 * Row actions other than the role live behind a per-row menu now. Radix opens
 * it from the keyboard in jsdom, where pointer events do not exist.
 */
function openRowMenu(email: string) {
  const trigger = screen.getByRole('button', { name: `More actions for ${email}` })
  trigger.focus()
  fireEvent.keyDown(trigger, { key: 'Enter', code: 'Enter' })
}

const LocationProbe = () => {
  const location = useLocation()
  const navigate = useNavigate()
  return (
    <>
      <span data-testid="location-search">{location.search}</span>
      <button type="button" onClick={() => navigate(-1)}>Browser back</button>
    </>
  )
}

function renderPage(platformWorkspaceId?: string, suffix = '') {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  })
  render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter
        initialEntries={[
          platformWorkspaceId
            ? `/app/workspaces/${platformWorkspaceId}/settings${suffix}`
            : `/app/settings${suffix}`,
        ]}
        future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
      >
        <WorkspaceStaff platformWorkspaceId={platformWorkspaceId} />
        <LocationProbe />
      </MemoryRouter>
    </QueryClientProvider>,
  )
  return queryClient
}

/** Opens a settings section from the menu, the way a person would. */
async function openSection(name: RegExp) {
  const navigation = await screen.findByRole('navigation', { name: 'Settings sections' })
  fireEvent.click(within(navigation).getByRole('link', { name }))
}

const pageLoaded = () => screen.findByTestId('workspace-settings-page')

/** Opens the review from the save bar and confirms it, the way a person would. */
async function reviewAndSave() {
  fireEvent.click(within(await screen.findByRole('region', { name: 'Unsaved changes' })).getByRole('button', { name: 'Review changes' }))
  const dialog = await screen.findByRole('dialog', { name: 'Review changes' })
  fireEvent.click(within(dialog).getByRole('button', { name: 'Save changes' }))
  return dialog
}

describe('WorkspaceStaff', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(getWorkspaceAiKeys).mockResolvedValue({
      anthropic: { configured: false, last_four: null, updated_at: null },
    })
    vi.mocked(getWorkspaceSubscriptionOverview).mockResolvedValue({
      plan_key: 'founding_member',
      billing_status: 'trialing',
      trial_ends_at: '2099-01-01T00:00:00Z',
      base_price_cents: 3900,
      per_client_price_cents: 3900,
      included_active_clients: 1,
      monthly_credit_allowance: 25,
      enforcement_enabled: false,
      balance: 10,
      expiring_credits: 0,
      next_expiry_at: null,
      usage_this_month: {},
      prices: {},
      recent_activity: [],
    } as never)
    vi.mocked(grantWorkspaceCredits).mockResolvedValue({ granted: 100, balance: 110 })
    vi.mocked(getWorkspaceClients).mockResolvedValue([])
    vi.mocked(getWorkspaceCampaignOverview).mockResolvedValue({
      integration: { connected: true, status: 'connected', provider: 'instantly', provider_workspace_name: 'Acme Sending', active_account_count: 3, can_manage: true },
      can_manage_campaigns: true,
      campaigns: [],
      provider_campaigns: [],
      provider_campaigns_error: null,
    } as never)
    vi.mocked(getWorkspaceMailboxes).mockResolvedValue({
      connected: true,
      provider_workspace_name: 'Acme Sending',
      accounts: [],
      last_synced_at: null,
      analytics_errors: [],
    })
    vi.mocked(listWorkspaceOnboarding).mockResolvedValue({ templates: [] } as never)
    vi.mocked(getWorkspaceOwnDomain).mockResolvedValue({ can_manage: true, platform_host: 'getonapod.com', cname_target: null, domains: [] })
    vi.mocked(getWorkspaceGmailConnection).mockResolvedValue({ available: false, can_manage: false, connected: false, status: null } as never)
    refreshAccount.mockResolvedValue(true)
    refreshSession.mockResolvedValue(true)
    signOut.mockResolvedValue(undefined)
    mockedUseAuth.mockReturnValue({
      user: { id: userId, email: 'owner@example.com', user_metadata: { full_name: 'Workspace Owner' } },
      workspace: {
        id: workspaceId,
        name: 'Acme Workspace',
        slug: 'acme-workspace',
        status: 'active',
        is_default: false,
      },
      membership: { id: ownerId, full_name: 'Workspace Owner', role: 'owner' },
      refreshAccount,
      refreshSession,
      signOut,
    } as never)
    mockedList.mockResolvedValue(ownerView)
    mockedInvite.mockResolvedValue({
      ...admin,
      role: 'member',
      status: 'invited',
      accepted_at: null,
      invite_expires_at: '2026-07-29T00:00:00.000Z',
      allowed_actions: ['revoke'],
    })
    const passwordMember: WorkspaceStaffMember = {
      ...admin,
      setup_method: 'admin_temporary_password',
      status: 'invited',
      accepted_at: null,
      invite_expires_at: '2026-07-29T00:00:00.000Z',
      allowed_actions: [],
    }
    mockedCreatePassword.mockResolvedValue({
      member: passwordMember,
      email: passwordMember.email,
      temporary_password: temporaryPassword,
    })
    mockedRetryPassword.mockResolvedValue({
      member: passwordMember,
      email: passwordMember.email,
      temporary_password: temporaryPassword,
    })
    mockedResetPassword.mockResolvedValue({
      member: passwordMember,
      email: passwordMember.email,
      temporary_password: temporaryPassword,
    })
    mockedUpdateLogo.mockResolvedValue({
      id: workspaceId,
      logo_path: `${workspaceId}/66666666-6666-4666-8666-666666666666.png`,
      logo_updated_at: '2026-07-22T01:00:00.000Z',
    })
    mockedRemoveLogo.mockResolvedValue({ id: workspaceId, logo_path: null, logo_updated_at: null })
    mockedUploadAvatar.mockResolvedValue({
      avatar_path: `${workspaceId}/${userId}/77777777-7777-4777-8777-777777777777.png`,
      avatar_updated_at: '2026-08-05T20:00:00.000Z',
    })
    mockedRemoveAvatar.mockResolvedValue({ avatar_path: null, avatar_updated_at: null })
    mockedUpdateClientBrand.mockResolvedValue({
      id: workspaceId,
      client_brand_name: 'Northstar Advisory',
      client_brand_primary_color: '#16324F',
      client_brand_accent_color: '#E07A5F',
      client_brand_updated_at: '2026-07-22T01:05:00.000Z',
      client_contact_email: null,
    })
    mockedUpdateWorkspaceName.mockResolvedValue({
      id: workspaceId,
      name: 'Northstar Workspace',
      updated_at: '2026-07-22T01:04:00.000Z',
    })
    mockedMutate.mockResolvedValue({ ...admin, role: 'owner', allowed_actions: [] })
    mockedUpdateRole.mockResolvedValue({ ...admin, role: 'member' })
  })

  it('opens the section a link from another page names, and focuses its field', async () => {
    const scrollIntoView = vi.fn()
    Element.prototype.scrollIntoView = scrollIntoView
    renderPage(undefined, '#client-contact-email')

    const field = await screen.findByLabelText('Reply-to email')
    await waitFor(() => expect(field).toHaveFocus())
    expect(scrollIntoView).toHaveBeenCalledWith({ block: 'center' })
    // The menu marks the section the link landed in.
    const settingsNavigation = screen.getByRole('navigation', { name: 'Settings sections' })
    expect(within(settingsNavigation).getByRole('link', { name: /Email & booking/ })).toHaveAttribute('aria-current', 'page')
  })

  // Sections have been split since some links were written.
  it.each([
    ['?section=branding#own-domain', /Custom domain/],
    ['#ai-keys', /AI models/],
    ['#workspace-access', /Team & access/],
    ['#client-branding', /Client branding/],
  ] as const)('still lands an older link (%s) in the section that holds it now', async (suffix, section) => {
    Element.prototype.scrollIntoView = vi.fn()
    renderPage(undefined, suffix)
    await pageLoaded()
    const settingsNavigation = screen.getByRole('navigation', { name: 'Settings sections' })
    expect(within(settingsNavigation).getByRole('link', { name: section })).toHaveAttribute('aria-current', 'page')
  })

  it('says where replies go while the reply-to email is empty and offers the owner address', async () => {
    renderPage(undefined, '?section=email')

    const field = await screen.findByLabelText('Reply-to email')
    expect(screen.getByText('Not set, so replies go to the workspace owner, owner@example.com.')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Use owner@example.com' }))
    expect(field).toHaveValue('owner@example.com')
    expect(screen.getByText('Client replies go here.')).toBeInTheDocument()
    // A draft, not a save.
    expect(mockedUpdateClientBrand).not.toHaveBeenCalled()
    expect(screen.getByRole('region', { name: 'Unsaved changes' })).toHaveTextContent('1 unsaved change')
  })

  // 1Password offered a login for "Agency name shown to clients".
  it('keeps password managers off the fields that are not credentials', async () => {
    renderPage(undefined, '?section=general')
    await pageLoaded()
    const check = (label: string) => {
      const field = screen.getByLabelText(label)
      expect(field).toHaveAttribute('autocomplete', 'off')
      expect(field).toHaveAttribute('data-1p-ignore', 'true')
      expect(field).toHaveAttribute('data-lpignore', 'true')
    }
    check('Workspace name')
    await openSection(/Client branding/)
    check('Agency name')
    await openSection(/Email & booking/)
    check('Booking link or embed code')
    await openSection(/AI models/)
    await screen.findByLabelText('Claude API key')
    check('Claude API key')
  })

  it('hides an API key as it is typed', async () => {
    renderPage(undefined, '?section=ai')

    const field = await screen.findByLabelText('Claude API key')
    expect(field).toHaveAttribute('type', 'password')
    expect(field).toHaveAttribute('autocomplete', 'off')
  })

  describe('AI keys', () => {
    const savedAnthropic = () => vi.mocked(getWorkspaceAiKeys).mockResolvedValue({
      anthropic: { configured: true, last_four: '4f2a', updated_at: '2026-10-01T00:00:00Z' },
    })

    it('shows a saved key masked, with Test, Replace and Remove key instead of an empty box', async () => {
      savedAnthropic()
      renderPage(undefined, '?section=ai')

      expect(await screen.findByLabelText('Saved Claude key')).toHaveTextContent('sk-ant-…4f2a')
      expect(screen.queryByLabelText('Claude API key')).not.toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Test' })).toBeEnabled()

      fireEvent.click(screen.getByRole('button', { name: 'Replace' }))
      expect(screen.getByLabelText('Claude API key')).toHaveAttribute('type', 'password')
      fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
      expect(screen.getByLabelText('Saved Claude key')).toBeInTheDocument()

      fireEvent.click(screen.getByRole('button', { name: 'Remove key' }))
      expect(await screen.findByRole('alertdialog', { name: 'Remove the Claude key?' })).toBeInTheDocument()
    })

    it.each([
      ['valid', 'Key works'],
      ['invalid', 'The provider rejected this key.'],
      // An outage says nothing about the key; calling it invalid would
      // invite deleting a key that works.
      ['unreachable', 'The provider did not answer.'],
    ] as const)('says what a test of the saved key found: %s', async (result, copy) => {
      savedAnthropic()
      vi.mocked(testWorkspaceAiKey).mockResolvedValue(result)
      renderPage(undefined, '?section=ai')

      fireEvent.click(await screen.findByRole('button', { name: 'Test' }))
      expect(await screen.findByText(new RegExp(`^${copy.replace(/[.]/gu, '\\.')}`))).toBeInTheDocument()
      expect(testWorkspaceAiKey).toHaveBeenCalledWith(workspaceId, 'anthropic')
    })

    it('says plainly when the server cannot test keys yet', async () => {
      savedAnthropic()
      vi.mocked(testWorkspaceAiKey).mockRejectedValue(Object.assign(new Error('Unknown workspace user action'), { code: 'INVALID_ACTION' }))
      renderPage(undefined, '?section=ai')

      fireEvent.click(await screen.findByRole('button', { name: 'Test' }))
      expect(await screen.findByText('Testing a saved key is not available yet.')).toBeInTheDocument()
    })

    it('says what the provider powers, without legacy credit estimates', async () => {
      renderPage(undefined, '?section=ai')
      expect(await screen.findByText('Powers research, pitches and inbox replies. Usage bills to your provider account.')).toBeInTheDocument()
      expect(screen.queryByText(/platform credits on/)).not.toBeInTheDocument()
    })

    it('offers Claude and OpenAI and nothing else', async () => {
      renderPage(undefined, '?section=ai')
      await screen.findByLabelText('Claude API key')
      expect(screen.getByRole('button', { name: 'Claude' })).toHaveAttribute('aria-pressed', 'true')
      expect(screen.getByRole('button', { name: 'OpenAI' })).toHaveAttribute('aria-pressed', 'false')
      for (const provider of ['Podscan', 'Blitz', 'Winnr']) {
        expect(screen.queryByLabelText(`${provider} API key`)).not.toBeInTheDocument()
      }
    })

    it('does not show an empty key form when the provider cannot be loaded', async () => {
      vi.mocked(getWorkspaceAiKeys).mockRejectedValue(new Error('offline'))
      renderPage(undefined, '?section=ai')
      expect(await screen.findByText(/couldn't load your AI provider/)).toBeInTheDocument()
      expect(screen.queryByLabelText('Claude API key')).not.toBeInTheDocument()
      savedAnthropic()
      fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
      expect(await screen.findByLabelText('Saved Claude key')).toBeInTheDocument()
    })

    it('saves a new key with an explicit save, then shows it masked', async () => {
      vi.mocked(setWorkspaceAiKey).mockResolvedValue(undefined)
      renderPage(undefined, '?section=ai')

      fireEvent.change(await screen.findByLabelText('Claude API key'), { target: { value: ' sk-ant-api03-new-key-0000 ' } })
      savedAnthropic()
      fireEvent.click(screen.getByRole('button', { name: 'Save and use Claude' }))
      await waitFor(() => expect(setWorkspaceAiKey).toHaveBeenCalledWith(workspaceId, 'anthropic', 'sk-ant-api03-new-key-0000'))
      expect(await screen.findByLabelText('Saved Claude key')).toBeInTheDocument()
    })
  })

  it('holds a pasted scheduler link as a draft, then saves it from the review', async () => {
    renderPage(undefined, '?section=email')

    const field = await screen.findByLabelText('Booking link or embed code')
    fireEvent.change(field, { target: { value: 'https://calendly.com/agency/intro' } })
    fireEvent.blur(field)
    expect(screen.getByText('Calendly link detected. It loads inline on prospect dashboards.')).toBeInTheDocument()
    // Nothing is written while typing or on leaving the field.
    expect(updateWorkspaceBookingLink).not.toHaveBeenCalled()

    const dialog = await reviewAndSave()
    expect(within(dialog).getByText('Booking link')).toBeInTheDocument()
    await waitFor(() => expect(vi.mocked(updateWorkspaceBookingLink)).toHaveBeenCalledWith(
      workspaceId,
      'https://calendly.com/agency/intro',
    ))
    await waitFor(() => expect(toastSuccess).toHaveBeenCalledWith('1 change saved.', expect.anything()))
    // The booking link is not on the brand record, and not drawn by the shell.
    expect(mockedUpdateClientBrand).not.toHaveBeenCalled()
    expect(refreshAccount).not.toHaveBeenCalled()
  })

  it('takes the link out of the embed block a scheduler puts on the clipboard', async () => {
    renderPage(undefined, '?section=email')

    const field = await screen.findByLabelText('Booking link or embed code')
    fireEvent.change(field, {
      target: {
        value: '<script>Cal("init", "30min", {origin:"https://app.cal.com"});'
          + ' Cal.ns["30min"]("inline", { calLink: "agency/30min" });</script>',
      },
    })
    const dialog = await reviewAndSave()
    // The review shows the link that will be saved, not the script.
    expect(within(dialog).getByText('https://cal.com/agency/30min')).toBeInTheDocument()
    await waitFor(() => expect(vi.mocked(updateWorkspaceBookingLink)).toHaveBeenCalledWith(
      workspaceId,
      'https://cal.com/agency/30min',
    ))
  })

  it('refuses a paste with no link in it, under the field and in the review, without saving', async () => {
    renderPage(undefined, '?section=email')

    const field = await screen.findByLabelText('Booking link or embed code')
    fireEvent.change(field, { target: { value: 'not a link at all' } })

    expect(await screen.findByRole('alert')).toHaveTextContent('No booking link found in that.')
    expect(field).toHaveAttribute('aria-invalid', 'true')
    fireEvent.click(screen.getByRole('button', { name: 'Review changes' }))
    const dialog = await screen.findByRole('dialog', { name: 'Review changes' })
    expect(within(dialog).getByText('Fix this before saving')).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: 'Save changes' })).toBeDisabled()
    // The review leads back to the field that stops it.
    fireEvent.click(within(dialog).getByRole('button', { name: 'Go to field' }))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Review changes' })).not.toBeInTheDocument())
    expect(updateWorkspaceBookingLink).not.toHaveBeenCalled()
  })

  it('says a link it cannot frame will open in a new tab instead of refusing it', async () => {
    renderPage(undefined, '?section=email')

    const field = await screen.findByLabelText('Booking link or embed code')
    fireEvent.change(field, { target: { value: 'https://book.example.com/agency' } })

    expect(screen.getByText('Link detected. It opens in a new tab from prospect dashboards.')).toBeInTheDocument()
  })

  it('puts the settings menu in the sidebar, in four groups, and shows one section at a time', async () => {
    renderPage()
    await pageLoaded()

    expect(screen.getByTestId('workspace-settings-page')).toHaveClass('min-w-0', 'max-w-full')
    // The app's page list gives way to the settings menu while Settings is open.
    expect(screen.queryByRole('navigation', { name: 'Workspace navigation' })).not.toBeInTheDocument()
    const settingsNavigation = screen.getByRole('navigation', { name: 'Settings sections' })
    for (const group of ['Workspace', 'Client experience', 'Connections', 'Personal']) {
      expect(within(settingsNavigation).getByText(group)).toBeInTheDocument()
    }
    expect(within(settingsNavigation).getAllByRole('link').map((link) => link.textContent)).toEqual([
      'General', 'Team & access', 'Billing', 'Client branding', 'Email & booking', 'Custom domain', 'Integrations', 'AI models', 'My profile',
    ])
    expect(within(settingsNavigation).getByRole('link', { name: /Integrations/ })).toHaveAttribute('href', '/app/settings?section=integrations')
    expect(screen.getByRole('link', { name: /Back to workspace/ })).toHaveAttribute('href', '/app/clients')
    // The first section opens on its own; the rest are not in the page.
    expect(within(settingsNavigation).getByRole('link', { name: /General/ })).toHaveAttribute('aria-current', 'page')
    expect(screen.getByRole('heading', { name: 'General', level: 1 })).toBeInTheDocument()
    expect(screen.getByLabelText('Workspace name')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Reorder sidebar' })).not.toBeInTheDocument()
    // Nothing is unsaved, so there is no save bar.
    expect(screen.queryByRole('region', { name: 'Unsaved changes' })).not.toBeInTheDocument()
  })

  it('finds a setting from the search and opens the section that holds it', async () => {
    Element.prototype.scrollIntoView = vi.fn()
    renderPage()
    await pageLoaded()

    fireEvent.keyDown(window, { key: '/' })
    const search = await screen.findByRole('dialog', { name: 'Search settings' })
    fireEvent.change(within(search).getByRole('combobox'), { target: { value: 'reply' } })
    fireEvent.click(await within(search).findByRole('option', { name: /Reply-to email/ }))

    expect(await screen.findByRole('heading', { name: 'Email & booking', level: 1 })).toBeInTheDocument()
    await waitFor(() => expect(screen.getByLabelText('Reply-to email')).toHaveFocus())
  })

  it('renders the owner roster and only server-authorized controls for the signed-in workspace', async () => {
    renderPage(undefined, '?section=team')

    expect(await screen.findByText('Agency Admin')).toBeInTheDocument()
    expect(screen.getByText('2 people can sign in to this workspace')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Invite teammate' })).toBeEnabled()
    const list = screen.getByRole('list', { name: 'Team members' })
    const adminRow = within(list).getByText('Agency Admin').closest('li') as HTMLElement
    expect(within(adminRow).getByText('admin@example.com')).toBeInTheDocument()
    expect(within(adminRow).getByText(/^Joined /)).toBeInTheDocument()
    expect(within(adminRow).getByText('A')).toBeInTheDocument()
    expect(within(adminRow).getByRole('combobox', { name: 'Change role for admin@example.com' })).toBeEnabled()
    const ownerRow = within(list).getByText('Workspace Owner').closest('li') as HTMLElement
    expect(within(ownerRow).getByText('owner')).toBeInTheDocument()
    expect(within(ownerRow).queryByRole('button', { name: /More actions/ })).not.toBeInTheDocument()
    expect(screen.queryByText('Protected owner')).not.toBeInTheDocument()
    // One line beside the list; what each role may do is behind its ⓘ.
    expect(screen.getByText('Owners and admins manage the workspace; members work on clients.')).toBeInTheDocument()
    expect(screen.queryByText(/Cannot see Settings, Billing or the team list\./)).not.toBeInTheDocument()
    fireEvent.focus(screen.getByRole('button', { name: 'More about what each role can do' }))
    expect((await screen.findAllByText(/Cannot see Settings, Billing or the team list\./)).length).toBeGreaterThan(0)
    fireEvent.blur(screen.getByRole('button', { name: 'More about what each role can do' }))

    // Everything but the role sits behind the row menu, grouped by what it does.
    openRowMenu('admin@example.com')
    expect(await screen.findByRole('menuitem', { name: 'Suspend' })).toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: 'Reset password' })).toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: /make owner/i })).toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: /remove/i })).toHaveClass('text-destructive')
    expect(mockedList).toHaveBeenCalledWith(workspaceId)
  })

  it('keeps closing the workspace under General, out of the menu', async () => {
    renderPage(undefined, '?section=general')
    await pageLoaded()
    expect(screen.getByRole('heading', { name: 'Danger zone' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Close workspace' })).toBeInTheDocument()
    expect(within(screen.getByRole('navigation', { name: 'Settings sections' })).queryByRole('link', { name: /Danger zone/ })).not.toBeInTheDocument()
  })

  it('says how far setup has come, and shows the sending platform as one compact card', async () => {
    vi.mocked(getWorkspaceCampaignOverview).mockResolvedValue({
      integration: { connected: true, status: 'connected', provider: 'instantly', provider_workspace_name: 'Acme Sending', active_account_count: 3, can_manage: true, last_verified_at: new Date(Date.now() - 5 * 60_000).toISOString() },
      can_manage_campaigns: true,
      campaigns: [],
      provider_campaigns: [{ id: 'c1', mapped_client_id: null }, { id: 'c2', mapped_client_id: 'client-1' }, { id: 'c3', mapped_client_id: null }],
      provider_campaigns_error: null,
    } as never)
    renderPage(undefined, '?section=integrations')
    await pageLoaded()

    const card = await screen.findByTestId('instantly-connection-card')
    await waitFor(() => expect(card).toHaveTextContent('3 sending accounts · 3 campaigns'))
    // The connection in numbers: accounts, campaigns, linked and not.
    expect(within(card).getByText('Sending accounts').nextElementSibling).toHaveTextContent('3')
    expect(within(card).getByText('Linked to a client').nextElementSibling).toHaveTextContent('1')
    expect(within(card).getByText('Not linked').nextElementSibling).toHaveTextContent('2')
    // And the menu carries the count that needs somebody.
    const integrationsLink = within(screen.getByRole('navigation', { name: 'Settings sections' })).getByRole('link', { name: /Integrations/ })
    expect(within(integrationsLink).getByTitle('2 campaigns not linked to a client')).toBeInTheDocument()
    expect(card).toHaveTextContent('Instantly')
    expect(card).toHaveTextContent('Connected')
    expect(card).toHaveTextContent('Synced 5 minutes ago')
    expect(within(card).getByRole('button', { name: 'Sync now' })).toBeInTheDocument()
    expect(within(card).getByText("2 campaigns aren't linked to a client yet.")).toBeInTheDocument()
    // Linking opens here, without leaving Settings.
    fireEvent.click(within(card).getByRole('button', { name: 'Link campaigns' }))
    expect(await screen.findByRole('dialog')).toBeInTheDocument()
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })
    expect(within(card).getByRole('button', { name: 'Manage connection' })).toBeInTheDocument()
    // Instantly connected and credits in hand, but no client, no linked
    // mailbox and no reply-to address: two of five. It opens what is left,
    // each linking to where it is finished.
    fireEvent.click(await screen.findByRole('button', { name: /Setup: 2 of 5 required steps done/ }))
    expect(await screen.findByText('Still to do')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Set the email clients reply to' })).toHaveAttribute('href', '/app/settings#client-contact-email')
    expect(screen.getByRole('link', { name: 'Add your first client' })).toHaveAttribute('href', '/app/clients')
    expect(screen.queryByText('Workspace active')).not.toBeInTheDocument()
  })

  it('hides the unlinked-campaigns notice when every campaign has a client', async () => {
    vi.mocked(getWorkspaceCampaignOverview).mockResolvedValue({
      integration: { connected: true, status: 'connected', provider: 'instantly', provider_workspace_name: 'Acme Sending', active_account_count: 3, can_manage: true },
      can_manage_campaigns: true,
      campaigns: [],
      provider_campaigns: [{ id: 'c2', mapped_client_id: 'client-1' }],
      provider_campaigns_error: null,
    } as never)
    renderPage(undefined, '?section=integrations')
    const card = await screen.findByTestId('instantly-connection-card')
    await waitFor(() => expect(card).toHaveTextContent('1 campaign'))
    expect(within(card).queryByText(/linked to a client yet/)).not.toBeInTheDocument()
    expect(within(card).queryByRole('button', { name: 'Link campaigns' })).not.toBeInTheDocument()
    const integrationsLink = within(screen.getByRole('navigation', { name: 'Settings sections' })).getByRole('link', { name: /Integrations/ })
    expect(within(integrationsLink).queryByTitle(/not linked to a client/)).not.toBeInTheDocument()
  })

  it('switches sections from the menu, puts the section in the address, and goes back with the browser', async () => {
    renderPage(undefined, '?section=general')
    await pageLoaded()
    expect(screen.getByLabelText('Workspace name')).toBeInTheDocument()

    const settingsNavigation = screen.getByRole('navigation', { name: 'Settings sections' })
    const branding = within(settingsNavigation).getByRole('link', { name: /Client branding/ })
    fireEvent.click(branding)

    expect(await screen.findByRole('heading', { name: 'Client branding', level: 1 })).toBeInTheDocument()
    expect(branding).toHaveAttribute('aria-current', 'page')
    expect(screen.getByTestId('location-search')).toHaveTextContent('?section=branding')
    expect(screen.queryByLabelText('Workspace name')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Browser back' }))
    expect(await screen.findByLabelText('Workspace name')).toBeInTheDocument()
    expect(screen.getByTestId('location-search')).toHaveTextContent('?section=general')
  })

  it('hides the setup badge once every required step is done', async () => {
    mockedList.mockResolvedValue({
      ...ownerView,
      workspace: { ...ownerView.workspace, client_contact_email: 'hello@northstar.test' },
    })
    vi.mocked(getWorkspaceClients).mockResolvedValue([{ id: 'client-1' }] as never)
    vi.mocked(getWorkspaceMailboxes).mockResolvedValue({
      connected: true,
      provider_workspace_name: 'Acme Sending',
      accounts: [{ campaigns: [{ id: 'campaign-1' }] }],
      last_synced_at: null,
      analytics_errors: [],
    } as never)
    renderPage()
    await pageLoaded()

    await waitFor(() => expect(getWorkspaceMailboxes).toHaveBeenCalled())
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(screen.queryByRole('button', { name: /Setup:/ })).not.toBeInTheDocument()
  })

  it('shows the plan in its own billing section', async () => {
    renderPage(undefined, '?section=billing')

    const billing = await screen.findByRole('region', { name: 'Billing' })
    expect(await within(billing).findByText('Founding member')).toBeInTheDocument()
    expect(within(billing).getByText('Trial')).toBeInTheDocument()
    expect(within(billing).getByText('Unlimited clients and team members')).toBeInTheDocument()
    expect(within(billing).getByRole('link', { name: 'Manage billing' })).toHaveAttribute('href', '/app/settings/billing')
  })

  it('lists the team as rows that wrap, with every action in view', async () => {
    renderPage(undefined, '?section=team')
    const list = await screen.findByRole('list', { name: 'Team members' })
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
    const admin = within(list).getByText('Agency Admin').closest('li') as HTMLElement
    expect(admin).toHaveClass('flex-wrap')
    expect(within(admin).getByRole('combobox', { name: 'Change role for admin@example.com' })).toBeEnabled()
    expect(within(admin).getByRole('button', { name: 'More actions for admin@example.com' })).toBeEnabled()
    // The owner cannot be removed from here, by themselves or anyone.
    const owner = within(list).getByText('Workspace Owner').closest('li') as HTMLElement
    expect(within(owner).queryByRole('button', { name: /More actions/ })).not.toBeInTheDocument()
  })

  it('offers to resend an invite that is still being set up', async () => {
    mockedList.mockResolvedValue({
      ...ownerView,
      members: [...ownerView.members, {
        ...admin,
        id: '99999999-9999-4999-8999-999999999999',
        email: 'new@example.com',
        full_name: null,
        role: 'member',
        status: 'provisioning',
        accepted_at: null,
        allowed_actions: ['retry_invite', 'revoke'],
      }],
    })
    renderPage(undefined, '?section=team')
    await screen.findByText('Agency Admin')

    expect(screen.getByText('2 people can sign in to this workspace · 1 invite pending')).toBeInTheDocument()
    openRowMenu('new@example.com')
    expect(await screen.findByRole('menuitem', { name: 'Resend invite' })).toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: /Remove/ })).toBeInTheDocument()
  })

  it('marks an expired invite and puts sending a new one in the open', async () => {
    const expired: WorkspaceStaffMember = {
      ...admin,
      id: '88888888-8888-4888-8888-888888888888',
      email: 'late@example.com',
      full_name: 'Late Invitee',
      role: 'member',
      status: 'invited',
      setup_method: 'email_invite',
      invited_at: '2026-07-01T00:00:00.000Z',
      invite_expires_at: '2026-07-08T00:00:00.000Z',
      accepted_at: null,
      allowed_actions: ['retry_invite', 'revoke'],
    }
    mockedList.mockResolvedValue({ ...ownerView, members: [owner, admin, expired] })
    mockedMutate.mockResolvedValue(undefined)
    renderPage(undefined, '?section=team')

    await screen.findByText('Late Invitee')
    expect(screen.getByText('Invite expired')).toBeInTheDocument()
    expect(screen.getByText(`Expired ${mediumDate(expired.invite_expires_at as string)}`)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Send a new invite' }))
    await waitFor(() => expect(mockedMutate).toHaveBeenCalledWith(workspaceId, expired.id, 'retry_invite'))
  })

  it('lets only the signed-in workspace owner launch their sidebar organizer', async () => {
    renderPage(undefined, '?section=profile')
    await pageLoaded()

    fireEvent.click(screen.getByRole('button', { name: 'Reorder sidebar' }))

    const navigation = screen.getByRole('navigation', { name: 'Workspace navigation' })
    expect(within(navigation).getByRole('button', { name: 'Done' })).toBeInTheDocument()
    // 13: University was added 2026-08-07, the Inbox retired 2026-10-26 and
    // Replies added 2026-11-23.
    expect(within(navigation).getAllByRole('button', { name: /^Drag /u })).toHaveLength(13)
  })

  it('saves the workspace name from the review, with the timestamp it was read at', async () => {
    renderPage(undefined, '?section=general')
    await pageLoaded()

    const name = screen.getByLabelText('Workspace name')
    fireEvent.change(name, { target: { value: '  Northstar Workspace ' } })
    fireEvent.blur(name)
    // Typing and leaving the field save nothing.
    expect(mockedUpdateWorkspaceName).not.toHaveBeenCalled()

    const dialog = await reviewAndSave()
    // Before and after, side by side.
    expect(within(dialog).getByText('Acme Workspace')).toBeInTheDocument()
    expect(within(dialog).getByText('Northstar Workspace')).toBeInTheDocument()
    await waitFor(() => expect(mockedUpdateWorkspaceName).toHaveBeenCalledWith(workspaceId, {
      name: 'Northstar Workspace',
      expected_updated_at: '2026-07-22T00:25:00.000Z',
    }))
    await waitFor(() => expect(toastSuccess).toHaveBeenCalledWith('1 change saved.', expect.anything()))
  })

  it('refuses an empty workspace name under the field, without saving', async () => {
    renderPage(undefined, '?section=general')
    await pageLoaded()

    fireEvent.change(screen.getByLabelText('Workspace name'), { target: { value: '   ' } })

    expect(await screen.findByText('Enter a workspace name.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Review changes' }))
    expect(within(await screen.findByRole('dialog', { name: 'Review changes' })).getByRole('button', { name: 'Save changes' })).toBeDisabled()
    expect(mockedUpdateWorkspaceName).not.toHaveBeenCalled()
  })

  it('never saves on its own, however long a draft sits', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    try {
      renderPage(undefined, '?section=general')
      await pageLoaded()

      fireEvent.change(screen.getByLabelText('Workspace name'), { target: { value: 'Northstar Workspace' } })
      await vi.advanceTimersByTimeAsync(5000)
      expect(mockedUpdateWorkspaceName).not.toHaveBeenCalled()
      expect(screen.getByRole('region', { name: 'Unsaved changes' })).toHaveTextContent('1 unsaved change')
    } finally {
      vi.useRealTimers()
    }
  })

  it('discards a draft back to the saved values, after asking', async () => {
    renderPage(undefined, '?section=general')
    await pageLoaded()

    fireEvent.change(screen.getByLabelText('Workspace name'), { target: { value: 'Northstar Workspace' } })
    fireEvent.click(screen.getByRole('button', { name: 'Discard' }))
    const confirm = await screen.findByRole('alertdialog', { name: 'Discard unsaved changes?' })
    fireEvent.click(within(confirm).getByRole('button', { name: 'Discard changes' }))

    await waitFor(() => expect(screen.getByLabelText('Workspace name')).toHaveValue('Acme Workspace'))
    expect(screen.queryByRole('region', { name: 'Unsaved changes' })).not.toBeInTheDocument()
    expect(mockedUpdateWorkspaceName).not.toHaveBeenCalled()
  })

  /*
   * Agency name, reply-to and both colours are one record with one
   * timestamp, so a review that changes several of them is one request, and
   * the next save has to carry the timestamp that one returned.
   */
  it('saves the brand record in one request, and the next save on top of it', async () => {
    renderPage(undefined, '?section=branding')
    await pageLoaded()

    fireEvent.change(screen.getByLabelText('Agency name'), { target: { value: 'Northstar Advisory' } })
    fireEvent.change(screen.getByLabelText('Primary color'), { target: { value: '#16324F' } })
    await openSection(/Email & booking/)
    // The draft came along to the next section.
    fireEvent.click(await screen.findByRole('button', { name: 'Use owner@example.com' }))
    expect(screen.getByRole('region', { name: 'Unsaved changes' })).toHaveTextContent('3 unsaved changes')
    // The menu marks the sections holding the draft.
    const settingsNavigation = screen.getByRole('navigation', { name: 'Settings sections' })
    expect(within(within(settingsNavigation).getByRole('link', { name: /Client branding/ })).getByTitle('Unsaved changes')).toBeInTheDocument()

    await reviewAndSave()
    await waitFor(() => expect(mockedUpdateClientBrand).toHaveBeenCalledTimes(1))
    expect(mockedUpdateClientBrand).toHaveBeenLastCalledWith(workspaceId, {
      client_brand_name: 'Northstar Advisory',
      client_brand_primary_color: '#16324F',
      client_brand_accent_color: '#C7794F',
      client_contact_email: 'owner@example.com',
      expected_brand_updated_at: '2026-07-22T00:30:00.000Z',
    })
    await waitFor(() => expect(toastSuccess).toHaveBeenCalledWith('3 changes saved.', expect.anything()))
    // The brand is not drawn by the shell, so the account is left alone.
    expect(refreshAccount).not.toHaveBeenCalled()

    await openSection(/Client branding/)
    fireEvent.change(await screen.findByLabelText('Accent color'), { target: { value: '#E07A5F' } })
    await reviewAndSave()
    await waitFor(() => expect(mockedUpdateClientBrand).toHaveBeenCalledTimes(2))
    expect(mockedUpdateClientBrand.mock.calls[1][1]).toMatchObject({
      client_brand_accent_color: '#E07A5F',
      expected_brand_updated_at: '2026-07-22T01:05:00.000Z',
    })
  })

  it('keeps the draft and offers the latest version when somebody else saved first', async () => {
    mockedUpdateClientBrand.mockRejectedValueOnce(Object.assign(new Error('Branding changed'), { status: 409, code: 'BRANDING_STATE_CHANGED' }))
    renderPage(undefined, '?section=branding')
    await pageLoaded()

    fireEvent.change(screen.getByLabelText('Agency name'), { target: { value: 'Northstar Advisory' } })
    const dialog = await reviewAndSave()

    expect(await within(dialog).findByText(/changed somewhere else while you were editing/)).toBeInTheDocument()
    // Nothing is lost: the draft is still there to check against the reload.
    expect(screen.getByLabelText('Agency name')).toHaveValue('Northstar Advisory')
    const calls = mockedList.mock.calls.length
    fireEvent.click(within(dialog).getByRole('button', { name: 'Reload the latest version' }))
    await waitFor(() => expect(mockedList.mock.calls.length).toBeGreaterThan(calls))
    expect(toastSuccess).not.toHaveBeenCalled()
  })

  it('lists what was saved in this visit and undoes the last save', async () => {
    renderPage(undefined, '?section=branding')
    await pageLoaded()

    fireEvent.click(screen.getByRole('button', { name: 'Recent changes' }))
    expect(await screen.findByText(/Nothing saved yet in this visit/)).toBeInTheDocument()
    fireEvent.keyDown(screen.getByRole('dialog', { name: 'Recent changes' }), { key: 'Escape' })

    fireEvent.change(screen.getByLabelText('Agency name'), { target: { value: 'Northstar Advisory' } })
    await reviewAndSave()
    await waitFor(() => expect(mockedUpdateClientBrand).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Review changes' })).not.toBeInTheDocument())

    fireEvent.click(screen.getByRole('button', { name: 'Recent changes' }))
    const history = await screen.findByRole('dialog', { name: 'Recent changes' })
    expect(within(history).getByText(/Saved at/)).toBeInTheDocument()
    fireEvent.click(within(history).getByRole('button', { name: 'Undo' }))
    await waitFor(() => expect(mockedUpdateClientBrand).toHaveBeenCalledTimes(2))
    // The undo is a save like any other: the old value, on the new timestamp.
    expect(mockedUpdateClientBrand.mock.calls[1][1]).toMatchObject({
      client_brand_name: 'Acme Agency',
      expected_brand_updated_at: '2026-07-22T01:05:00.000Z',
    })
    await waitFor(() => expect(toastSuccess).toHaveBeenCalledWith('Last save undone.'))
  })

  it('carries a draft between sections, and asks before leaving Settings with one', async () => {
    renderPage(undefined, '?section=branding')
    await pageLoaded()

    fireEvent.change(screen.getByLabelText('Primary color'), { target: { value: '#12' } })
    // Another section is still Settings: no question, and the draft is kept.
    await openSection(/General/)
    expect(await screen.findByLabelText('Workspace name')).toBeInTheDocument()
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    await openSection(/Client branding/)
    expect(await screen.findByLabelText('Primary color')).toHaveValue('#12')

    // Leaving Settings is where it would be lost.
    fireEvent.click(screen.getByRole('link', { name: /Back to workspace/ }))
    expect(await screen.findByRole('alertdialog', { name: 'Leave without saving?' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Stay on this page' }))
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument())
    expect(screen.getByLabelText('Primary color')).toHaveValue('#12')
    expect(mockedUpdateClientBrand).not.toHaveBeenCalled()

    // The browser's own prompt covers closing and reloading the tab.
    const unload = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(unload)
    expect(unload.defaultPrevented).toBe(true)
  })

  /**
   * refreshAccount flips the account state to loading, and ProtectedRoute
   * answers loading with a full-screen spinner — so calling it tears this page
   * down and rebuilds it, losing drafts and scroll position. Saving something
   * the sidebar never draws must not pay that.
   */
  it('keeps a half-typed workspace name when an unrelated roster change refetches', async () => {
    // A roster change elsewhere refetches the staff view with changed data.
    // A blanket effect keyed on `data` used to wipe the name a user was
    // mid-editing.
    const queryClient = renderPage(undefined, '?section=general')
    await pageLoaded()

    fireEvent.change(screen.getByLabelText('Workspace name'), { target: { value: 'Half Typed Name' } })
    mockedList.mockResolvedValue({
      ...ownerView,
      members: ownerView.members.map((member) => (
        member.id === adminId ? { ...member, status: 'suspended', suspended_at: '2026-07-22T01:00:00.000Z' } : member
      )),
    })
    const calls = mockedList.mock.calls.length
    await queryClient.invalidateQueries()
    await waitFor(() => expect(mockedList.mock.calls.length).toBeGreaterThan(calls))

    // The edit the user never saved is still in the field.
    expect((screen.getByLabelText('Workspace name') as HTMLInputElement).value).toBe('Half Typed Name')
  })

  it('asks before suspending a teammate, and says what it does', async () => {
    mockedMutate.mockResolvedValue(undefined)
    renderPage(undefined, '?section=team')
    await screen.findByText('Agency Admin')

    openRowMenu('admin@example.com')
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Suspend' }))
    const confirmation = await screen.findByRole('alertdialog', { name: 'Suspend Agency Admin?' })
    expect(within(confirmation).getByText(
      'Agency Admin loses access straight away. Their clients, campaigns and notes stay exactly as they are, and you can reactivate them any time.',
    )).toBeInTheDocument()
    fireEvent.click(within(confirmation).getByRole('button', { name: 'Suspend user' }))
    await waitFor(() => expect(mockedMutate).toHaveBeenCalledWith(workspaceId, adminId, 'suspend'))
  })

  it('shows a saved booking link and lets it be cleared', async () => {
    // The list response used to drop booking_embed_url, so the box loaded
    // empty and a saved link could never be removed through the UI.
    mockedList.mockResolvedValue({
      ...ownerView,
      workspace: { ...ownerView.workspace, booking_embed_url: 'https://calendly.com/northstar/intro' },
    })
    vi.mocked(updateWorkspaceBookingLink).mockResolvedValue(undefined)
    renderPage(undefined, '?section=email')
    await pageLoaded()

    const box = screen.getByLabelText('Booking link or embed code') as HTMLInputElement
    expect(box.value).toBe('https://calendly.com/northstar/intro')
    expect(screen.getByText('Calendly link detected. It loads inline on prospect dashboards.')).toBeInTheDocument()

    fireEvent.change(box, { target: { value: '' } })
    const dialog = await reviewAndSave()
    expect(within(dialog).getByText('No booking link')).toBeInTheDocument()
    await waitFor(() => expect(updateWorkspaceBookingLink).toHaveBeenCalledWith(workspaceId, null))
  })

  // The sidebar draws the workspace name from the account context, so this one
  // has to re-read it or the sidebar sits stale until a hard refresh — but
  // quietly, or ProtectedRoute throws up a spinner and rebuilds the page.
  it('refreshes the shell for the name the sidebar draws, without tearing the page down', async () => {
    renderPage(undefined, '?section=general')
    await pageLoaded()

    fireEvent.change(screen.getByLabelText('Workspace name'), { target: { value: 'Northstar Workspace' } })
    await reviewAndSave()

    await waitFor(() => expect(refreshAccount).toHaveBeenCalledTimes(1))
    expect(refreshAccount).toHaveBeenCalledWith({ quiet: true })
  })

  // Two fields on this page are called a name, and which one a client sees was
  // described only from the other one's helper text.
  it('says plainly where each of the two names is seen', async () => {
    renderPage(undefined, '?section=general')
    await pageLoaded()

    // Client emails are sent under the workspace name, so it is not team-only.
    expect(screen.getByText('Names the workspace for your team, and signs your client emails.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'More about the workspace name' })).toBeInTheDocument()
    // The name clients see on their pages is shown here and edited where it lives.
    expect(screen.getByText('Name shown to clients').nextElementSibling).toHaveTextContent('Acme Agency')
    expect(screen.getByRole('link', { name: 'Edit in Client branding' })).toHaveAttribute('href', '/app/settings?section=branding#client-brand-name')
    await openSection(/Client branding/)
    expect(await screen.findByText('Shown on client dashboards, the portal and the intake form.')).toBeInTheDocument()
  })

  it('names the scheduler a link belongs to and offers to open it', async () => {
    renderPage(undefined, '?section=email')

    const field = await screen.findByLabelText('Booking link or embed code')
    fireEvent.change(field, { target: { value: 'https://savvycal.com/northstar/intro' } })
    expect(screen.getByText('SavvyCal link detected. It loads inline on prospect dashboards.')).toBeInTheDocument()
    const test = screen.getByRole('link', { name: /Test link/ })
    expect(test).toHaveAttribute('href', 'https://savvycal.com/northstar/intro')
    expect(test).toHaveAttribute('target', '_blank')
    expect(test).toHaveAttribute('rel', 'noopener noreferrer')
  })

  it('takes a hex color with or without the # and stores it in capitals', async () => {
    renderPage(undefined, '?section=branding')
    await pageLoaded()

    const primary = screen.getByLabelText('Primary color')
    fireEvent.focus(primary)
    fireEvent.change(primary, { target: { value: '2b4c7e' } })
    fireEvent.blur(primary)
    expect(primary).toHaveValue('#2B4C7E')

    fireEvent.focus(primary)
    fireEvent.change(primary, { target: { value: '#12' } })
    // Half a color while typing is not an error yet.
    expect(screen.queryByText('Enter a hex color, like #2B4C7E.')).not.toBeInTheDocument()
    fireEvent.blur(primary)
    expect(screen.getByText('Enter a hex color, like #2B4C7E.')).toBeInTheDocument()
  })

  it('warns when white text on a brand color would be hard to read, and fixes it in one press', async () => {
    renderPage(undefined, '?section=branding')
    await pageLoaded()

    // The default accent, #C7794F, is already too light for white text.
    expect(screen.getAllByText(/White text on the .* scores/)).toHaveLength(1)
    fireEvent.change(screen.getByLabelText('Primary color'), { target: { value: '#FFAA00' } })
    expect(screen.getAllByText(/White text on the .* scores/)).toHaveLength(2)
    fireEvent.change(screen.getByLabelText('Primary color'), { target: { value: '#16324F' } })
    expect(screen.getAllByText(/White text on the .* scores/)).toHaveLength(1)

    // The fix is offered, never applied on its own, and only changes the draft.
    expect(screen.getByLabelText('Accent color')).toHaveValue('#C7794F')
    fireEvent.click(screen.getByRole('button', { name: /Fix contrast · #A86643/ }))
    expect(screen.getByLabelText('Accent color')).toHaveValue('#A86643')
    expect(screen.queryByText(/White text on the .* scores/)).not.toBeInTheDocument()
    expect(mockedUpdateClientBrand).not.toHaveBeenCalled()
  })

  it('starts from a preset without saving it', async () => {
    renderPage(undefined, '?section=branding')
    await pageLoaded()

    expect(screen.getByRole('button', { name: /Original/ })).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(screen.getByRole('button', { name: /Evergreen/ }))
    expect(screen.getByLabelText('Primary color')).toHaveValue('#0B3735')
    expect(screen.getByLabelText('Accent color')).toHaveValue('#137B63')
    expect(screen.getByRole('button', { name: /Evergreen/ })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('region', { name: 'Unsaved changes' })).toHaveTextContent('2 unsaved changes')
    expect(mockedUpdateClientBrand).not.toHaveBeenCalled()
  })

  it('previews the draft as a client would see it, on each surface and device', async () => {
    renderPage(undefined, '?section=branding')
    await pageLoaded()

    const preview = screen.getByRole('region', { name: 'Live preview' })
    expect(within(preview).getByRole('button', { name: 'Dashboard' })).toHaveAttribute('aria-pressed', 'true')
    expect(within(preview).getByText('Sample client dashboard for Acme Agency, drawn in your brand colors.')).toBeInTheDocument()
    // The draft shows at once, before anything is saved.
    fireEvent.change(screen.getByLabelText('Agency name'), { target: { value: 'Northstar Advisory' } })
    expect(within(preview).getByText(/Sample client dashboard for Northstar Advisory/)).toBeInTheDocument()

    fireEvent.click(within(preview).getByRole('button', { name: 'Onboarding' }))
    expect(within(preview).getByText(/Sample client intake for Northstar Advisory/)).toBeInTheDocument()
    fireEvent.click(within(preview).getByRole('button', { name: 'Email' }))
    // The envelope is real: emails are signed with the workspace name, from the platform mailbox, to the owner.
    expect(preview).toHaveTextContent('Acme Workspace via the Get On A Pod mailbox')
    expect(preview).toHaveTextContent('owner@example.com')
    expect(preview).toHaveTextContent('https://getonapod.com/client/')

    fireEvent.click(within(preview).getByRole('button', { name: 'Mobile preview' }))
    expect(within(preview).getByTestId('client-preview-frame')).toHaveAttribute('data-device', 'mobile')

    fireEvent.click(screen.getByRole('button', { name: 'Preview as a client' }))
    expect(await screen.findByRole('dialog', { name: 'Preview as a client' })).toBeInTheDocument()
  })

  // The copy rules for this page: no em dashes anywhere a person reads.
  it('puts no em dash in any copy on the page', async () => {
    renderPage()
    await pageLoaded()

    for (const section of [/My profile/, /General/, /Client branding/, /Email & booking/, /Custom domain/, /Integrations/, /AI models/, /Team & access/, /Billing/]) {
      await openSection(section)
      await waitFor(() => expect(within(screen.getByRole('navigation', { name: 'Settings sections' })).getByRole('link', { name: section })).toHaveAttribute('aria-current', 'page'))
      expect(screen.getByTestId('workspace-settings-page').textContent).not.toMatch(/—/u)
      const labelled = [...document.querySelectorAll('[aria-label],[placeholder],[title]')]
        .map((element) => ['aria-label', 'placeholder', 'title'].map((name) => element.getAttribute(name) ?? '').join(' '))
      expect(labelled.join(' ')).not.toMatch(/—/u)
    }
  })

  it('says what the two brand colours actually move', async () => {
    renderPage(undefined, '?section=branding')
    await pageLoaded()

    expect(screen.getByText('Headers and buttons on client pages.')).toBeInTheDocument()
    expect(screen.getByText('Highlights, the current tab and the intake form.')).toBeInTheDocument()
  })

  // The instruction never changes and the status changes with every keystroke,
  // so reading the status used to mean re-reading the instruction.
  it('keeps the booking-link instruction apart from its live status', async () => {
    renderPage(undefined, '?section=email')
    await pageLoaded()

    // Nothing typed yet, so no provider and nothing to test.
    expect(screen.getByText('Paste a scheduler address, or the embed code it gives you.')).toBeInTheDocument()
    expect(screen.queryByText(/link detected/)).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /Test link/ })).not.toBeInTheDocument()
    // Host outreach is a different thing, and the page says where it lives.
    expect(screen.getByRole('link', { name: 'Open Integrations' })).toHaveAttribute('href', '/app/settings?section=integrations')
  })

  it('invites through the authenticated workspace and its allowed default role', async () => {
    renderPage(undefined, '?section=team')
    await screen.findByText('Agency Admin')

    fireEvent.click(screen.getByRole('button', { name: 'Invite teammate' }))
    const dialog = screen.getByRole('dialog')
    fireEvent.change(within(dialog).getByLabelText('Full name'), { target: { value: 'New Teammate' } })
    fireEvent.change(within(dialog).getByLabelText('Email'), { target: { value: 'new@example.com' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Send invitation' }))

    await waitFor(() => expect(mockedInvite).toHaveBeenCalledWith(workspaceId, {
      email: 'new@example.com',
      full_name: 'New Teammate',
      role: 'admin',
    }))
    await waitFor(() => expect(toastSuccess).toHaveBeenCalledWith('Workspace invitation sent.'))
  })

  // The hidden file field was the styled Input, whose base classes carry
  // h-10 w-full. tailwind-merge does not treat sr-only as conflicting with a
  // width, so both survived: the field kept sr-only's position:absolute at a
  // full 774px and, with no positioned ancestor, anchored to the initial
  // containing block and stretched the document 260px past the viewport.
  // jsdom has no layout, so the classes are what can be asserted here.
  it('hides the logo field without giving it a width that widens the page', async () => {
    renderPage(undefined, '?section=branding')
    await pageLoaded()

    const field = screen.getByLabelText('Workspace logo file')
    expect(field.tagName).toBe('INPUT')
    expect(field).toHaveClass('sr-only')
    // These are what sr-only's 1px box loses to.
    expect(field.className).not.toMatch(/\bw-full\b/)
    expect(field.className).not.toMatch(/\bh-10\b/)
  })

  it('holds a chosen logo as a draft, then uploads it from the review and refreshes the shell', async () => {
    URL.createObjectURL = vi.fn(() => 'blob:logo-draft')
    URL.revokeObjectURL = vi.fn()
    renderPage(undefined, '?section=branding')
    await pageLoaded()
    const file = new File(
      [new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])],
      'agency.png',
      { type: 'image/png' },
    )

    fireEvent.change(screen.getByLabelText('Workspace logo file'), {
      target: { files: [file] },
    })
    // Shown in the editor and the preview, and not sent anywhere yet.
    expect(await screen.findByRole('img', { name: 'Acme Agency logo' })).toHaveAttribute('src', 'blob:logo-draft')
    expect(mockedUpdateLogo).not.toHaveBeenCalled()

    await reviewAndSave()
    await waitFor(() => expect(mockedUpdateLogo).toHaveBeenCalledWith(workspaceId, file, null))
    await waitFor(() => expect(refreshAccount).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(toastSuccess).toHaveBeenCalledWith('1 change saved.', expect.anything()))
  })

  it('refuses a logo that is the wrong kind of file, before any upload', async () => {
    renderPage(undefined, '?section=branding')
    await pageLoaded()

    fireEvent.change(screen.getByLabelText('Workspace logo file'), {
      target: { files: [new File(['<svg/>'], 'agency.svg', { type: 'image/svg+xml' })] },
    })
    expect(await screen.findByText('Choose a PNG, JPEG or WebP image.')).toBeInTheDocument()
    expect(mockedUpdateLogo).not.toHaveBeenCalled()
  })

  it('removes the current workspace logo from the review', async () => {
    const logoPath = `${workspaceId}/66666666-6666-4666-8666-666666666666.png`
    mockedList.mockResolvedValue({
      ...ownerView,
      workspace: {
        ...ownerView.workspace,
        logo_path: logoPath,
        logo_updated_at: '2026-07-22T01:00:00.000Z',
      },
    })
    renderPage(undefined, '?section=branding')
    await pageLoaded()

    // Shown on the primary color it sits on in the client's header.
    expect(screen.getByTestId('workspace-logo-on-primary')).toHaveStyle({ backgroundColor: '#0D1B2A' })

    fireEvent.click(screen.getByRole('button', { name: 'Remove logo' }))
    // The review is the confirmation.
    expect(mockedRemoveLogo).not.toHaveBeenCalled()
    const dialog = await reviewAndSave()
    expect(within(dialog).getByText('Agency logo')).toBeInTheDocument()

    await waitFor(() => expect(mockedRemoveLogo).toHaveBeenCalledWith(workspaceId, logoPath))
    await waitFor(() => expect(refreshAccount).toHaveBeenCalledTimes(1))
  })

  it('lets a member upload their own picture and refreshes the shell that draws it', async () => {
    renderPage(undefined, '?section=profile')
    await pageLoaded()

    const profile = screen.getByRole('region', { name: 'My profile' })
    expect(within(profile).getByRole('button', { name: /upload picture/i })).toBeEnabled()
    // Nothing to remove until there is one.
    expect(within(profile).queryByRole('button', { name: /^Remove$/ })).not.toBeInTheDocument()

    const file = new File(
      [new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])],
      'me.png',
      { type: 'image/png' },
    )
    fireEvent.change(screen.getByLabelText('Profile picture file'), { target: { files: [file] } })

    // No member id: the row is located by the authenticated actor, so a caller
    // cannot nominate somebody else's membership.
    await waitFor(() => expect(mockedUploadAvatar).toHaveBeenCalledWith(workspaceId, file, null))
    await waitFor(() => expect(refreshAccount).toHaveBeenCalledTimes(1))
    expect(toastSuccess).toHaveBeenCalledWith('Profile picture updated.')
  })

  it('removes the picture it currently has, naming the object it expects to clear', async () => {
    const avatarPath = `${workspaceId}/${userId}/77777777-7777-4777-8777-777777777777.png`
    mockedUseAuth.mockReturnValue({
      user: { id: userId, email: 'owner@example.com', user_metadata: { full_name: 'Workspace Owner' } },
      workspace: { id: workspaceId, name: 'Acme Workspace', slug: 'acme-workspace', status: 'active', is_default: false },
      membership: {
        id: ownerId,
        full_name: 'Workspace Owner',
        role: 'owner',
        avatar_path: avatarPath,
        avatar_updated_at: '2026-08-05T20:00:00.000Z',
      },
      refreshAccount,
      refreshSession,
      signOut,
    } as never)

    renderPage(undefined, '?section=profile')
    await pageLoaded()

    const profile = screen.getByRole('region', { name: 'My profile' })
    expect(within(profile).getByRole('button', { name: /replace picture/i })).toBeEnabled()
    fireEvent.click(within(profile).getByRole('button', { name: /^Remove$/ }))
    fireEvent.click(within(await screen.findByRole('alertdialog', { name: 'Remove your profile picture?' })).getByRole('button', { name: 'Remove picture' }))

    await waitFor(() => expect(mockedRemoveAvatar).toHaveBeenCalledWith(workspaceId, avatarPath))
    await waitFor(() => expect(refreshAccount).toHaveBeenCalledTimes(1))
    expect(toastSuccess).toHaveBeenCalledWith('Profile picture removed.')
  })

  /*
   * A platform admin inspecting an agency holds no membership there, and a
   * picture belongs to a membership. The control used to be offered anyway,
   * and the backend answered it accurately — "avatar member row is absent for
   * this actor" — which read as a bug for a state that has no meaning here.
   */
  it('offers no picture on the platform view of a workspace the admin is not a member of', async () => {
    mockedUseAuth.mockReturnValue({
      user: { id: userId, email: 'platform@example.com' },
      workspace: null,
      membership: null,
      isPlatformAdmin: true,
      refreshAccount,
      refreshSession,
      signOut,
    } as never)

    renderPage(workspaceId, '?section=profile')
    await pageLoaded()

    // Profile still holds their sidebar order, but no picture.
    expect(screen.getByRole('button', { name: 'Reorder sidebar' })).toBeInTheDocument()
    expect(screen.queryByLabelText('Profile picture file')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /upload picture/i })).not.toBeInTheDocument()
    // The workspace's own branding is still theirs to manage from this view.
    await openSection(/Client branding/)
    expect(await screen.findByLabelText('Workspace logo file')).toBeInTheDocument()
  })

  /*
   * The way the operator of this platform reaches their own agency: from the
   * platform side, on the /app/workspaces/:id route. Gating on the route rather
   * than on the membership took the card away from them here, which is the one
   * place they would go to use it.
   */
  it('still offers the picture when the admin opens the workspace they belong to', async () => {
    mockedUseAuth.mockReturnValue({
      user: { id: userId, email: 'owner@example.com', user_metadata: { full_name: 'Workspace Owner' } },
      workspace: { id: workspaceId, name: 'Acme Workspace', slug: 'acme-workspace', status: 'active', is_default: false },
      membership: { id: ownerId, full_name: 'Workspace Owner', role: 'owner' },
      isPlatformAdmin: true,
      refreshAccount,
      refreshSession,
      signOut,
    } as never)

    renderPage(workspaceId, '?section=profile')
    await pageLoaded()

    const profile = screen.getByRole('region', { name: 'My profile' })
    const file = new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], 'me.png', { type: 'image/png' })
    fireEvent.change(within(profile).getByLabelText('Profile picture file'), { target: { files: [file] } })

    await waitFor(() => expect(mockedUploadAvatar).toHaveBeenCalledWith(workspaceId, file, null))
    /*
     * The account context is the only carrier of the viewer's own avatar — the
     * staff DTO has no such field — and this route otherwise skips that read.
     * Without it the page keeps the old path, and the next change sends an
     * expected path the row has already moved past, refused as "changed
     * elsewhere" for a change this actor just made.
     */
    await waitFor(() => expect(refreshAccount).toHaveBeenCalledTimes(1))
  })

  /*
   * The same gap the upload had, on the other button. Removing is a change to
   * the same row, carried by the same account context, and refreshShellIdentity
   * skips that read on this route — so a removal left the page holding the path
   * of an object that is gone, and the next upload declared it as the expected
   * path the row had already moved past.
   */
  it('refreshes the account when the picture is removed from the platform route', async () => {
    const avatarPath = `${workspaceId}/${userId}/77777777-7777-4777-8777-777777777777.png`
    mockedUseAuth.mockReturnValue({
      user: { id: userId, email: 'owner@example.com', user_metadata: { full_name: 'Workspace Owner' } },
      workspace: { id: workspaceId, name: 'Acme Workspace', slug: 'acme-workspace', status: 'active', is_default: false },
      membership: {
        id: ownerId,
        full_name: 'Workspace Owner',
        role: 'owner',
        avatar_path: avatarPath,
        avatar_updated_at: '2026-08-05T20:00:00.000Z',
      },
      isPlatformAdmin: true,
      refreshAccount,
      refreshSession,
      signOut,
    } as never)

    renderPage(workspaceId, '?section=profile')
    await pageLoaded()

    const profile = screen.getByRole('region', { name: 'My profile' })
    fireEvent.click(within(profile).getByRole('button', { name: /^Remove$/ }))
    fireEvent.click(within(await screen.findByRole('alertdialog', { name: 'Remove your profile picture?' })).getByRole('button', { name: 'Remove picture' }))

    await waitFor(() => expect(mockedRemoveAvatar).toHaveBeenCalledWith(workspaceId, avatarPath))
    await waitFor(() => expect(refreshAccount).toHaveBeenCalledTimes(1))
    expect(refreshAccount).toHaveBeenCalledWith({ quiet: true })
    expect(toastSuccess).toHaveBeenCalledWith('Profile picture removed.')
  })

  /*
   * The optimistic-concurrency argument, which only has a value to carry once
   * there is a second upload. Sending null there would declare "this row has no
   * picture" against a row that has one — the check the server makes to refuse a
   * change that raced another device.
   */
  it('declares the picture it is replacing, not an empty slot, on a second upload', async () => {
    const avatarPath = `${workspaceId}/${userId}/77777777-7777-4777-8777-777777777777.png`
    mockedUseAuth.mockReturnValue({
      user: { id: userId, email: 'owner@example.com', user_metadata: { full_name: 'Workspace Owner' } },
      workspace: { id: workspaceId, name: 'Acme Workspace', slug: 'acme-workspace', status: 'active', is_default: false },
      membership: {
        id: ownerId,
        full_name: 'Workspace Owner',
        role: 'owner',
        avatar_path: avatarPath,
        avatar_updated_at: '2026-08-05T20:00:00.000Z',
      },
      refreshAccount,
      refreshSession,
      signOut,
    } as never)

    renderPage(undefined, '?section=profile')
    await pageLoaded()

    const file = new File(
      [new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])],
      'replacement.png',
      { type: 'image/png' },
    )
    fireEvent.change(screen.getByLabelText('Profile picture file'), { target: { files: [file] } })

    await waitFor(() => expect(mockedUploadAvatar).toHaveBeenCalledWith(workspaceId, file, avatarPath))
    expect(toastSuccess).toHaveBeenCalledWith('Profile picture updated.')
  })

  /*
   * The refusal this whole area exists to make legible — "changed elsewhere" —
   * is only useful if the words reach the person. A generic fallback would tell
   * them the upload failed and not that the row moved.
   */
  it('says why the server refused a picture, and claims nothing it did not do', async () => {
    mockedUploadAvatar.mockRejectedValueOnce(
      new Error('Your profile picture changed elsewhere. Refresh and try again.'),
    )
    renderPage(undefined, '?section=profile')
    await pageLoaded()

    const file = new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], 'me.png', { type: 'image/png' })
    fireEvent.change(screen.getByLabelText('Profile picture file'), { target: { files: [file] } })

    await waitFor(() => expect(toastError).toHaveBeenCalledWith(
      'Your profile picture changed elsewhere. Refresh and try again.',
    ))
    expect(toastSuccess).not.toHaveBeenCalledWith('Profile picture updated.')
    // Nothing changed, so there is nothing to re-read — and re-reading here
    // would make the failure look like a save that half-happened.
    expect(refreshAccount).not.toHaveBeenCalled()
  })

  /*
   * Platform admin is not the question: a picture belongs to a membership, and
   * this admin's membership is in their own agency, not the one on screen.
   * Holding a membership somewhere must not offer the card everywhere.
   */
  it('offers no picture on another agency when the admin belongs to a different workspace', async () => {
    mockedUseAuth.mockReturnValue({
      user: { id: userId, email: 'platform@example.com' },
      workspace: { id: otherWorkspaceId, name: 'Own Workspace', slug: 'own-workspace', status: 'active', is_default: false },
      membership: { id: ownerId, full_name: 'Platform Owner', role: 'owner' },
      isPlatformAdmin: true,
      refreshAccount,
      refreshSession,
      signOut,
    } as never)

    renderPage(workspaceId, '?section=profile')
    await pageLoaded()

    expect(screen.queryByLabelText('Profile picture file')).not.toBeInTheDocument()
  })

  /*
   * A platform admin keeps access without a tenant membership, so membership
   * can be null on a page whose workspace is perfectly real. On your own
   * settings the workspace on screen is the one you are signed in to, and
   * requiring the membership object as well took the card off a page where it
   * had always rendered.
   */
  it('offers the picture on your own settings even when context carries no membership', async () => {
    mockedUseAuth.mockReturnValue({
      user: { id: userId, email: 'platform@example.com' },
      workspace: { id: workspaceId, name: 'Acme Workspace', slug: 'acme-workspace', status: 'active', is_default: true },
      membership: null,
      isPlatformAdmin: true,
      refreshAccount,
      refreshSession,
      signOut,
    } as never)

    renderPage(undefined, '?section=profile')
    await pageLoaded()

    expect(screen.getByRole('region', { name: 'My profile' })).toBeInTheDocument()
  })

  // No membership anywhere means no picture to set, and the workspace id the
  // upload would carry is empty — the refusal would have been about that.
  it('offers no picture to an admin who holds no membership at all', async () => {
    mockedUseAuth.mockReturnValue({
      user: { id: userId, email: 'platform@example.com' },
      workspace: null,
      membership: null,
      isPlatformAdmin: true,
      refreshAccount,
      refreshSession,
      signOut,
    } as never)

    renderPage(workspaceId, '?section=profile')
    await pageLoaded()

    expect(screen.queryByLabelText('Profile picture file')).not.toBeInTheDocument()
  })

  it('generates a one-time password and requires confirmation before closing it', async () => {
    const passwordMember: WorkspaceStaffMember = {
      ...admin,
      email: 'new@example.com',
      full_name: 'New Teammate',
      status: 'invited',
      setup_method: 'admin_temporary_password',
      accepted_at: null,
      invite_expires_at: '2026-07-29T00:00:00.000Z',
      allowed_actions: [],
    }
    mockedCreatePassword.mockResolvedValueOnce({
      member: passwordMember,
      email: passwordMember.email,
      temporary_password: temporaryPassword,
    })
    renderPage(undefined, '?section=team')
    await screen.findByText('Agency Admin')

    fireEvent.click(screen.getByRole('button', { name: 'Invite teammate' }))
    const inviteDialog = screen.getByRole('dialog')
    fireEvent.change(within(inviteDialog).getByLabelText('Full name'), { target: { value: 'New Teammate' } })
    fireEvent.change(within(inviteDialog).getByLabelText('Email'), { target: { value: 'new@example.com' } })
    fireEvent.click(within(inviteDialog).getByLabelText('Sign-in setup'))
    fireEvent.click(await screen.findByRole('option', { name: 'Generate temporary password' }))
    fireEvent.click(within(inviteDialog).getByRole('button', { name: 'Generate password' }))

    await waitFor(() => expect(mockedCreatePassword).toHaveBeenCalledWith(workspaceId, {
      email: 'new@example.com',
      full_name: 'New Teammate',
      role: 'admin',
    }))
    expect(mockedInvite).not.toHaveBeenCalled()

    const credentialDialog = await screen.findByRole('dialog', { name: 'Save the temporary password' })
    expect(within(credentialDialog).getByLabelText('Temporary password')).toHaveValue(temporaryPassword)
    expect(within(credentialDialog).getByRole('button', { name: 'Done' })).toBeDisabled()
    fireEvent.click(within(credentialDialog).getByRole('button', { name: 'Close' }))
    expect(await within(credentialDialog).findByRole('alert')).toHaveTextContent(
      'Confirm that you saved the one-time password before closing.',
    )
    fireEvent.click(within(credentialDialog).getByLabelText('I saved this password in a secure place.'))
    expect(within(credentialDialog).getByRole('button', { name: 'Done' })).toBeEnabled()
    fireEvent.click(within(credentialDialog).getByRole('button', { name: 'Done' }))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Save the temporary password' })).not.toBeInTheDocument())
  })

  it('can safely retry password generation for a pending password account', async () => {
    const pendingPassword: WorkspaceStaffMember = {
      ...admin,
      id: '66666666-6666-4666-8666-666666666666',
      email: 'password@example.com',
      full_name: 'Password User',
      role: 'member',
      status: 'provisioning',
      setup_method: 'admin_temporary_password',
      accepted_at: null,
      invite_expires_at: null,
      allowed_actions: ['retry_password', 'revoke'],
    }
    mockedList.mockResolvedValueOnce({ ...ownerView, members: [owner, admin, pendingPassword] })
    mockedRetryPassword.mockResolvedValueOnce({
      member: {
        ...pendingPassword,
        status: 'invited',
        invite_expires_at: '2026-07-29T00:00:00.000Z',
        allowed_actions: [],
      },
      email: pendingPassword.email,
      temporary_password: temporaryPassword,
    })
    renderPage(undefined, '?section=team')

    expect(await screen.findByText('Password User')).toBeInTheDocument()
    expect(screen.getByText('Setting up')).toBeInTheDocument()
    openRowMenu('password@example.com')
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Generate password' }))

    await waitFor(() => expect(mockedRetryPassword).toHaveBeenCalledWith(workspaceId, pendingPassword.id))
    expect(await screen.findByRole('dialog', { name: 'Save the temporary password' })).toBeInTheDocument()
  })

  it('lets the workspace owner reset a user password and reveals the temporary password once', async () => {
    renderPage(undefined, '?section=team')
    await screen.findByText('Agency Admin')

    openRowMenu('admin@example.com')
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Reset password' }))
    const confirmation = await screen.findByRole('alertdialog', { name: 'Reset Agency Admin’s password?' })
    expect(within(confirmation).getByText(/current workspace sessions will stop working/i)).toBeInTheDocument()
    fireEvent.click(within(confirmation).getByRole('button', { name: 'Reset password' }))

    await waitFor(() => expect(mockedResetPassword).toHaveBeenCalledWith(workspaceId, adminId))
    const credentialDialog = await screen.findByRole('dialog', { name: 'Save the temporary password' })
    expect(within(credentialDialog).getByLabelText('Temporary password')).toHaveValue(temporaryPassword)
    expect(within(credentialDialog).getByText(/must replace the temporary password at first sign-in/i)).toBeInTheDocument()

    // One paste for the person being set up: where, who, the password, and
    // that it is a one-off.
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } })
    fireEvent.click(within(credentialDialog).getByRole('button', { name: 'Copy sign-in instructions' }))
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(
      `Sign in at ${window.location.origin}/login with admin@example.com and this temporary password: ${temporaryPassword}\n`
      + 'You will be asked to choose your own password straight away. '
      + `This temporary one stops working on ${mediumDate('2026-07-29T00:00:00.000Z')}.`,
    ))
    expect(await within(credentialDialog).findByRole('button', { name: 'Sign-in instructions copied' })).toBeInTheDocument()
  })

  it('confirms ownership transfer and refreshes the demoted owner session', async () => {
    renderPage(undefined, '?section=team')
    await screen.findByText('Agency Admin')

    openRowMenu('admin@example.com')
    fireEvent.click(await screen.findByRole('menuitem', { name: /make owner/i }))
    const dialog = await screen.findByRole('alertdialog')
    expect(within(dialog).getByText('Transfer ownership to Agency Admin?')).toBeInTheDocument()
    expect(within(dialog).getByText(/Your role changes to admin/)).toBeInTheDocument()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Transfer ownership' }))

    await waitFor(() => expect(mockedMutate).toHaveBeenCalledWith(workspaceId, adminId, 'transfer_owner'))
    await waitFor(() => expect(refreshSession).toHaveBeenCalledTimes(1))
    expect(refreshAccount).toHaveBeenCalledTimes(1)
    expect(signOut).not.toHaveBeenCalled()
    expect(toastSuccess).toHaveBeenCalledWith('Workspace ownership transferred.')
  })

  // Viewing a workspace shows what its own people see. Platform work — manual
  // credit grants — is not part of that and lives at /app/platform/billing,
  // where it can be aimed at any workspace.
  it('shows a viewed workspace exactly what its own people would see', async () => {
    mockedUseAuth.mockReturnValue({
      user: { id: userId, email: 'platform@example.com' },
      workspace: null,
      membership: null,
      isPlatformAdmin: true,
      refreshAccount,
      refreshSession,
      signOut,
    } as never)
    mockedList.mockResolvedValue(ownerView)

    renderPage(workspaceId)
    await pageLoaded()
    const settingsNavigation = screen.getByRole('navigation', { name: 'Settings sections' })
    expect(within(settingsNavigation).queryByRole('link', { name: /^Credits/ })).not.toBeInTheDocument()
    // Billing for another workspace is platform work, at /app/platform/billing.
    expect(within(settingsNavigation).queryByRole('link', { name: /Billing/ })).not.toBeInTheDocument()
    expect(screen.queryByText(/admin preview/i)).not.toBeInTheDocument()
    expect(within(settingsNavigation).getByRole('link', { name: /My profile/ })).toHaveAttribute('href', `/app/workspaces/${workspaceId}/settings?section=profile`)
    expect(screen.getByRole('link', { name: /Back to workspace/ })).toHaveAttribute('href', `/app/workspaces/${workspaceId}/clients`)
    await openSection(/My profile/)
    /*
     * The sidebar order is the viewer's own in every view, so Profile offers
     * it here too: the shell offers the reorder control on this very screen.
     */
    expect(screen.getByRole('button', { name: 'Reorder sidebar' })).toBeEnabled()
    expect(screen.getByText(/Only you see this order/i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'More about where the order is saved' })).toBeInTheDocument()
    // Sign out lives in the menu on the person's avatar.
    expect(screen.getByRole('button', { name: /^Account menu: / })).toBeEnabled()
    expect(screen.getByText('platform@example.com')).toBeInTheDocument()
    expect(screen.getByText('platform owner')).toBeInTheDocument()

    await openSection(/Team & access/)
    expect(await screen.findByText('Agency Admin')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'More actions for admin@example.com' })).toBeEnabled()
    fireEvent.click(screen.getByRole('button', { name: 'Invite teammate' }))
    const inviteDialog = screen.getByRole('dialog')
    fireEvent.change(within(inviteDialog).getByLabelText('Full name'), { target: { value: 'Platform Invite' } })
    fireEvent.change(within(inviteDialog).getByLabelText('Email'), { target: { value: 'platform-invite@example.com' } })
    fireEvent.click(within(inviteDialog).getByRole('button', { name: 'Send invitation' }))
    await waitFor(() => expect(mockedInvite).toHaveBeenCalledWith(workspaceId, {
      email: 'platform-invite@example.com',
      full_name: 'Platform Invite',
      role: 'admin',
    }))

    openRowMenu('admin@example.com')
    fireEvent.click(await screen.findByRole('menuitem', { name: /make owner/i }))
    const dialog = await screen.findByRole('alertdialog')
    expect(within(dialog).getByText(/current workspace owner becomes an admin/i)).toBeInTheDocument()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Transfer ownership' }))

    await waitFor(() => expect(mockedMutate).toHaveBeenCalledWith(workspaceId, adminId, 'transfer_owner'))
    expect(refreshSession).not.toHaveBeenCalled()
    expect(refreshAccount).not.toHaveBeenCalled()
    expect(mockedList).toHaveBeenCalledWith(workspaceId)
  })

  
  // A workspace whose owner was invited the ordinary way and has not signed in
  // yet has no owner row to name. The credit still goes to the workspace
  // ledger, and the billing page's own top-up grants without one, so hiding the
  // card here gave the same admin two answers for the same workspace.
  
  // The balance used to fall back to 0 when the read failed, and there are no
  // retries. An admin who topped this workspace up an hour ago would read the
  // 0 as the grant never landing, and grant a second time.
  
  it('lets the platform owner reset the selected workspace owner without exposing an old password', async () => {
    const resettableOwner: WorkspaceStaffMember = { ...owner, allowed_actions: ['reset_password'] }
    mockedUseAuth.mockReturnValue({
      user: { id: userId, email: 'platform@example.com' },
      workspace: null,
      membership: null,
      isPlatformAdmin: true,
      refreshAccount,
      refreshSession,
      signOut,
    } as never)
    mockedList.mockResolvedValue({ ...ownerView, members: [resettableOwner, admin] })
    mockedResetPassword.mockResolvedValue({
      member: {
        ...owner,
        status: 'invited',
        invite_expires_at: '2026-07-30T00:00:00.000Z',
        accepted_at: owner.accepted_at,
        allowed_actions: [],
      },
      email: owner.email,
      temporary_password: temporaryPassword,
    })

    renderPage(workspaceId, '?section=team')
    const teamList = await screen.findByRole('list', { name: 'Team members' })
    const ownerRow = within(teamList).getByText('Workspace Owner').closest('li')
    expect(ownerRow).not.toBeNull()
    const trigger = within(ownerRow as HTMLElement).getByRole('button', { name: 'More actions for owner@example.com' })
    trigger.focus()
    fireEvent.keyDown(trigger, { key: 'Enter', code: 'Enter' })
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Reset password' }))
    const confirmation = await screen.findByRole('alertdialog', { name: 'Reset Workspace Owner’s password?' })
    fireEvent.click(within(confirmation).getByRole('button', { name: 'Reset password' }))

    await waitFor(() => expect(mockedResetPassword).toHaveBeenCalledWith(workspaceId, ownerId))
    expect(await screen.findByRole('dialog', { name: 'Save the temporary password' })).toBeInTheDocument()
  })

  it('says what a temporary-password account is waiting for, and since when', async () => {
    const fiveDaysAgo = new Date(Date.now() - 5 * 86_400_000).toISOString()
    mockedList.mockResolvedValue({
      ...ownerView,
      members: [
        owner,
        {
          ...admin,
          id: '44444444-4444-4444-8444-444444444444',
          email: 'stalled@example.com',
          full_name: 'Stalled Owner',
          status: 'invited',
          setup_method: 'admin_temporary_password',
          invited_at: fiveDaysAgo,
          accepted_at: null,
        },
      ],
    })
    renderPage(undefined, '?section=team')

    // A temporary password is handed over by a person, so it can simply never
    // arrive. "Password change required" read the same on day one and day
    // five; the issue date says which it is.
    expect(await screen.findByText('Waiting for first sign-in')).toBeInTheDocument()
    expect(screen.getByText(`Issued ${mediumDate(fiveDaysAgo)}`)).toBeInTheDocument()
  })

  it('leaves a member who has signed in unmarked', async () => {
    mockedList.mockResolvedValue({ ...ownerView, members: [owner, admin] })
    renderPage(undefined, '?section=team')

    // The shell footer also names the signed-in owner, so wait for the row
    // only the table draws.
    await screen.findByText('Agency Admin')
    expect(screen.queryByText(/Issued |Email sent /)).not.toBeInTheDocument()
    // Active is the normal state, so a row only carries a badge when it is not.
    expect(within(screen.getByRole('list', { name: 'Team members' })).queryByText('Active')).not.toBeInTheDocument()
  })

  it('fails closed when selected-workspace data names a different workspace', async () => {
    mockedList.mockResolvedValue({
      ...ownerView,
      workspace: {
        ...ownerView.workspace,
        id: otherWorkspaceId,
        name: 'Other Workspace',
      },
    })

    renderPage(workspaceId)

    expect(await screen.findByText('Workspace settings unavailable')).toBeInTheDocument()
    expect(screen.getByText('The workspace staff response did not match the selected workspace.')).toBeInTheDocument()
    expect(mockedInvite).not.toHaveBeenCalled()
    expect(mockedMutate).not.toHaveBeenCalled()
  })

  it('identifies a stale read-only backend without blaming the platform-owner session', async () => {
    mockedUseAuth.mockReturnValue({
      user: { id: userId, email: 'platform@example.com' },
      workspace: null,
      membership: null,
      isPlatformAdmin: true,
      refreshAccount,
      refreshSession,
      signOut,
    } as never)
    mockedList.mockResolvedValue({
      ...ownerView,
      capabilities: {
        read_only: true,
        invite_roles: [],
        can_generate_password: false,
        can_manage_branding: false,
        can_manage_client_branding: false,
        can_manage_workspace_name: false,
        can_update_roles: false,
        can_transfer_owner: false,
      },
      members: [
        { ...owner, allowed_actions: [] },
        { ...admin, allowed_actions: [] },
      ],
    })

    renderPage(workspaceId)

    expect(await screen.findByText('Workspace settings unavailable')).toBeInTheDocument()
    expect(screen.getByText('Platform-owner workspace management is not active on the backend yet.')).toBeInTheDocument()
    expect(screen.queryByText(/did not match the signed-in account/i)).not.toBeInTheDocument()
  })

  it('does not call the service for an invalid selected workspace address', async () => {
    renderPage('not-a-workspace')

    expect(screen.getByText('The workspace address is invalid.')).toBeInTheDocument()
    expect(mockedList).not.toHaveBeenCalled()
  })

  describe('on the default platform workspace', () => {
    const platformView: WorkspaceStaffView = {
      ...ownerView,
      workspace: { ...ownerView.workspace, is_default: true, name: 'Get On A Pod' },
      capabilities: {
        ...ownerView.capabilities,
        invite_roles: [],
        can_update_roles: false,
        can_transfer_owner: false,
      },
      members: [
        { ...owner, allowed_actions: [] },
        { ...admin, allowed_actions: [] },
      ],
    }

    beforeEach(() => {
      mockedUseAuth.mockReturnValue({
        user: { id: userId, email: 'owner@example.com', user_metadata: { full_name: 'Workspace Owner' } },
        workspace: {
          id: workspaceId,
          name: 'Get On A Pod',
          slug: 'get-on-a-pod',
          status: 'active',
          is_default: true,
        },
        isPlatformAdmin: true,
        membership: { id: ownerId, full_name: 'Workspace Owner', role: 'owner' },
        refreshAccount,
        refreshSession,
        signOut,
      } as never)
      mockedList.mockResolvedValue(platformView)
    })

    it('lets the platform workspace set its own client-facing brand', async () => {
      renderPage(undefined, '?section=branding')
      // The workspace runs real clients, so the identity its prospects see is
      // its own to set rather than a platform default.
      expect(await screen.findByRole('heading', { name: 'Client branding' })).toBeInTheDocument()
      expect(screen.getByLabelText('Agency name')).toBeEnabled()
    })

    it('sends the platform roster to the platform team tab instead of offering an invite', async () => {
      renderPage(undefined, '?section=team')
      await screen.findByRole('heading', { name: /^Team & access/ })
      expect(screen.queryByRole('button', { name: 'Invite teammate' })).not.toBeInTheDocument()
      const links = screen.getAllByRole('link', { name: /platform team/i })
      expect(links.length).toBeGreaterThan(0)
      for (const link of links) expect(link).toHaveAttribute('href', '/app/manage-workspaces?tab=team')
    })

    it('offers no action on a platform operator account', async () => {
      renderPage(undefined, '?section=team')
      await screen.findByRole('heading', { name: /^Team & access/ })
      // Staff mutations are refused at the SQL root for this workspace, so a
      // button here would be a promise the database will not keep.
      expect(screen.queryByRole('button', { name: /More actions/ })).not.toBeInTheDocument()
    })
  })
})
