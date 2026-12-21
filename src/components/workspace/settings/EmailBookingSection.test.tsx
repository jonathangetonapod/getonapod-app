import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { EmailBookingSection } from '@/components/workspace/settings/EmailBookingSection'
import type { SettingsDraft } from '@/components/workspace/settings/useSettingsDraft'
import { getWorkspaceGmailConnection, type WorkspaceGmailConnection } from '@/services/workspaceGmail'
import { getWorkspaceMailboxConnection, type WorkspaceMailboxConnection } from '@/services/workspaceMailbox'

// Each card does its own work and has its own tests; this file is about which
// of them the section offers.
vi.mock('@/components/workspace/WorkspaceGmailCard', () => ({ WorkspaceGmailCard: () => <div>Gmail card</div> }))
vi.mock('@/components/workspace/WorkspaceMailboxCard', () => ({
  WorkspaceMailboxCard: ({ besideGmail }: { besideGmail?: boolean }) => <div>Mailbox card{besideGmail ? ' beside Gmail' : ''}</div>,
}))
vi.mock('@/components/workspace/settings/preview/ClientPreviewPanel', () => ({ ClientPreviewPanel: () => null }))
vi.mock('@/services/workspaceGmail', () => ({
  getWorkspaceGmailConnection: vi.fn(),
  workspaceGmailQueryKey: (id: string) => ['workspace-gmail', id],
}))
vi.mock('@/services/workspaceMailbox', () => ({
  getWorkspaceMailboxConnection: vi.fn(),
  workspaceMailboxQueryKey: (id: string) => ['workspace-mailbox', id],
}))

const workspaceId = '11111111-1111-4111-8111-111111111111'

const gmail = (overrides: Partial<WorkspaceGmailConnection> = {}): WorkspaceGmailConnection => ({
  available: true, can_manage: true, connect_origin: 'https://app.example', connected: false, status: null,
  google_email: null, connected_at: null, last_error: null, last_error_at: null, last_sent_at: null,
  reply_to: null, google_verified: true, ...overrides,
})

const mailbox = (overrides: Partial<WorkspaceMailboxConnection> = {}): WorkspaceMailboxConnection => ({
  can_manage: true, connected: false, status: null, host: null, username: null, from_email: null,
  connected_at: null, last_error: null, last_error_at: null, last_sent_at: null, reply_to: null,
  gmail_connected: false, ...overrides,
})

const draft = {
  values: { replyTo: '', bookingLink: '' },
  setField: vi.fn(),
  errors: {},
  saving: false,
} as unknown as SettingsDraft

const renderSection = () => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <MemoryRouter>
      <EmailBookingSection
        workspaceId={workspaceId}
        draft={draft}
        brand={{} as never}
        delivery={{ senderName: 'Amplify Match' } as never}
        canManageClientBrand
        ownerEmail="owner@agency.com"
        domainHref="/app/settings/domain"
        emailHref="/app/settings/email"
        integrationsHref="/app/integrations"
      />
    </MemoryRouter>
  </QueryClientProvider>,
)

describe('EmailBookingSection sender cards', () => {
  beforeEach(() => vi.clearAllMocks())

  it('offers both kinds of mailbox to an owner with neither connected', async () => {
    vi.mocked(getWorkspaceGmailConnection).mockResolvedValue(gmail())
    vi.mocked(getWorkspaceMailboxConnection).mockResolvedValue(mailbox())
    renderSection()
    expect(await screen.findByText('Gmail card')).toBeInTheDocument()
    expect(await screen.findByText('Mailbox card beside Gmail')).toBeInTheDocument()
  })

  it('shows only the Gmail card once Gmail is connected', async () => {
    vi.mocked(getWorkspaceGmailConnection).mockResolvedValue(gmail({ connected: true, status: 'connected', google_email: 'owner@gmail.com' }))
    vi.mocked(getWorkspaceMailboxConnection).mockResolvedValue(mailbox({ gmail_connected: true }))
    renderSection()
    expect(await screen.findByText('Gmail card')).toBeInTheDocument()
    expect(screen.queryByText(/Mailbox card/)).not.toBeInTheDocument()
  })

  it('shows only the mailbox card once a mailbox is connected, even when it needs a password', async () => {
    vi.mocked(getWorkspaceGmailConnection).mockResolvedValue(gmail())
    vi.mocked(getWorkspaceMailboxConnection).mockResolvedValue(mailbox({
      connected: true, status: 'reconnect_needed', host: 'mail.agency.com', username: 'miri@agency.com',
      from_email: 'miri@agency.com', last_error: 'auth_refused', last_error_at: '2026-12-21T10:00:00Z',
    }))
    renderSection()
    expect(await screen.findByText('Mailbox card')).toBeInTheDocument()
    expect(screen.queryByText('Gmail card')).not.toBeInTheDocument()
  })

  it('still offers a mailbox when the platform has not switched Gmail on', async () => {
    vi.mocked(getWorkspaceGmailConnection).mockResolvedValue(gmail({ available: false }))
    vi.mocked(getWorkspaceMailboxConnection).mockResolvedValue(mailbox())
    renderSection()
    expect(await screen.findByText('Mailbox card')).toBeInTheDocument()
    expect(screen.queryByText('Gmail card')).not.toBeInTheDocument()
  })

  it('tells a member who cannot connect anything that the platform mailbox sends', async () => {
    vi.mocked(getWorkspaceGmailConnection).mockResolvedValue(gmail({ available: false, can_manage: false }))
    vi.mocked(getWorkspaceMailboxConnection).mockResolvedValue(mailbox({ can_manage: false }))
    renderSection()
    expect(await screen.findByText('Client emails are sent from the Get On A Pod mailbox, signed Amplify Match.')).toBeInTheDocument()
    expect(screen.queryByText(/Mailbox card/)).not.toBeInTheDocument()
  })

  it('shows a member the connected mailbox they cannot manage', async () => {
    vi.mocked(getWorkspaceGmailConnection).mockResolvedValue(gmail({ can_manage: false }))
    vi.mocked(getWorkspaceMailboxConnection).mockResolvedValue(mailbox({
      can_manage: false, connected: true, status: 'connected', host: 'mail.agency.com',
      username: 'miri@agency.com', from_email: 'miri@agency.com',
    }))
    renderSection()
    expect(await screen.findByText('Mailbox card')).toBeInTheDocument()
    expect(screen.queryByText('Gmail card')).not.toBeInTheDocument()
  })

  it('falls back to the platform mailbox line when the mailbox status cannot be read', async () => {
    vi.mocked(getWorkspaceGmailConnection).mockResolvedValue(gmail({ available: false }))
    vi.mocked(getWorkspaceMailboxConnection).mockRejectedValue(new Error('offline'))
    renderSection()
    expect(await screen.findByText(/sent from the Get On A Pod mailbox/)).toBeInTheDocument()
  })
})
