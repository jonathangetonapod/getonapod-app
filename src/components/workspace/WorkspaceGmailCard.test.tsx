import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { WorkspaceGmailCard } from '@/components/workspace/WorkspaceGmailCard'
import {
  disconnectWorkspaceGmail,
  getWorkspaceGmailConnection,
  startWorkspaceGmailConnection,
  type WorkspaceGmailConnection,
} from '@/services/workspaceGmail'

vi.mock('@/services/workspaceGmail', () => ({
  disconnectWorkspaceGmail: vi.fn(),
  getWorkspaceGmailConnection: vi.fn(),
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
    expect(screen.queryByRole('button', { name: 'Disconnect' })).not.toBeInTheDocument()
  })

  it('shows an admin the state without a way to change it', async () => {
    vi.mocked(getWorkspaceGmailConnection).mockResolvedValue(connection({ can_manage: false }))
    renderCard()
    expect(await screen.findByText('Only the workspace owner can connect Gmail.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Connect Gmail' })).not.toBeInTheDocument()
  })

  it('does not offer a connection the platform cannot complete yet', async () => {
    vi.mocked(getWorkspaceGmailConnection).mockResolvedValue(connection({ available: false }))
    renderCard()
    expect(await screen.findByText('Connecting Gmail is not switched on yet.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Connect Gmail' })).not.toBeInTheDocument()
  })

  it('sends a workspace on its own domain to the platform to connect', async () => {
    vi.mocked(getWorkspaceGmailConnection).mockResolvedValue(connection({ connect_origin: 'https://getonapod.com' }))
    renderCard()
    const link = await screen.findByRole('link', { name: 'Connect on getonapod.com' })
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

  it('asks for a reconnect when Google stopped accepting the connection', async () => {
    vi.mocked(getWorkspaceGmailConnection).mockResolvedValue(connection({
      status: 'reconnect_needed', google_email: 'owner@agency.com', last_error: 'token_refused', last_error_at: '2026-12-19T10:00:00Z',
    }))
    renderCard()
    expect(await screen.findByText('Reconnect needed')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Reconnect Gmail' })).toBeInTheDocument()
    expect(screen.getByText(/going out from the Get On A Pod mailbox/u)).toBeInTheDocument()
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
