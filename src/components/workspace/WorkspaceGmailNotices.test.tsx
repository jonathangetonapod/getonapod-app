import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { GmailReconnectBanner, GmailSenderHint } from '@/components/workspace/WorkspaceGmailNotices'
import { getWorkspaceGmailConnection, type WorkspaceGmailConnection } from '@/services/workspaceGmail'

vi.mock('@/services/workspaceGmail', () => ({
  getWorkspaceGmailConnection: vi.fn(),
  workspaceGmailQueryKey: (workspaceId: string) => ['workspace-gmail-connection', workspaceId],
}))

const workspaceId = '11111111-1111-4111-8111-111111111111'

const connection = (overrides: Partial<WorkspaceGmailConnection> = {}): WorkspaceGmailConnection => ({
  available: true,
  can_manage: true,
  connect_origin: null,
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

function renderWith(children: React.ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(<QueryClientProvider client={client}><MemoryRouter>{children}</MemoryRouter></QueryClientProvider>)
}

beforeEach(() => vi.clearAllMocks())

describe('GmailReconnectBanner', () => {
  const banner = (enabled = true) => (
    <GmailReconnectBanner workspaceId={workspaceId} settingsHref="/app/settings" enabled={enabled} />
  )

  it('tells the owner client emails left their address and links to the fix', async () => {
    vi.mocked(getWorkspaceGmailConnection).mockResolvedValue(connection({ status: 'reconnect_needed', google_email: 'owner@agency.com' }))
    renderWith(banner())
    expect(await screen.findByText('Client emails are not coming from owner@agency.com')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Reconnect Gmail' })).toHaveAttribute('href', '/app/settings?section=integrations')
  })

  it('tells an admin who can reconnect, without a button that would not work', async () => {
    vi.mocked(getWorkspaceGmailConnection).mockResolvedValue(connection({ status: 'reconnect_needed', google_email: 'owner@agency.com', can_manage: false }))
    renderWith(banner())
    expect(await screen.findByText(/Only the workspace owner can reconnect it\./u)).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Reconnect Gmail' })).not.toBeInTheDocument()
  })

  it('is silent while the connection is healthy or absent', async () => {
    vi.mocked(getWorkspaceGmailConnection).mockResolvedValue(connection({ connected: true, status: 'connected', google_email: 'owner@agency.com' }))
    const { container } = renderWith(banner())
    await waitFor(() => expect(getWorkspaceGmailConnection).toHaveBeenCalled())
    expect(container).toBeEmptyDOMElement()
  })

  it('does not ask on behalf of someone who cannot read the connection', () => {
    const { container } = renderWith(banner(false))
    expect(getWorkspaceGmailConnection).not.toHaveBeenCalled()
    expect(container).toBeEmptyDOMElement()
  })
})

describe('GmailSenderHint', () => {
  const hint = <GmailSenderHint workspaceId={workspaceId} integrationsHref="/app/settings?section=integrations" />

  it('points an owner with no connection at their own address', async () => {
    vi.mocked(getWorkspaceGmailConnection).mockResolvedValue(connection())
    renderWith(hint)
    expect(await screen.findByText(/sent from the Get On A Pod mailbox under your agency name/u)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Send them from your own address' })).toHaveAttribute('href', '/app/settings?section=integrations')
  })

  it('names the connected address', async () => {
    vi.mocked(getWorkspaceGmailConnection).mockResolvedValue(connection({ connected: true, status: 'connected', google_email: 'owner@agency.com' }))
    renderWith(hint)
    expect(await screen.findByText(/sent from owner@agency\.com/u)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Manage in Integrations' })).toBeInTheDocument()
  })

  it('does not advertise a connection nobody can make yet', async () => {
    vi.mocked(getWorkspaceGmailConnection).mockResolvedValue(connection({ available: false }))
    const { container } = renderWith(hint)
    await waitFor(() => expect(getWorkspaceGmailConnection).toHaveBeenCalled())
    expect(container).toBeEmptyDOMElement()
  })
})
