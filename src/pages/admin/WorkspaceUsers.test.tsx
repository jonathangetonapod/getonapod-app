import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { toast } from 'sonner'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import WorkspaceUsers from '@/pages/admin/WorkspaceUsers'
import { formatDate } from '@/lib/dates'
import { listJoinRequests } from '@/services/accessRequests'
import { listDeletedWorkspaces } from '@/services/adminWorkspaces'
import { deleteWorkspace } from '@/services/workspaceDeletion'
import { listWorkspaceDomains } from '@/services/workspaceDomains'
import { resetWorkspaceStaffTemporaryPassword } from '@/services/workspaceStaff'
import { invitePlatformAdmin, listPlatformTeam, updatePlatformTeamMember, type PlatformTeamMember } from '@/services/platformTeam'
import {
  createManualWorkspaceAccount,
  inviteWorkspaceUser,
  listAllWorkspacePeople,
  listWorkspaceUsers,
  revokeManualWorkspaceAccount,
} from '@/services/workspaceUsers'

vi.mock('@/components/workspace/WorkspaceLayout', () => ({
  WorkspaceLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}))
vi.mock('@/components/workspace/SetupChecklist', () => ({
  SetupChecklist: ({ workspaceId, baseHref, review }: { workspaceId: string; baseHref: string; review: boolean }) => (
    <div data-testid="agency-setup-review" data-workspace={workspaceId} data-base={baseHref} data-review={String(review)} />
  ),
}))
vi.mock('@/services/workspaceUsers', () => ({
  createManualWorkspaceAccount: vi.fn(),
  inviteWorkspaceUser: vi.fn(),
  listAllWorkspacePeople: vi.fn(),
  listWorkspaceUsers: vi.fn(),
  revokeManualWorkspaceAccount: vi.fn(),
  retryManualWorkspaceAccount: vi.fn(),
  rotateManualWorkspacePassword: vi.fn(),
  updateWorkspaceUserStatus: vi.fn(),
}))
vi.mock('@/services/adminWorkspaces', () => ({
  listAdminWorkspaces: vi.fn().mockResolvedValue([
    { id: '11111111-1111-4111-8111-111111111111', name: 'Acme Agency' },
  ]),
  // The recovery card lives on this page now. Nothing closed by default: that
  // is the normal state, and these tests are about the owner list.
  listDeletedWorkspaces: vi.fn().mockResolvedValue([]),
}))
vi.mock('@/services/workspaceDeletion', () => ({ restoreWorkspace: vi.fn(), deleteWorkspace: vi.fn() }))
vi.mock('@/services/accessRequests', () => ({
  listJoinRequests: vi.fn().mockResolvedValue([]),
  setJoinRequestStatus: vi.fn(),
}))
vi.mock('@/services/workspaceDomains', () => ({
  listWorkspaceDomains: vi.fn().mockResolvedValue([]),
  addWorkspaceDomain: vi.fn(),
  refreshWorkspaceDomain: vi.fn(),
  setPrimaryWorkspaceDomain: vi.fn(),
  removeWorkspaceDomain: vi.fn(),
}))
vi.mock('@/services/workspaceStaff', () => ({
  resetWorkspaceStaffTemporaryPassword: vi.fn(),
}))
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn() } }))
vi.mock('@/services/platformTeam', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/services/platformTeam')>()),
  listPlatformTeam: vi.fn(),
  invitePlatformAdmin: vi.fn(),
  updatePlatformTeamMember: vi.fn(),
}))

const mockedCreate = vi.mocked(createManualWorkspaceAccount)
const mockedList = vi.mocked(listWorkspaceUsers)
const mockedRevoke = vi.mocked(revokeManualWorkspaceAccount)
const mockedResetOwnerPassword = vi.mocked(resetWorkspaceStaffTemporaryPassword)
const mockedInvite = vi.mocked(inviteWorkspaceUser)
const mockedDelete = vi.mocked(deleteWorkspace)

const Location = () => {
  const location = useLocation()
  return <div data-testid="location">{location.pathname}{location.search}</div>
}

const manualUser = {
  id: '11111111-1111-4111-8111-111111111111',
  workspace_id: '22222222-2222-4222-8222-222222222222',
  user_id: '33333333-3333-4333-8333-333333333333',
  email: 'owner@example.com',
  full_name: 'Owner Name',
  role: 'owner' as const,
  status: 'invited' as const,
  invited_at: '2026-07-21T00:00:00Z',
  invite_expires_at: '2026-07-28T00:00:00Z',
  accepted_at: null,
  provisioning_method: 'admin_temporary_password' as const,
  password_change_required: true,
  workspace_access_not_before_epoch: 0,
  auth_reconciliation_pending: false,
  auth_reconciliation_review_after: null,
  has_newer_membership: false,
  invite_cleanup_blocked: false,
  invite_reconciliation_pending: false,
  invite_reconciliation_claim_kind: null,
  invite_reconciliation_review_after: null,
  credential_reconciliation_pending: false,
  credential_reconciliation_claim_kind: null,
  credential_reconciliation_review_after: null,
  workspace: { id: '22222222-2222-4222-8222-222222222222', name: 'Acme Workspace' },
}

function renderPage(path = '/app/manage-workspaces') {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[path]} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <WorkspaceUsers />
        <Location />
      </MemoryRouter>
    </QueryClientProvider>,
  )
  return queryClient
}

async function openMenu(workspaceName: string) {
  const trigger = await screen.findByRole('button', { name: `More actions for ${workspaceName}` })
  trigger.focus()
  fireEvent.keyDown(trigger, { key: 'Enter', code: 'Enter' })
}

const startTemporaryPasswordFlow = () => {
  fireEvent.click(screen.getByRole('button', { name: 'New workspace' }))
  fireEvent.click(screen.getByRole('radio', { name: 'Generate a temporary password' }))
}

describe('Workspaces page', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockedList.mockResolvedValue([])
    mockedRevoke.mockResolvedValue()
    mockedInvite.mockResolvedValue({})
    mockedDelete.mockResolvedValue({})
    vi.mocked(listJoinRequests).mockResolvedValue([])
    vi.mocked(listWorkspaceDomains).mockResolvedValue([])
    vi.mocked(listDeletedWorkspaces).mockResolvedValue([])
    mockedCreate.mockResolvedValue({
      membership: {
        id: '11111111-1111-4111-8111-111111111111',
        workspace_id: '22222222-2222-4222-8222-222222222222',
        status: 'invited',
        provisioning_method: 'admin_temporary_password',
        password_change_required: true,
        invite_expires_at: '2026-07-28T00:00:00Z',
      },
      workspace: { id: '22222222-2222-4222-8222-222222222222', name: 'Acme Workspace' },
      email: 'owner@example.com',
      temporary_password: 'Tmp-Abcd2345_Abcd2345_Abcd',
    })
  })

  it('is titled Workspaces and has exactly one header action', async () => {
    renderPage()
    expect(screen.getByRole('heading', { level: 1, name: 'Workspaces' })).toBeInTheDocument()
    expect(screen.getByText('Every workspace on the platform, from first request to close.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'New workspace' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /temporary password|invite an owner/i })).toBeNull()
    expect(screen.getAllByRole('heading', { name: 'Workspaces' })).toHaveLength(1)
    await screen.findByText('No workspaces yet')
  })

  it('opens setup for the selected active agency only when requested', async () => {
    mockedList.mockResolvedValue([{ ...manualUser, status: 'active', password_change_required: false }])
    renderPage()
    const open = await screen.findByRole('button', { name: 'View setup for Acme Workspace' })
    expect(screen.getByRole('columnheader', { name: 'Access' })).toBeInTheDocument()
    expect(screen.getByRole('columnheader', { name: 'Onboarding' })).toBeInTheDocument()
    expect(screen.queryByTestId('agency-setup-review')).not.toBeInTheDocument()
    fireEvent.click(open)
    const review = await screen.findByTestId('agency-setup-review')
    expect(review).toHaveAttribute('data-workspace', manualUser.workspace_id)
    expect(review).toHaveAttribute('data-base', `/app/workspaces/${manualUser.workspace_id}`)
    expect(review).toHaveAttribute('data-review', 'true')
    expect(screen.getByRole('dialog', { name: 'Acme Workspace setup' })).toBeInTheDocument()
  })

  it('keeps pending access separate from setup without adding a resend action', async () => {
    mockedList.mockResolvedValue([{ ...manualUser, provisioning_method: 'email_invite' }])
    renderPage()
    expect(await screen.findByText('Waiting for owner sign-in')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /View setup for/ })).not.toBeInTheDocument()
    await openMenu('Acme Workspace')
    expect(screen.queryByRole('menuitem', { name: /resend/i })).not.toBeInTheDocument()
  })

  it('counts each tab, marks waiting requests, and lands on the tab in the URL', async () => {
    mockedList.mockResolvedValue([{ ...manualUser, status: 'active', password_change_required: false }])
    vi.mocked(listJoinRequests).mockResolvedValue([
      { id: 'r1', email: 'dana@example.com', full_name: 'Dana Reyes', company: null, website: null, audience: 'agency', clients_now: null, notes: null, status: 'new', handled_at: null, handled_note: null, created_at: '2026-08-01T00:00:00Z' },
      { id: 'r2', email: 'burst-2@getonapod.com', full_name: 'Rate limit check 2', company: null, website: null, audience: 'other', clients_now: null, notes: null, status: 'new', handled_at: null, handled_note: null, created_at: '2026-08-01T00:00:00Z' },
      { id: 'r3', email: 'no@example.com', full_name: 'Turned Down', company: null, website: null, audience: 'other', clients_now: null, notes: null, status: 'declined', handled_at: null, handled_note: null, created_at: '2026-08-01T00:00:00Z' },
    ])
    renderPage('/app/manage-workspaces?tab=domains')

    expect(await screen.findByRole('tab', { name: /Workspaces\s*\(1\)/ })).toBeInTheDocument()
    expect(await screen.findByRole('tab', { name: /Requests\s*\(1\)\s*,\s*1 waiting/ })).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: /^Domains/ })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('tab', { name: /^Closed/ })).toHaveAttribute('aria-selected', 'false')
  })

  it('emails an invitation from the New workspace dialog by default', async () => {
    renderPage()
    fireEvent.click(screen.getByRole('button', { name: 'New workspace' }))
    expect(screen.getByRole('radio', { name: 'Email them an invitation' })).toBeChecked()
    expect(screen.getByText(/The link expires in 24 hours/)).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'new@example.com' } })
    fireEvent.change(screen.getByLabelText('Workspace name'), { target: { value: 'New Agency' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send invitation' }))

    await waitFor(() => expect(mockedInvite).toHaveBeenCalledWith({
      email: 'new@example.com',
      full_name: undefined,
      workspace_name: 'New Agency',
    }))
    expect(mockedCreate).not.toHaveBeenCalled()
  })

  it('keeps the one-time password in memory and requires save confirmation', async () => {
    const storageSpy = vi.spyOn(Storage.prototype, 'setItem')
    const queryClient = renderPage()
    const invalidateSpy = vi.spyOn(queryClient, 'invalidateQueries')
    startTemporaryPasswordFlow()
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'owner@example.com' } })
    fireEvent.change(screen.getByLabelText('Full name'), { target: { value: 'Owner Name' } })
    fireEvent.change(screen.getByLabelText('Workspace name'), { target: { value: 'Acme Workspace' } })
    fireEvent.click(screen.getByRole('button', { name: 'Create and show password' }))

    const password = await screen.findByLabelText('Temporary password') as HTMLInputElement
    expect(password.type).toBe('password')
    expect(password.value).toBe('Tmp-Abcd2345_Abcd2345_Abcd')
    expect(storageSpy).not.toHaveBeenCalled()
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['platform'] })
    expect(screen.getByRole('button', { name: 'Done' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Open workspace' })).toBeDisabled()

    // One paste for the owner being set up: where, who, the password, and
    // that it is a one-off.
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } })
    fireEvent.click(screen.getByRole('button', { name: 'Copy sign-in instructions' }))
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(
      `Sign in at ${window.location.origin}/login with owner@example.com and this temporary password: Tmp-Abcd2345_Abcd2345_Abcd\n`
      + `You will be asked to choose your own password straight away. This temporary one stops working on ${formatDate('2026-07-28T00:00:00Z')}.`,
    ))
    expect(await screen.findByRole('button', { name: 'Sign-in instructions copied' })).toBeInTheDocument()

    fireEvent.click(screen.getByLabelText('I saved this password in a secure place.'))
    expect(screen.getByRole('button', { name: 'Done' })).toBeEnabled()
    fireEvent.click(screen.getByRole('button', { name: 'Open workspace' }))
    await waitFor(() => expect(screen.queryByText('Save the temporary password')).not.toBeInTheDocument())
    expect(screen.getByTestId('location')).toHaveTextContent(
      '/app/workspaces/22222222-2222-4222-8222-222222222222/clients',
    )
  })

  it('surfaces credential reconciliation and blocks conflicting actions', async () => {
    mockedList.mockResolvedValue([{
      ...manualUser,
      credential_reconciliation_pending: true,
      credential_reconciliation_claim_kind: 'temporary_password_rotation',
      credential_reconciliation_review_after: '2099-07-21T00:15:00Z',
    }])

    renderPage()

    expect(await screen.findByText(/credential reconciliation is pending until/i)).toBeInTheDocument()
    await openMenu('Acme Workspace')
    expect(await screen.findByRole('menuitem', { name: 'Issue temporary password' })).toHaveAttribute('aria-disabled', 'true')
    expect(screen.getByRole('menuitem', { name: 'Delete workspace' })).toHaveAttribute('aria-disabled', 'true')
    expect(screen.getByRole('button', { name: 'New password for Acme Workspace', hidden: true })).toBeDisabled()
  })

  it('resets an active workspace owner password from the row menu', async () => {
    const activeOwner = {
      ...manualUser,
      status: 'active' as const,
      provisioning_method: 'email_invite' as const,
      password_change_required: false,
      invite_expires_at: null,
      accepted_at: '2026-07-22T00:00:00Z',
    }
    mockedList.mockResolvedValue([activeOwner])
    mockedResetOwnerPassword.mockResolvedValue({
      member: {
        id: activeOwner.id,
        email: activeOwner.email,
        full_name: activeOwner.full_name,
        role: 'owner',
        status: 'invited',
        setup_method: 'admin_temporary_password',
        invited_at: '2026-07-23T00:00:00Z',
        invite_expires_at: '2026-07-24T00:00:00Z',
        accepted_at: null,
        suspended_at: null,
        pending_review: false,
        allowed_actions: ['reset_password'],
      },
      email: activeOwner.email,
      temporary_password: 'Tmp-Reset2345_Reset2345_Reset',
    })

    renderPage()

    // The row is the way in; there is no separate button for it.
    expect(await screen.findByRole('link', { name: 'Acme Workspace' })).toHaveAttribute(
      'href',
      '/app/platform/workspaces/22222222-2222-4222-8222-222222222222',
    )
    expect(screen.queryByRole('link', { name: 'Open workspace' })).toBeNull()
    await openMenu('Acme Workspace')
    expect(await screen.findByRole('menuitem', { name: 'Manage users' })).toHaveAttribute(
      'href',
      '/app/workspaces/22222222-2222-4222-8222-222222222222/settings',
    )
    // The order the brief sets: team, sign-in, suspend, then the red step.
    expect(screen.getAllByRole('menuitem').map((item) => item.textContent)).toEqual([
      'Manage users', 'Reset password', 'Suspend', 'Close workspace',
    ])
    fireEvent.click(screen.getByRole('menuitem', { name: 'Reset password' }))
    const confirmation = await screen.findByRole('dialog')
    expect(within(confirmation).getByText('Reset the owner password?')).toBeInTheDocument()
    fireEvent.click(within(confirmation).getByRole('button', { name: 'Reset password' }))

    await waitFor(() => expect(mockedResetOwnerPassword).toHaveBeenCalledWith(
      activeOwner.workspace_id,
      activeOwner.id,
    ))
    const password = await screen.findByLabelText('Temporary password') as HTMLInputElement
    expect(password.type).toBe('password')
    expect(password.value).toBe('Tmp-Reset2345_Reset2345_Reset')
    expect(screen.getByText(/cannot access workspace data until this password is replaced at first sign-in/i)).toBeInTheDocument()
  })

  it('refreshes platform workspace state after a partial manual-create failure', async () => {
    mockedCreate.mockRejectedValueOnce(new Error('Credential reconciliation is pending.'))
    const queryClient = renderPage()
    const invalidateSpy = vi.spyOn(queryClient, 'invalidateQueries')

    startTemporaryPasswordFlow()
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'owner@example.com' } })
    fireEvent.click(screen.getByRole('button', { name: 'Create and show password' }))

    expect(await screen.findByText('Credential reconciliation is pending.')).toBeInTheDocument()
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['platform'] })
  })

  it('asks before deleting a workspace whose owner never signed in, and says the replacement-password rule only in its own dialog', async () => {
    mockedList
      .mockResolvedValueOnce([manualUser])
      .mockResolvedValue([])
    renderPage()

    await screen.findByText('Acme Workspace')
    expect(screen.queryByText(/invalidates the previous temporary password/i)).toBeNull()
    await openMenu('Acme Workspace')
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Delete workspace' }))
    const dialog = within(await screen.findByRole('dialog'))
    expect(dialog.getByText('Delete Acme Workspace?')).toBeInTheDocument()
    expect(mockedRevoke).not.toHaveBeenCalled()
    fireEvent.click(dialog.getByRole('button', { name: 'Delete workspace' }))

    await waitFor(() => expect(mockedRevoke).toHaveBeenCalledWith(
      manualUser.id,
      expect.any(String),
    ))
    expect(await screen.findByText('No workspaces yet')).toBeInTheDocument()
  })

  // Resetting an active owner's password puts the row back to Invited. The
  // workspace is in use, so it gets the guarded close, not the instant delete.
  it('offers Close, not Delete, for an invited owner who has signed in before', async () => {
    mockedList.mockResolvedValue([{ ...manualUser, accepted_at: '2026-07-22T00:00:00Z' }])
    renderPage()

    await openMenu('Acme Workspace')
    expect(await screen.findByRole('menuitem', { name: 'Close workspace' })).toBeInTheDocument()
    expect(screen.queryByRole('menuitem', { name: 'Delete workspace' })).toBeNull()
  })

  it('names the replacement-password rule inside the Issue temporary password dialog', async () => {
    mockedList.mockResolvedValue([{ ...manualUser, invite_expires_at: '2099-01-08T00:00:00Z' }])
    renderPage()

    await openMenu('Acme Workspace')
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Issue temporary password' }))
    const dialog = within(await screen.findByRole('dialog'))
    expect(dialog.getByText(/Issuing a replacement immediately invalidates the previous temporary password/)).toBeInTheDocument()
  })

  it('offers only cancelling after an interrupted manual setup reaches review', async () => {
    mockedList.mockResolvedValue([{
      ...manualUser,
      user_id: null,
      status: 'provisioning',
      invite_reconciliation_pending: true,
      invite_reconciliation_claim_kind: 'deliver',
      invite_reconciliation_review_after: '2020-01-01T00:00:00Z',
    }])

    renderPage()

    expect(await screen.findByText(/setup cannot resume/i)).toBeInTheDocument()
    await openMenu('Acme Workspace')
    expect(await screen.findByRole('menuitem', { name: 'Retry setup' })).toHaveAttribute('aria-disabled', 'true')
    expect(screen.getByRole('menuitem', { name: 'Delete workspace' })).not.toHaveAttribute('aria-disabled')
  })

  it('hides settled and unsafe revoked history while retaining live accounts', async () => {
    mockedList.mockResolvedValue([
      { ...manualUser, id: '41111111-1111-4111-8111-111111111111', email: 'settled-manual@example.com', status: 'revoked', password_change_required: false },
      { ...manualUser, id: '51111111-1111-4111-8111-111111111111', email: 'credential-incident@example.com', status: 'revoked', password_change_required: false, credential_reconciliation_pending: true, credential_reconciliation_claim_kind: 'temporary_password_rotation' },
      { ...manualUser, id: '61111111-1111-4111-8111-111111111111', email: 'delivery-incident@example.com', status: 'revoked', password_change_required: false, invite_reconciliation_pending: true, invite_reconciliation_claim_kind: 'deliver' },
      { ...manualUser, id: '81111111-1111-4111-8111-111111111111', email: 'live-owner@example.com' },
    ])

    renderPage()

    expect(await screen.findByText(/live-owner@example.com/)).toBeInTheDocument()
    expect(screen.queryByText(/settled-manual@example.com/)).not.toBeInTheDocument()
    expect(screen.queryByText(/credential-incident@example.com/)).not.toBeInTheDocument()
    expect(screen.queryByText(/delivery-incident@example.com/)).not.toBeInTheDocument()
  })

  it('opens each workspace\'s platform page from its name', async () => {
    mockedList.mockResolvedValue([manualUser])
    renderPage()

    expect(await screen.findByRole('link', { name: 'Acme Workspace' }))
      .toHaveAttribute('href', '/app/platform/workspaces/22222222-2222-4222-8222-222222222222')
  })

  // Closing a workspace marks it deleted but leaves the owner's membership
  // active; the row belongs on the Closed tab, not here as "Active".
  it('leaves closed workspaces out of the Workspaces tab', async () => {
    mockedList.mockResolvedValue([
      { ...manualUser, id: '71111111-1111-4111-8111-111111111111', email: 'closed-owner@example.com', status: 'active', password_change_required: false, workspace: { id: '72222222-2222-4222-8222-222222222222', name: 'Closed Agency', status: 'deleted' } },
      { ...manualUser, id: '81111111-1111-4111-8111-111111111111', email: 'live-owner@example.com', workspace: { id: '82222222-2222-4222-8222-222222222222', name: 'Live Agency', status: 'active' } },
    ])

    renderPage()

    expect(await screen.findByText(/live-owner@example.com/)).toBeInTheDocument()
    expect(screen.queryByText(/closed-owner@example.com/)).not.toBeInTheDocument()
    expect(screen.queryByText('Closed Agency')).not.toBeInTheDocument()
  })

  it('shows no workspaces when the only row is a revoked invitation', async () => {
    mockedList.mockResolvedValue([{
      ...manualUser,
      status: 'revoked',
      provisioning_method: 'email_invite',
      password_change_required: false,
      invite_reconciliation_pending: true,
      invite_reconciliation_claim_kind: 'revoke_cleanup',
      invite_reconciliation_review_after: '2099-07-21T00:15:00Z',
    }])

    renderPage()

    expect(await screen.findByText('No workspaces yet')).toBeInTheDocument()
    expect(screen.queryByText(/operator review/i)).not.toBeInTheDocument()
  })

  it('offers Suspend on active rows and Unsuspend on suspended ones', async () => {
    mockedList.mockResolvedValue([
      { ...manualUser, status: 'active', password_change_required: false },
      { ...manualUser, id: '91111111-1111-4111-8111-111111111111', email: 'suspended-owner@example.com', status: 'suspended', password_change_required: false, workspace: { id: '92222222-2222-4222-8222-222222222222', name: 'Paused Agency' } },
    ])

    renderPage()

    await openMenu('Paused Agency')
    expect(await screen.findByRole('menuitem', { name: 'Unsuspend' })).toBeInTheDocument()
    expect(screen.queryByRole('menuitem', { name: 'Reset password' })).toBeNull()
    expect(screen.queryByRole('menuitem', { name: /verify auth/i })).toBeNull()
  })

  it('describes each account in the lifecycle words, with one date format', async () => {
    mockedList.mockResolvedValue([
      { ...manualUser, invited_at: '2099-01-01T00:00:00Z', invite_expires_at: '2099-01-08T00:00:00Z' },
      { ...manualUser, id: '51111111-1111-4111-8111-111111111111', email: 'late@example.com', provisioning_method: 'email_invite', password_change_required: false, invited_at: '2026-07-01T00:00:00Z', invite_expires_at: '2026-07-08T00:00:00Z', workspace: { id: '52222222-2222-4222-8222-222222222222', name: 'Late Agency' } },
    ])

    renderPage()

    expect(await screen.findByText('Invited')).toBeInTheDocument()
    expect(screen.getByText('Expires Jan 8, 2099')).toBeInTheDocument()
    expect(screen.getByText('Invite expired')).toBeInTheDocument()
    expect(screen.getByText('Expired Jul 8, 2026')).toBeInTheDocument()
    expect(screen.getByText('Jan 1, 2099')).toBeInTheDocument()
    expect(screen.queryByText(/Waiting for first sign-in/i)).toBeNull()
  })

  it('combines the search with the status filter', async () => {
    mockedList.mockResolvedValue([
      { ...manualUser, status: 'active', password_change_required: false },
      { ...manualUser, id: '41111111-1111-4111-8111-111111111111', email: 'nina@northstar.example', full_name: 'Nina North', status: 'active', password_change_required: false, workspace: { id: '52222222-2222-4222-8222-222222222222', name: 'Northstar Advisory' } },
      { ...manualUser, id: '42111111-1111-4111-8111-111111111111', email: 'nora@northpole.example', full_name: 'Nora Pole', invite_expires_at: '2099-01-08T00:00:00Z', workspace: { id: '53222222-2222-4222-8222-222222222222', name: 'North Pole Media' } },
    ])

    renderPage()
    expect(await screen.findByText('Northstar Advisory')).toBeInTheDocument()
    // Nothing is narrowed yet, so there is no count line to read.
    expect(screen.queryByText(/^Showing/)).toBeNull()
    // Chip counts come from the whole list and dim, but stay usable, at zero.
    expect(screen.getByRole('button', { name: 'All 3' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Active 2' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Expired 0' })).toHaveClass('opacity-50')
    expect(screen.getByRole('button', { name: 'Expired 0' })).toBeEnabled()

    fireEvent.change(screen.getByRole('searchbox', { name: 'Search workspaces' }), { target: { value: 'north' } })
    expect(screen.getByText('Showing 2 of 3')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Active 2' })).toBeInTheDocument()
    expect(screen.queryByText('Acme Workspace')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Invited 1' }))
    expect(screen.getByText('North Pole Media')).toBeInTheDocument()
    expect(screen.queryByText('Northstar Advisory')).not.toBeInTheDocument()
    expect(screen.getByText('Showing 1 of 3')).toBeInTheDocument()

    // Owner email counts too, not only the workspace name.
    fireEvent.click(screen.getByRole('button', { name: 'All 3' }))
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search workspaces' }), { target: { value: 'owner@example' } })
    expect(screen.getByText('Acme Workspace')).toBeInTheDocument()

    fireEvent.change(screen.getByRole('searchbox', { name: 'Search workspaces' }), { target: { value: 'nobody' } })
    expect(screen.getByText(/No workspaces match/)).toBeInTheDocument()
  })

  it('shows a serving domain under the workspace name and has no Domain column', async () => {
    mockedList.mockResolvedValue([
      { ...manualUser, status: 'active', password_change_required: false },
      { ...manualUser, id: '41111111-1111-4111-8111-111111111111', status: 'active', password_change_required: false, workspace: { id: '52222222-2222-4222-8222-222222222222', name: 'Plain Agency' }, workspace_id: '52222222-2222-4222-8222-222222222222' },
    ])
    vi.mocked(listWorkspaceDomains).mockResolvedValue([{
      id: 'd1', workspace_id: manualUser.workspace_id, hostname: 'podcasts.acme.com', status: 'active', is_primary: true,
      dns_record_type: 'CNAME', dns_record_name: null, dns_record_value: null, last_error: null, activated_at: null,
      first_activated_at: null, last_checked_at: null, created_at: '2026-08-01T00:00:00Z',
      workspace: { id: manualUser.workspace_id, name: 'Acme Workspace', slug: 'acme' },
    }])

    renderPage()

    const cell = (await screen.findByRole('link', { name: 'Acme Workspace' })).closest('td') as HTMLElement
    expect(await within(cell).findByText('podcasts.acme.com')).toBeInTheDocument()
    expect(screen.queryByText('Default')).toBeNull()
    expect(screen.queryByRole('columnheader', { name: 'Domain' })).toBeNull()
  })

  it('opens a workspace from anywhere on its row, by click or Enter, but not from its menu', async () => {
    mockedList.mockResolvedValue([{ ...manualUser, status: 'active', password_change_required: false }])
    renderPage()

    const row = await screen.findByRole('row', { name: 'Open Acme Workspace' })
    expect(row).toHaveAttribute('tabindex', '0')
    expect(within(row).getByText('Owner Name · owner@example.com')).toHaveAttribute('title', 'Owner Name · owner@example.com')

    // The menu and the setup link are the row's own controls.
    fireEvent.click(within(row).getByRole('button', { name: 'More actions for Acme Workspace' }))
    fireEvent.click(within(row).getByRole('button', { name: 'View setup for Acme Workspace' }))
    expect(screen.getByTestId('location')).toHaveTextContent('/app/manage-workspaces')
    fireEvent.keyDown(await screen.findByRole('dialog'), { key: 'Escape', code: 'Escape' })

    fireEvent.keyDown(row, { key: 'Enter', code: 'Enter' })
    expect(screen.getByTestId('location')).toHaveTextContent('/app/platform/workspaces/22222222-2222-4222-8222-222222222222')
  })

  it('puts the step that restarts a stalled invitation in the row', async () => {
    mockedList.mockResolvedValue([
      { ...manualUser, invite_expires_at: '2020-01-01T00:00:00Z' },
      {
        ...manualUser,
        id: '41111111-1111-4111-8111-111111111111',
        workspace_id: '52222222-2222-4222-8222-222222222222',
        user_id: null,
        status: 'provisioning',
        provisioning_method: 'email_invite',
        workspace: { id: '52222222-2222-4222-8222-222222222222', name: 'Stalled Agency' },
      },
    ])
    renderPage()

    fireEvent.click(await screen.findByRole('button', { name: 'Resend invite for Stalled Agency' }))
    const retry = within(await screen.findByRole('dialog'))
    expect(retry.getByText('Retry the invitation for Stalled Agency?')).toBeInTheDocument()
    fireEvent.click(retry.getByRole('button', { name: 'Cancel' }))

    // A temporary-password account has no link to resend; it gets a new password.
    fireEvent.click(screen.getByRole('button', { name: 'New password for Acme Workspace' }))
    expect(within(await screen.findByRole('dialog')).getByText('Issue a new temporary password?')).toBeInTheDocument()
    expect(screen.getByTestId('location')).toHaveTextContent('/app/manage-workspaces')
  })

  it('closes a workspace only after its name is typed', async () => {
    mockedList.mockResolvedValue([{ ...manualUser, status: 'active', password_change_required: false }])
    renderPage()

    await openMenu('Acme Workspace')
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Close workspace' }))
    const dialog = within(await screen.findByRole('dialog'))
    expect(dialog.getByText(/The owner loses access now. Data is kept for 30 days, then deleted./)).toBeInTheDocument()
    const submit = dialog.getByRole('button', { name: 'Close workspace' })
    expect(submit).toBeDisabled()
    fireEvent.change(dialog.getByLabelText(/to confirm/), { target: { value: 'acme workspace' } })
    fireEvent.click(submit)
    await waitFor(() => expect(mockedDelete).toHaveBeenCalledWith(manualUser.workspace_id, ''))
  })

  it('keeps the Closed tab to two lines when empty, and lists the countdown when not', async () => {
    renderPage('/app/manage-workspaces?tab=closed')
    expect(await screen.findByText('No closed workspaces.')).toBeInTheDocument()
    expect(screen.getByText('Closed workspaces stay here for 30 days, then they are deleted.')).toBeInTheDocument()
  })

  it('lists a closed workspace with its owner, dates and Restore', async () => {
    const purgeAfter = new Date(Date.now() + 12.5 * 86_400_000).toISOString()
    vi.mocked(listDeletedWorkspaces).mockResolvedValue([
      { id: manualUser.workspace_id, name: 'Gone Agency', slug: 'gone', deleted_at: '2026-10-05T00:00:00Z', purge_after: purgeAfter, deletion_reason: null },
      { id: 'expired-window', name: 'Past Window', slug: 'past', deleted_at: '2026-01-01T00:00:00Z', purge_after: '2026-01-31T00:00:00Z', deletion_reason: null },
    ])
    mockedList.mockResolvedValue([{ ...manualUser, status: 'revoked', email: 'gone@example.com' }])
    renderPage('/app/manage-workspaces?tab=closed')

    expect(await screen.findByText('Gone Agency')).toBeInTheDocument()
    expect(await screen.findByText('gone@example.com')).toBeInTheDocument()
    expect(screen.getByText('in 12 days')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Restore' })).toBeInTheDocument()
    expect(screen.queryByText('Past Window')).toBeNull()
    expect(screen.getByRole('tab', { name: /Closed\s*\(1\)/ })).toBeInTheDocument()
  })
})

const teamMember = (overrides: Partial<PlatformTeamMember>): PlatformTeamMember => ({
  id: '55555555-5555-4555-8555-555555555555',
  email: 'person@example.com',
  full_name: 'Person',
  role: 'admin',
  status: 'active',
  invited_at: '2026-07-21T00:00:00Z',
  invite_expires_at: null,
  accepted_at: '2026-07-21T00:00:00Z',
  platform_admin: false,
  platform_invite: false,
  delivery_pending: false,
  is_self: false,
  ...overrides,
})

describe('Platform team tab', () => {
  const owner = teamMember({ id: 'owner-id', email: 'jonathan@getonapod.com', full_name: 'Jonathan', role: 'owner', platform_admin: true, is_self: true })
  const staff = teamMember({ id: 'staff-id', email: 'dianne@example.com', full_name: 'Dianne' })
  const admin = teamMember({ id: 'admin-id', email: 'shara@getonapod.com', full_name: 'Shara', platform_admin: true })
  const invited = teamMember({
    id: 'invite-id', email: 'new@example.com', full_name: 'New Person', status: 'invited',
    accepted_at: null, invite_expires_at: '2020-01-01T00:00:00Z', platform_invite: true,
  })

  beforeEach(() => {
    vi.clearAllMocks()
    mockedList.mockResolvedValue([])
    vi.mocked(listJoinRequests).mockResolvedValue([])
    vi.mocked(listWorkspaceDomains).mockResolvedValue([])
    vi.mocked(listDeletedWorkspaces).mockResolvedValue([])
    vi.mocked(listPlatformTeam).mockResolvedValue({ can_manage: true, members: [owner, staff, admin, invited] })
    vi.mocked(invitePlatformAdmin).mockResolvedValue({ success: true, membership_id: 'invite-id' })
    vi.mocked(updatePlatformTeamMember).mockResolvedValue({ success: true })
  })

  async function openTeamMenu(name: string) {
    const trigger = await screen.findByRole('button', { name: `Actions for ${name}` })
    trigger.focus()
    fireEvent.keyDown(trigger, { key: 'Enter', code: 'Enter' })
  }

  it('lists the team with each person\'s access and offers no action on the owner', async () => {
    renderPage('/app/manage-workspaces?tab=team')
    expect(await screen.findByText('Dianne')).toBeInTheDocument()
    expect(screen.getByText('Owner')).toBeInTheDocument()
    expect(screen.getByText('Platform admin')).toBeInTheDocument()
    expect(screen.getByText('Team member')).toBeInTheDocument()
    expect(screen.getByText('Platform admin when they join')).toBeInTheDocument()
    expect(screen.getByText('Invite expired')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Actions for Jonathan' })).toBeNull()
  })

  it('invites a platform admin', async () => {
    renderPage('/app/manage-workspaces?tab=team')
    fireEvent.click(await screen.findByRole('button', { name: 'Invite platform admin' }))
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: ' new@example.com ' } })
    fireEvent.change(screen.getByLabelText('Full name'), { target: { value: 'New Person' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send invite' }))
    await waitFor(() => expect(invitePlatformAdmin).toHaveBeenCalledWith({ email: 'new@example.com', full_name: 'New Person' }))
  })

  it('makes a team member a platform admin after confirming', async () => {
    renderPage('/app/manage-workspaces?tab=team')
    await openTeamMenu('Dianne')
    fireEvent.click(await screen.findByRole('menuitem', { name: /Make platform admin/ }))
    const dialog = await screen.findByRole('dialog')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Make platform admin' }))
    await waitFor(() => expect(updatePlatformTeamMember).toHaveBeenCalledWith('grant_admin', 'staff-id'))
  })

  it('removes a platform admin and resends an expired invite', async () => {
    renderPage('/app/manage-workspaces?tab=team')
    await openTeamMenu('Shara')
    expect(screen.queryByRole('menuitem', { name: /Make platform admin/ })).toBeNull()
    fireEvent.click(await screen.findByRole('menuitem', { name: /Remove from platform/ }))
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Remove' }))
    await waitFor(() => expect(updatePlatformTeamMember).toHaveBeenCalledWith('remove', 'admin-id'))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())

    await openTeamMenu('New Person')
    fireEvent.click(await screen.findByRole('menuitem', { name: /Resend invite/ }))
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Send invite' }))
    await waitFor(() => expect(updatePlatformTeamMember).toHaveBeenCalledWith('resend_invite', 'invite-id'))
  })

  it('says what a removal could not clean up', async () => {
    vi.mocked(updatePlatformTeamMember).mockResolvedValue({ success: true, sign_in_deleted: false })
    renderPage('/app/manage-workspaces?tab=team')
    await openTeamMenu('Shara')
    fireEvent.click(await screen.findByRole('menuitem', { name: /Remove from platform/ }))
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText(/their sign-in is deleted/)).toBeInTheDocument()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Remove' }))
    await waitFor(() => expect(toast.warning).toHaveBeenCalledWith(expect.stringMatching(/Their old sign-in could not be deleted/)))
    expect(toast.success).not.toHaveBeenCalled()
  })

  it('labels access by what the person can actually do', async () => {
    vi.mocked(listPlatformTeam).mockResolvedValue({
      can_manage: true,
      members: [
        owner,
        teamMember({ id: 'suspended-id', full_name: 'Paused', email: 'paused@example.com', status: 'suspended', platform_admin: true }),
        teamMember({ id: 'joined-id', full_name: 'Joined', email: 'joined@example.com', platform_invite: true }),
        teamMember({ id: 'stuck-id', full_name: 'Stuck', email: 'stuck@example.com', status: 'provisioning', accepted_at: null, platform_invite: true, delivery_pending: true, needs_review: true }),
      ],
    })
    renderPage('/app/manage-workspaces?tab=team')
    expect(await screen.findByText('Platform admin, no access while suspended')).toBeInTheDocument()
    // Already joined without platform access: a plain team member, promotable.
    expect(screen.getByText('Team member')).toBeInTheDocument()
    expect(screen.getByText('Stuck: needs operator review')).toBeInTheDocument()
    // Only the still-pending invite says access comes on joining.
    expect(screen.getAllByText('Platform admin when they join')).toHaveLength(1)
  })

  it('clears an earlier invite error when the dialog is closed', async () => {
    vi.mocked(invitePlatformAdmin).mockRejectedValue(new Error('This person is already on the platform team'))
    renderPage('/app/manage-workspaces?tab=team')
    fireEvent.click(await screen.findByRole('button', { name: 'Invite platform admin' }))
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'dianne@example.com' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send invite' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('already on the platform team')
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Invite platform admin' }))
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('is read-only for a platform admin who is not the owner', async () => {
    vi.mocked(listPlatformTeam).mockResolvedValue({ can_manage: false, members: [{ ...owner, is_self: false }, { ...admin, is_self: true }, staff] })
    renderPage('/app/manage-workspaces?tab=team')
    expect(await screen.findByText(/Only the platform owner can invite or remove people/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Invite platform admin' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Actions for Dianne' })).toBeNull()
  })
})

describe('People tab', () => {
  const person = (overrides: Record<string, unknown>) => ({
    membership_id: 'm-1',
    workspace_id: '22222222-2222-4222-8222-222222222222',
    workspace_name: 'Acme Workspace',
    workspace_status: 'active',
    user_id: 'u-1',
    email: 'dana@acme.co',
    full_name: 'Dana Reyes',
    role: 'owner',
    status: 'active',
    invited_at: '2026-11-01T00:00:00Z',
    accepted_at: '2026-11-02T00:00:00Z',
    last_sign_in_at: null,
    sign_in_known: true,
    ...overrides,
  }) as never

  beforeEach(() => {
    vi.clearAllMocks()
    mockedList.mockResolvedValue([])
    vi.mocked(listJoinRequests).mockResolvedValue([])
    vi.mocked(listWorkspaceDomains).mockResolvedValue([])
    vi.mocked(listDeletedWorkspaces).mockResolvedValue([])
    vi.mocked(listAllWorkspacePeople).mockResolvedValue([
      person({}),
      person({ membership_id: 'm-2', user_id: 'u-2', email: 'sam@acme.co', full_name: null, role: 'member' }),
      person({
        membership_id: 'm-3', workspace_id: '44444444-4444-4444-8444-444444444444', workspace_name: 'Beta PR',
        user_id: null, email: 'lee@beta.co', full_name: 'Lee', role: 'admin', status: 'invited', accepted_at: null,
      }),
    ])
  })

  it('loads only when opened and lists everyone across workspaces', async () => {
    renderPage()
    await screen.findByRole('tab', { name: /People/ })
    expect(listAllWorkspacePeople).not.toHaveBeenCalled()

    renderPage('/app/manage-workspaces?tab=people')
    expect(await screen.findByText('Dana Reyes')).toBeInTheDocument()
    expect(screen.getByText('sam@acme.co')).toBeInTheDocument()
    expect(screen.getByText('Lee')).toBeInTheDocument()
    expect(screen.getByText('3 people')).toBeInTheDocument()
    expect(screen.getByText('Not joined yet')).toBeInTheDocument()
    expect(screen.getAllByText('Never')).toHaveLength(2)
  })

  it('searches by name, email or workspace and links each row to its workspace page', async () => {
    renderPage('/app/manage-workspaces?tab=people')
    await screen.findByText('Dana Reyes')
    fireEvent.change(screen.getByLabelText('Search people'), { target: { value: 'beta' } })
    expect(screen.queryByText('Dana Reyes')).toBeNull()
    expect(screen.getByText('1 of 3 people')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Beta PR' })).toHaveAttribute(
      'href',
      '/app/platform/workspaces/44444444-4444-4444-8444-444444444444',
    )
  })

  it('says sign-in is unknown when Auth could not be read', async () => {
    vi.mocked(listAllWorkspacePeople).mockResolvedValue([person({ sign_in_known: false })])
    renderPage('/app/manage-workspaces?tab=people')
    expect(await screen.findByText('Unknown')).toBeInTheDocument()
  })
})
