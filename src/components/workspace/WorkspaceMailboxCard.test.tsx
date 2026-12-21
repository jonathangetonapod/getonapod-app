import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { WorkspaceMailboxCard } from '@/components/workspace/WorkspaceMailboxCard'
import {
  connectWorkspaceMailbox,
  disconnectWorkspaceMailbox,
  getWorkspaceMailboxConnection,
  sendWorkspaceMailboxTest,
  type WorkspaceMailboxConnection,
} from '@/services/workspaceMailbox'

vi.mock('@/services/workspaceMailbox', () => ({
  connectWorkspaceMailbox: vi.fn(),
  disconnectWorkspaceMailbox: vi.fn(),
  getWorkspaceMailboxConnection: vi.fn(),
  sendWorkspaceMailboxTest: vi.fn(),
  workspaceMailboxQueryKey: (workspaceId: string) => ['workspace-mailbox-connection', workspaceId],
}))
vi.mock('@/services/workspaceGmail', () => ({
  workspaceGmailQueryKey: (workspaceId: string) => ['workspace-gmail-connection', workspaceId],
}))
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))

const workspaceId = '11111111-1111-4111-8111-111111111111'

const connection = (overrides: Partial<WorkspaceMailboxConnection> = {}): WorkspaceMailboxConnection => ({
  can_manage: true,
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
  ...overrides,
})

const connected = (overrides: Partial<WorkspaceMailboxConnection> = {}) => connection({
  connected: true,
  status: 'connected',
  host: 'mail.agency.com',
  username: 'miri@agency.com',
  from_email: 'miri@agency.com',
  connected_at: '2026-12-21T10:00:00Z',
  ...overrides,
})

function renderCard(besideGmail = false) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <WorkspaceMailboxCard workspaceId={workspaceId} besideGmail={besideGmail} />
    </QueryClientProvider>,
  )
}

async function fillForm(values: { email: string; host: string; username?: string; password: string }) {
  fireEvent.click(await screen.findByRole('button', { name: 'Connect another mailbox' }))
  fireEvent.change(screen.getByLabelText('Your email address'), { target: { value: values.email } })
  fireEvent.change(screen.getByLabelText('Outgoing mail server'), { target: { value: values.host } })
  if (values.username) fireEvent.change(screen.getByLabelText('Username'), { target: { value: values.username } })
  fireEvent.change(screen.getByLabelText('Mailbox password'), { target: { value: values.password } })
  fireEvent.click(screen.getByRole('button', { name: 'Connect mailbox' }))
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(getWorkspaceMailboxConnection).mockResolvedValue(connection())
})

describe('WorkspaceMailboxCard', () => {
  it('introduces itself as the alternative when Connect Gmail is offered above it', async () => {
    renderCard(true)
    expect(await screen.findByRole('heading', { name: 'Not on Gmail?' })).toBeInTheDocument()
    expect(screen.getByText(/connect that mailbox instead/u)).toBeInTheDocument()
    expect(screen.queryByLabelText('Mailbox password')).not.toBeInTheDocument()
  })

  it('connects with the email address as the username when none is given', async () => {
    vi.mocked(connectWorkspaceMailbox).mockResolvedValue({ from_email: 'miri@agency.com' })
    renderCard()
    await fillForm({ email: ' miri@agency.com ', host: ' mail.agency.com ', password: 'secret' })
    await waitFor(() => expect(connectWorkspaceMailbox).toHaveBeenCalledWith(workspaceId, {
      host: 'mail.agency.com', username: 'miri@agency.com', password: 'secret', fromEmail: 'miri@agency.com',
    }))
    // Saved: the form closes and takes the password with it.
    await waitFor(() => expect(screen.queryByLabelText('Mailbox password')).not.toBeInTheDocument())
  })

  it('sends a separate username when the mailbox signs in with one', async () => {
    vi.mocked(connectWorkspaceMailbox).mockResolvedValue({ from_email: 'miri@agency.com' })
    renderCard()
    await fillForm({ email: 'miri@agency.com', host: 'mail.agency.com', username: 'miri', password: 'secret' })
    await waitFor(() => expect(connectWorkspaceMailbox).toHaveBeenCalledWith(workspaceId, expect.objectContaining({ username: 'miri' })))
  })

  it('shows what the mail server said and keeps the form open to fix it', async () => {
    vi.mocked(connectWorkspaceMailbox).mockRejectedValue(new Error('The mail server did not accept that username and password.'))
    renderCard()
    await fillForm({ email: 'miri@agency.com', host: 'mail.agency.com', password: 'wrong' })
    expect(await screen.findByText('The mail server did not accept that username and password.')).toBeInTheDocument()
    expect(screen.getByLabelText('Outgoing mail server')).toHaveValue('mail.agency.com')
  })

  it('says which address is in use and proves it with a test', async () => {
    vi.mocked(getWorkspaceMailboxConnection).mockResolvedValue(connected({ reply_to: 'hello@agency.com' }))
    vi.mocked(sendWorkspaceMailboxTest).mockResolvedValue({ status: 'sent', reason: null })
    renderCard()
    expect(await screen.findByText(/sent from miri@agency\.com, through mail\.agency\.com/u)).toBeInTheDocument()
    expect(screen.getByText(/Replies go to hello@agency\.com/u)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Send a test email' }))
    expect(await screen.findByText(/Test sent from miri@agency\.com to miri@agency\.com/u)).toBeInTheDocument()
  })

  it('explains a test the mail server refused', async () => {
    vi.mocked(getWorkspaceMailboxConnection).mockResolvedValue(connected())
    vi.mocked(sendWorkspaceMailboxTest).mockResolvedValue({ status: 'failed', reason: 'smtp_refused' })
    renderCard()
    fireEvent.click(await screen.findByRole('button', { name: 'Send a test email' }))
    expect(await screen.findByText(/Your mail server refused the test email/u)).toBeInTheDocument()
  })

  it('asks the owner for the password again when the server stopped accepting it', async () => {
    vi.mocked(getWorkspaceMailboxConnection).mockResolvedValue(connected({ connected: false, status: 'reconnect_needed', last_error: 'auth_refused' }))
    renderCard()
    expect(await screen.findByText('Password needed')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Update password' }))
    // Everything but the password is already filled in.
    expect(screen.getByLabelText('Your email address')).toHaveValue('miri@agency.com')
    expect(screen.getByLabelText('Outgoing mail server')).toHaveValue('mail.agency.com')
    expect(screen.getByLabelText('Mailbox password')).toHaveValue('')
  })

  it('disconnects after the owner confirms', async () => {
    vi.mocked(getWorkspaceMailboxConnection).mockResolvedValue(connected())
    vi.mocked(disconnectWorkspaceMailbox).mockResolvedValue(undefined)
    renderCard()
    fireEvent.click(await screen.findByRole('button', { name: 'Disconnect' }))
    expect(await screen.findByText('Disconnect miri@agency.com?')).toBeInTheDocument()
    fireEvent.click(screen.getAllByRole('button', { name: 'Disconnect' }).at(-1) as HTMLElement)
    await waitFor(() => expect(disconnectWorkspaceMailbox).toHaveBeenCalledWith(workspaceId))
  })

  it('shows an admin the address in use without anything to change', async () => {
    vi.mocked(getWorkspaceMailboxConnection).mockResolvedValue(connected({ can_manage: false }))
    renderCard()
    expect(await screen.findByText(/the owner's mailbox/u)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Send a test email' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Disconnect' })).not.toBeInTheDocument()
  })

  it('stays off the page while Gmail is the connected sender, and for people who cannot connect', async () => {
    vi.mocked(getWorkspaceMailboxConnection).mockResolvedValue(connection({ gmail_connected: true }))
    const first = renderCard()
    await waitFor(() => expect(getWorkspaceMailboxConnection).toHaveBeenCalled())
    await waitFor(() => expect(first.container).toBeEmptyDOMElement())
    first.unmount()

    vi.mocked(getWorkspaceMailboxConnection).mockResolvedValue(connection({ can_manage: false }))
    const second = renderCard()
    await waitFor(() => expect(getWorkspaceMailboxConnection).toHaveBeenCalledTimes(2))
    await waitFor(() => expect(second.container).toBeEmptyDOMElement())
  })
})
