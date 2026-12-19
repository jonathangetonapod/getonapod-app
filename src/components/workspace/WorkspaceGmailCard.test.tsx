import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { WorkspaceGmailCard } from '@/components/workspace/WorkspaceGmailCard'
import {
  disconnectWorkspaceGmail,
  getWorkspaceGmailConnection,
  sendWorkspaceGmailTest,
  startWorkspaceGmailConnection,
  type WorkspaceGmailConnection,
} from '@/services/workspaceGmail'

vi.mock('@/services/workspaceGmail', () => ({
  disconnectWorkspaceGmail: vi.fn(),
  getWorkspaceGmailConnection: vi.fn(),
  sendWorkspaceGmailTest: vi.fn(),
  startWorkspaceGmailConnection: vi.fn(),
  workspaceGmailQueryKey: (workspaceId: string) => ['workspace-gmail-connection', workspaceId],
}))
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))

const workspaceId = '11111111-1111-4111-8111-111111111111'

const connection = (overrides: Partial<WorkspaceGmailConnection> = {}): WorkspaceGmailConnection => ({
  available: true,
  can_manage: true,
  connect_origin: window.location.origin,
  connected: false,
  status: null,
  google_email: null,
  connected_at: null,
  last_error: null,
  last_error_at: null,
  last_sent_at: null,
  reply_to: null,
  google_verified: true,
  ...overrides,
})

const connected = (overrides: Partial<WorkspaceGmailConnection> = {}) => connection({
  connected: true, status: 'connected', google_email: 'owner@agency.com', connected_at: '2026-12-19T10:00:00Z', ...overrides,
})

function renderCard() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  return render(<QueryClientProvider client={client}><WorkspaceGmailCard workspaceId={workspaceId} /></QueryClientProvider>)
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(getWorkspaceGmailConnection).mockResolvedValue(connection())
})

describe('WorkspaceGmailCard', () => {
  it('offers the owner Connect Gmail and says what Google will ask for', async () => {
    vi.mocked(startWorkspaceGmailConnection).mockReturnValue(new Promise(() => undefined))
    renderCard()
    fireEvent.click(await screen.findByRole('button', { name: 'Connect Gmail' }))
    await waitFor(() => expect(startWorkspaceGmailConnection).toHaveBeenCalledWith(workspaceId))
    expect(screen.getByText(/Get On A Pod cannot read your inbox/u)).toBeInTheDocument()
    expect(screen.getByText(/Pitches to podcast hosts are not affected/u)).toBeInTheDocument()
    expect(screen.getByText('What happens when you connect')).toBeInTheDocument()
    expect(screen.queryByText(/has not verified this app/u)).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Disconnect' })).not.toBeInTheDocument()
  })

  it('walks the owner past the unverified notice until Google has approved the app', async () => {
    vi.mocked(getWorkspaceGmailConnection).mockResolvedValue(connection({ google_verified: false }))
    renderCard()
    expect(await screen.findByText(/Google may say it has not verified this app yet/u)).toBeInTheDocument()
  })

  it('shows an admin the state without a way to change it', async () => {
    vi.mocked(getWorkspaceGmailConnection).mockResolvedValue(connection({ can_manage: false }))
    renderCard()
    expect(await screen.findByText('Only the workspace owner can connect Gmail.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Connect Gmail' })).not.toBeInTheDocument()
  })

  it('stays off the page while connecting is not switched on', async () => {
    vi.mocked(getWorkspaceGmailConnection).mockResolvedValue(connection({ available: false }))
    const { container } = renderCard()
    await waitFor(() => expect(getWorkspaceGmailConnection).toHaveBeenCalled())
    await waitFor(() => expect(container).toBeEmptyDOMElement())
  })

  it('still shows a connection that exists when connecting is switched off', async () => {
    vi.mocked(getWorkspaceGmailConnection).mockResolvedValue(connected({ available: false }))
    renderCard()
    expect(await screen.findByText('Connected')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Disconnect' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Use a different account' })).not.toBeInTheDocument()
  })

  it('sends a workspace on its own domain to the platform to connect', async () => {
    vi.mocked(getWorkspaceGmailConnection).mockResolvedValue(connection({ connect_origin: 'https://getonapod.com' }))
    renderCard()
    const link = await screen.findByRole('link', { name: 'Connect Gmail on getonapod.com' })
    expect(link).toHaveAttribute('href', 'https://getonapod.com/app/settings?section=integrations')
    expect(screen.queryByRole('button', { name: 'Connect Gmail' })).not.toBeInTheDocument()
  })

  it('names the connected address and disconnects only after confirming', async () => {
    vi.mocked(getWorkspaceGmailConnection).mockResolvedValue(connected())
    vi.mocked(disconnectWorkspaceGmail).mockResolvedValue({ revoked: true })
    renderCard()
    expect(await screen.findByText(/sent from owner@agency\.com/u)).toBeInTheDocument()
    expect(screen.getByText('Connected')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Disconnect' }))
    expect(disconnectWorkspaceGmail).not.toHaveBeenCalled()
    fireEvent.click(await screen.findByRole('button', { name: 'Disconnect', hidden: false }))
    await waitFor(() => expect(disconnectWorkspaceGmail).toHaveBeenCalledWith(workspaceId))
  })

  it('says where replies really go when Client branding sets a reply address', async () => {
    vi.mocked(getWorkspaceGmailConnection).mockResolvedValue(connected({ reply_to: 'hello@agency.com' }))
    renderCard()
    expect(await screen.findByText(/Replies go to hello@agency\.com, the reply address set in Client branding\./u)).toBeInTheDocument()
    expect(screen.queryByText(/Replies come to/u)).not.toBeInTheDocument()
  })

  it('speaks about the owner, not to them, when an admin is reading', async () => {
    vi.mocked(getWorkspaceGmailConnection).mockResolvedValue(connected({ can_manage: false }))
    renderCard()
    expect(await screen.findByText(/sent from owner@agency\.com, the owner's Gmail\. Replies come to owner@agency\.com\./u)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Send a test email' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Disconnect' })).not.toBeInTheDocument()
  })

  it('says nothing has been sent yet, then when the last one was', async () => {
    vi.mocked(getWorkspaceGmailConnection).mockResolvedValue(connected())
    const first = renderCard()
    expect(await screen.findByText(/No email has gone out from this address yet\. Send yourself a test/u)).toBeInTheDocument()
    first.unmount()

    vi.mocked(getWorkspaceGmailConnection).mockResolvedValue(connected({ last_sent_at: '2026-12-19T11:00:00Z' }))
    renderCard()
    expect(await screen.findByText(/Last sent from this address/u)).toBeInTheDocument()
  })

  it('sends a test and says it came from the owner\'s address', async () => {
    vi.mocked(getWorkspaceGmailConnection).mockResolvedValue(connected())
    vi.mocked(sendWorkspaceGmailTest).mockResolvedValue({ status: 'sent', sent_via: 'workspace_gmail' })
    renderCard()
    fireEvent.click(await screen.findByRole('button', { name: 'Send a test email' }))
    expect(await screen.findByText(/Test sent from owner@agency\.com to owner@agency\.com/u)).toBeInTheDocument()
    expect(sendWorkspaceGmailTest).toHaveBeenCalledWith(workspaceId)
    // The read is repeated so the first-send line and any new state show.
    await waitFor(() => expect(vi.mocked(getWorkspaceGmailConnection).mock.calls.length).toBeGreaterThan(1))
  })

  it('does not call a test a success when the platform mailbox sent it', async () => {
    vi.mocked(getWorkspaceGmailConnection).mockResolvedValue(connected())
    vi.mocked(sendWorkspaceGmailTest).mockResolvedValue({ status: 'sent', sent_via: 'platform' })
    renderCard()
    fireEvent.click(await screen.findByRole('button', { name: 'Send a test email' }))
    expect(await screen.findByText(/from the Get On A Pod mailbox rather than your address/u)).toBeInTheDocument()
    expect(screen.queryByText(/Test sent from owner@agency\.com/u)).not.toBeInTheDocument()
  })

  it('lets the owner switch to a different Google account', async () => {
    vi.mocked(getWorkspaceGmailConnection).mockResolvedValue(connected())
    vi.mocked(startWorkspaceGmailConnection).mockReturnValue(new Promise(() => undefined))
    renderCard()
    fireEvent.click(await screen.findByRole('button', { name: 'Use a different account' }))
    await waitFor(() => expect(startWorkspaceGmailConnection).toHaveBeenCalledWith(workspaceId))
  })

  it('asks for a reconnect when Google stopped accepting the connection', async () => {
    vi.mocked(getWorkspaceGmailConnection).mockResolvedValue(connection({
      status: 'reconnect_needed', google_email: 'owner@agency.com', last_error: 'token_refused', last_error_at: '2026-12-19T10:00:00Z',
    }))
    renderCard()
    expect(await screen.findByText('Reconnect needed')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Reconnect Gmail' })).toBeInTheDocument()
    expect(screen.getByText(/going out from the Get On A Pod mailbox/u)).toBeInTheDocument()
  })

  it('tells an admin who can mend a broken connection', async () => {
    vi.mocked(getWorkspaceGmailConnection).mockResolvedValue(connection({
      can_manage: false, status: 'reconnect_needed', google_email: 'owner@agency.com', last_error: 'token_refused',
    }))
    renderCard()
    expect(await screen.findByText(/Ask the workspace owner to reconnect it here\./u)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Reconnect Gmail' })).not.toBeInTheDocument()
  })

  it('says when Gmail refused the last email without calling the connection broken', async () => {
    vi.mocked(getWorkspaceGmailConnection).mockResolvedValue(connected({ last_error: 'gmail_refused', last_error_at: '2026-12-19T10:00:00Z' }))
    renderCard()
    expect(await screen.findByText(/Gmail refused the most recent email/u)).toBeInTheDocument()
    expect(screen.getByText('Connected')).toBeInTheDocument()
    expect(screen.queryByText('Reconnect needed')).not.toBeInTheDocument()
  })

  it('shows why the state could not be read and offers another try', async () => {
    vi.mocked(getWorkspaceGmailConnection).mockRejectedValue(new Error('The Gmail connection could not be read'))
    renderCard()
    expect(await screen.findByText('The Gmail connection could not be read')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument()
  })
})
