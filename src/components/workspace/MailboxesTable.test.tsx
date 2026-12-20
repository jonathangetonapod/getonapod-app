import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { MailboxesTable } from '@/components/workspace/MailboxesTable'
import { WorkingClientContext } from '@/components/workspace/WorkingClientContext'
import {
  setWorkspaceMailboxClient,
  setWorkspaceMailboxesPaused,
  type WorkspaceMailboxAccount,
  type WorkspaceMailboxesResponse,
} from '@/services/workspaceCampaigns'

vi.mock('@/services/workspaceCampaigns', () => ({
  setWorkspaceMailboxClient: vi.fn().mockResolvedValue({ sender_accounts: [] }),
  setWorkspaceMailboxesPaused: vi.fn(),
}))

const workspaceId = '11111111-1111-4111-8111-111111111111'
const NOT_CONNECTED = 'Email Bison reports this mailbox as Not connected'
const CLIENTS = ['Northstar Capital', 'Bloom Health', 'Summit Advisory', 'Orbit Labs', 'Strata Partners', 'Daybreak Studio', 'Forma Design', 'Cove Media']
  .map((name, index) => ({ id: `client-${index + 1}`, name }))

function link(index: number) {
  const client = CLIENTS[index % CLIENTS.length]
  return { campaign_id: `campaign-${client.id}`, campaign_name: `${client.name} outreach`, campaign_status: 'active', client_id: client.id, client_name: client.name }
}

/**
 * The shape of the workspace this page was redesigned against: 160 mailboxes
 * on Email Bison, the same three both disconnected and without a client, a
 * daily limit of 25 each, and every tenth mailbox on two clients.
 */
function accounts(count = 160, overrides: (index: number) => Partial<WorkspaceMailboxAccount> = () => ({})): WorkspaceMailboxAccount[] {
  return Array.from({ length: count }, (_, index) => {
    const bad = index < 3
    return {
      email: `sender${String(index).padStart(3, '0')}@example.com`,
      first_name: null,
      last_name: null,
      status: bad ? -1 : 1,
      status_message: bad ? NOT_CONNECTED : null,
      warmup_status: index % 11 === 0 ? 0 : 1,
      daily_limit: 25,
      sent_today: bad ? null : 10,
      send_history: [],
      warmup_emails: bad ? null : 40,
      warmup_limit: null,
      health_score: bad ? 100 : 95,
      tags: [{ id: `tag-${index % 4}`, label: `Batch 0${(index % 4) + 1}`, description: null }],
      campaigns: bad ? [] : index % 10 === 5 ? [link(index), link(index + 1)] : [link(index)],
      ...overrides(index),
    }
  })
}

function payload(list = accounts(), extra: Partial<WorkspaceMailboxesResponse> = {}): WorkspaceMailboxesResponse {
  return {
    connected: true,
    provider: 'emailbison',
    provider_label: 'Email Bison',
    capabilities: { mailboxPause: false, mailboxSendHistory: false, sendingStatus: false, inbox: false, replies: false },
    provider_workspace_name: 'Agency Team',
    send_day_timezone: 'America/New_York',
    accounts: list,
    last_synced_at: new Date(Date.now() - 12 * 60_000).toISOString(),
    analytics_errors: [],
    ...extra,
  } as WorkspaceMailboxesResponse
}

interface RenderOptions {
  canManage?: boolean
  error?: Error | null
  workingClientId?: string | null
  onRetry?: () => void
}

function renderPage(data: WorkspaceMailboxesResponse | null = payload(), options: RenderOptions = {}) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={queryClient}>
      <WorkingClientContext.Provider value={{ workingClientId: options.workingClientId ?? null, setWorkingClient: vi.fn() }}>
        <MailboxesTable
          workspaceId={workspaceId}
          data={data ?? undefined}
          loading={false}
          error={options.error ?? null}
          onRetry={options.onRetry ?? vi.fn()}
          canManage={options.canManage ?? true}
          clients={CLIENTS as never}
          clientsError={null}
          onRetryClients={vi.fn()}
        />
      </WorkingClientContext.Provider>
    </QueryClientProvider>,
  )
}

const table = () => screen.getByRole('table', { name: 'Mailbox accounts' })
const mailboxRows = () => [...table().querySelectorAll('tr[data-mailbox]')] as HTMLElement[]
const view = (name: RegExp) => within(screen.getByRole('group', { name: 'Mailbox views' })).getByRole('button', { name })
const assignDialog = () => screen.getByTestId('mailbox-assign')

async function openMenu(trigger: HTMLElement) {
  trigger.focus()
  fireEvent.keyDown(trigger, { key: 'Enter', code: 'Enter' })
  return await screen.findByRole('menu')
}

// A full page is 50 rows with a menu each; jsdom renders that slowly when the
// whole suite runs in parallel, so this file gets more than the default 5s.
describe('MailboxesTable', { timeout: 30_000 }, () => {
  beforeEach(() => {
    vi.clearAllMocks()
    window.localStorage.clear()
    vi.mocked(setWorkspaceMailboxClient).mockResolvedValue({ sender_accounts: [] })
  })

  describe('overview', () => {
    it('counts 160 mailboxes with three overlapping issues once each', () => {
      renderPage()
      const status = screen.getByTestId('mailbox-status')
      expect(status).toHaveTextContent('157 of 160 connected')
      expect(status).toHaveTextContent('3 mailboxes can’t send')
      // The same three, not three more.
      expect(status).toHaveTextContent('All 3 are also unassigned.')
      expect(view(/All mailboxes/)).toHaveTextContent('160')
      expect(view(/Needs attention/)).toHaveTextContent('3')
      expect(view(/^Sending/)).toHaveTextContent('157')
      expect(view(/No client/)).toHaveTextContent('3')
    })

    it('sums sends and capacity over active mailboxes only, and names the reset time', () => {
      renderPage()
      const capacity = screen.getByTestId('mailbox-capacity')
      // 157 active × 10 sent, against 157 × 25: the three disconnected add nothing.
      expect(capacity).toHaveTextContent('1,570 / 3,925')
      expect(capacity).toHaveTextContent('40%')
      expect(capacity).toHaveTextContent('Resets at midnight ET')
    })

    it('shows a dash and "No data", never a zero, when the platform reports no send counts', () => {
      renderPage(payload(accounts(160, () => ({ sent_today: null }))))
      const capacity = screen.getByTestId('mailbox-capacity')
      expect(capacity).toHaveTextContent(/—No send counts reported \/ 3,925/)
      expect(capacity).toHaveTextContent('No data')
      expect(capacity).not.toHaveTextContent('0%')
      expect(within(mailboxRows()[3]).getByTitle('No send count reported. Daily limit 25')).toBeInTheDocument()
    })

    it('marks a total as a minimum when only some mailboxes reported', () => {
      renderPage(payload(accounts(160, (index) => (index >= 80 ? { sent_today: null } : {}))))
      const capacity = screen.getByTestId('mailbox-capacity')
      expect(capacity).toHaveTextContent('770 / 3,925')
      expect(capacity).toHaveTextContent('≥ 19%')
    })

    it('keeps a reported zero as a zero', () => {
      renderPage(payload(accounts(160, () => ({ sent_today: 0 }))))
      expect(screen.getByTestId('mailbox-capacity')).toHaveTextContent('0 / 3,925')
      expect(screen.getByTestId('mailbox-capacity')).toHaveTextContent('0%')
    })

    it('explains coverage from the percentage, with warmup kept separate', () => {
      renderPage()
      fireEvent.click(screen.getByRole('button', { name: /View sending volume and data coverage/ }))
      const info = screen.getByTestId('mailbox-info')
      expect(info).toHaveTextContent('1,570 sends reported across 157 of 157 active mailboxes')
      expect(info).toHaveTextContent('Warmup mail is counted separately')
    })

    it('scopes the overview and the list to the working client', () => {
      renderPage(payload(), { workingClientId: 'client-4' })
      const scoped = accounts().filter((account) => account.campaigns!.some((item) => item.client_id === 'client-4')).length
      expect(view(/All mailboxes/)).toHaveTextContent(String(scoped))
      expect(screen.getByTestId('mailbox-status')).toHaveTextContent('All mailboxes can send')
      fireEvent.click(view(/No client/))
      expect(screen.getByText('Unassigned mailboxes only appear under All clients.')).toBeInTheDocument()
    })
  })

  describe('table', () => {
    it('lists the mailboxes that cannot send first, with one status and no health score', () => {
      renderPage()
      const rows = mailboxRows()
      expect(rows).toHaveLength(50)
      for (const row of rows.slice(0, 3)) {
        expect(within(row).getByText('Disconnected')).toBeInTheDocument()
        // The warmup score still says 100; it is not shown for a mailbox that cannot send.
        expect(row).not.toHaveTextContent('100%')
        expect(within(row).getByText('Health is unavailable while this mailbox cannot send')).toBeInTheDocument()
        expect(row).not.toHaveTextContent(NOT_CONNECTED)
      }
      expect(within(rows[3]).getByText('Connected')).toBeInTheDocument()
      expect(rows[3]).toHaveTextContent('95%')
    })

    it('never shows an unreported health score as 0%, and keeps a real zero', () => {
      renderPage(payload(accounts(12, (index) => (index === 5 ? { health_score: null } : index === 6 ? { health_score: 0 } : {}))))
      const byEmail = (email: string) => mailboxRows().find((row) => row.dataset.mailbox === email)!
      expect(within(byEmail('sender005@example.com')).getByText('Health was not reported')).toBeInTheDocument()
      expect(byEmail('sender005@example.com')).not.toHaveTextContent('0%')
      expect(byEmail('sender006@example.com')).toHaveTextContent('0%')
    })

    it('tells warmup that is off, unreported and counted apart', () => {
      renderPage(payload(accounts(12, (index) => (index === 5 ? { warmup_emails: null } : index === 6 ? { warmup_emails: 0 } : {}))))
      const byEmail = (email: string) => mailboxRows().find((row) => row.dataset.mailbox === email)!
      expect(within(byEmail('sender011@example.com')).getByTitle('Not warming')).toHaveTextContent('Off')
      expect(within(byEmail('sender005@example.com')).getByTitle('Warming, with no count reported')).toBeInTheDocument()
      expect(within(byEmail('sender006@example.com')).getByTitle(/^0 warmup emails sent/)).toHaveTextContent('0')
    })

    it('switches views from the tabs without losing the overview', () => {
      renderPage()
      fireEvent.click(view(/Needs attention/))
      expect(mailboxRows()).toHaveLength(3)
      expect(screen.getByTestId('mailbox-status')).toHaveTextContent('157 of 160 connected')
      fireEvent.click(view(/No client/))
      expect(mailboxRows()).toHaveLength(3)
      fireEvent.click(view(/^Sending/))
      expect(screen.getByText('1–50 of 157 mailboxes')).toBeInTheDocument()
    })

    it('searches email, batch and client, focuses search on "/", and clears it on Escape', () => {
      renderPage()
      const search = screen.getByRole('textbox', { name: 'Search email, client, or batch' })
      fireEvent.keyDown(document.body, { key: '/' })
      expect(search).toHaveFocus()

      fireEvent.change(search, { target: { value: 'orbit labs' } })
      expect(mailboxRows().length).toBeGreaterThan(0)
      for (const row of mailboxRows()) expect(within(row).getByRole('button', { name: /Client for/ }).getAttribute('aria-label')).toContain('Orbit Labs')

      fireEvent.change(search, { target: { value: 'BATCH 03' } })
      expect(mailboxRows()[0]).toHaveTextContent('Batch 03')

      fireEvent.change(search, { target: { value: 'nothing-matches' } })
      expect(screen.getByText('No matching mailboxes')).toBeInTheDocument()
      fireEvent.keyDown(search, { key: 'Escape' })
      expect(search).toHaveValue('')
      expect(mailboxRows()).toHaveLength(50)
    })

    it('filters by warmup, shows the filter as a removable chip, and composes with the view', async () => {
      renderPage()
      const menu = await openMenu(screen.getByRole('button', { name: /Filters/ }))
      // No mailbox reports its host, so no provider filter is invented.
      expect(within(menu).queryByText('Provider')).not.toBeInTheDocument()
      fireEvent.click(within(menu).getByRole('menuitem', { name: /Not warming/ }))

      // Every eleventh mailbox has warmup off, plus the three that cannot send.
      const off = accounts().filter((account) => account.status !== 1 || account.warmup_status !== 1).length
      expect(screen.getByText(`1–${off} of ${off} mailboxes`)).toBeInTheDocument()
      fireEvent.click(view(/Needs attention/))
      expect(mailboxRows()).toHaveLength(3)
      fireEvent.click(screen.getByRole('button', { name: 'Remove filter: Not warming' }))
      fireEvent.click(view(/All mailboxes/))
      expect(screen.getByText('1–50 of 160 mailboxes')).toBeInTheDocument()
    })

    it('offers a provider filter once mailboxes report their host', async () => {
      renderPage(payload(accounts(12, (index) => ({ mail_host: index % 2 ? 'google' : 'microsoft' }))))
      const menu = await openMenu(screen.getByRole('button', { name: /Filters/ }))
      fireEvent.click(within(menu).getByRole('menuitem', { name: 'Microsoft' }))
      expect(mailboxRows()).toHaveLength(6)
      expect(mailboxRows()[0]).toHaveTextContent('Microsoft · Batch')
    })

    it('groups by client with a two-client mailbox listed once, and leaves a folded group out of select-all', async () => {
      renderPage(payload(accounts(40)))
      const menu = await openMenu(screen.getByRole('button', { name: 'Group by' }))
      fireEvent.click(within(menu).getByRole('menuitem', { name: 'Client' }))

      const ids = mailboxRows().map((row) => row.dataset.mailbox)
      expect(ids).toHaveLength(40)
      expect(new Set(ids).size).toBe(40)
      const both = [...table().querySelectorAll<HTMLElement>('.mbx-cluster button')]
        .find((button) => button.textContent?.startsWith('Daybreak Studio, Forma Design'))!
      expect(both).toHaveTextContent('1')

      fireEvent.click(both)
      expect(mailboxRows()).toHaveLength(39)
      fireEvent.click(screen.getByRole('checkbox', { name: 'Select all shown mailboxes' }))
      expect(screen.getByRole('region', { name: 'Bulk actions' })).toHaveTextContent('39 selected')
    })

    it('pages through every mailbox exactly once, and clears the selection on the way', () => {
      renderPage()
      const seen = new Set<string>()
      fireEvent.click(screen.getByRole('checkbox', { name: 'Select all shown mailboxes' }))
      expect(screen.getByRole('region', { name: 'Bulk actions' })).toHaveTextContent('50 selected')
      for (let page = 1; page <= 4; page += 1) {
        for (const row of mailboxRows()) seen.add(row.dataset.mailbox!)
        if (page < 4) fireEvent.click(screen.getByRole('button', { name: 'Next page' }))
        expect(screen.queryByRole('region', { name: 'Bulk actions' })).not.toBeInTheDocument()
      }
      expect(seen.size).toBe(160)
      expect(screen.getByText('151–160 of 160 mailboxes')).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Next page' })).toBeDisabled()
    })

    it('shows a partial selection as mixed and drops it when the search changes', () => {
      renderPage()
      fireEvent.click(screen.getByRole('checkbox', { name: 'Select sender004@example.com' }))
      const all = screen.getByRole('checkbox', { name: 'Select all shown mailboxes' }) as HTMLInputElement
      expect(all.indeterminate).toBe(true)
      fireEvent.change(screen.getByRole('textbox', { name: 'Search email, client, or batch' }), { target: { value: 'sender' } })
      expect(screen.queryByRole('region', { name: 'Bulk actions' })).not.toBeInTheDocument()
    })

    it('sorts by a column from its header, missing values last', () => {
      renderPage(payload(accounts(12, (index) => ({ sent_today: index < 3 ? null : index }))))
      fireEvent.click(within(table()).getByRole('button', { name: 'Sent today' }))
      expect(mailboxRows()[0].dataset.mailbox).toBe('sender011@example.com')
      expect(mailboxRows().slice(-3).map((row) => row.dataset.mailbox)).toEqual(['sender000@example.com', 'sender001@example.com', 'sender002@example.com'])
      expect(within(table()).getByRole('columnheader', { name: /Sent today/ })).toHaveAttribute('aria-sort', 'descending')
    })
  })

  describe('details', () => {
    it('reviews the three blocked mailboxes in one panel, with the provider message and what to do', () => {
      renderPage()
      fireEvent.change(screen.getByRole('textbox', { name: 'Search email, client, or batch' }), { target: { value: 'batch 02' } })
      fireEvent.click(screen.getByRole('button', { name: 'Review issues' }))

      const panel = screen.getByTestId('mailbox-details')
      expect(within(panel).getByRole('heading', { name: 'Sending issue' })).toBeInTheDocument()
      expect(panel).toHaveTextContent('sender000@example.com')
      // The queue is every blocked mailbox in scope, not the searched list.
      expect(panel).toHaveTextContent('1 of 3')
      expect(panel).toHaveTextContent(NOT_CONNECTED)
      expect(panel).toHaveTextContent('Reconnect this address in Email Bison, then refresh Mailboxes')
      expect(panel).toHaveTextContent('Assigning a client won’t reconnect this mailbox.')
      expect(within(panel).getByRole('button', { name: 'Previous' })).toBeDisabled()

      fireEvent.click(within(panel).getByRole('button', { name: 'Next issue' }))
      expect(screen.getByTestId('mailbox-details')).toHaveTextContent('sender001@example.com')
      fireEvent.click(within(screen.getByTestId('mailbox-details')).getByRole('button', { name: 'Next issue' }))
      expect(screen.getByTestId('mailbox-details')).toHaveTextContent('3 of 3')
      fireEvent.click(within(screen.getByTestId('mailbox-details')).getByRole('button', { name: 'Done' }))

      // Closing leaves the list exactly as it was.
      expect(screen.queryByTestId('mailbox-details')).not.toBeInTheDocument()
      expect(screen.getByRole('textbox', { name: 'Search email, client, or batch' })).toHaveValue('batch 02')
    })

    it('opens a row on the list it was clicked in and shows every client', () => {
      renderPage()
      fireEvent.click(view(/^Sending/))
      fireEvent.click(screen.getByRole('button', { name: 'View sender005@example.com' }))
      const panel = screen.getByTestId('mailbox-details')
      expect(within(panel).getByRole('heading', { name: 'Mailbox details' })).toBeInTheDocument()
      expect(panel).toHaveTextContent('3 of 157')
      expect(panel).toHaveTextContent('Daybreak Studio')
      expect(panel).toHaveTextContent('Forma Design')
      expect(panel).toHaveTextContent('Email Bison · Batch 02')
      expect(within(panel).getByRole('button', { name: 'Next mailbox' })).toBeInTheDocument()
    })

    it('offers the addresses to copy by hand when the clipboard refuses', async () => {
      Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: vi.fn().mockRejectedValue(new Error('denied')) } })
      renderPage()
      fireEvent.click(screen.getByRole('checkbox', { name: 'Select sender004@example.com' }))
      fireEvent.click(screen.getByRole('checkbox', { name: 'Select sender005@example.com' }))
      fireEvent.click(within(screen.getByRole('region', { name: 'Bulk actions' })).getByRole('button', { name: 'Copy emails' }))
      expect(await screen.findByRole('textbox', { name: 'Email addresses' })).toHaveValue('sender004@example.com\nsender005@example.com')
    })
  })

  describe('assignment', () => {
    it('assigns one blocked mailbox, moving the unassigned count and not the blocked one', async () => {
      const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
      const key = ['tenant', 'user', 'workspace', workspaceId, 'mailboxes']
      queryClient.setQueryData(key, payload())
      const Page = () => (
        <MailboxesTable
          workspaceId={workspaceId}
          data={queryClient.getQueryData<WorkspaceMailboxesResponse>(key)}
          loading={false}
          error={null}
          onRetry={vi.fn()}
          canManage
          clients={CLIENTS as never}
          clientsError={null}
          onRetryClients={vi.fn()}
        />
      )
      const { rerender } = render(<QueryClientProvider client={queryClient}><Page /></QueryClientProvider>)

      fireEvent.click(screen.getByRole('button', { name: 'Client for sender000@example.com: Unassigned' }))
      expect(assignDialog()).toHaveTextContent('Assigning a client won’t reconnect it.')
      fireEvent.click(within(assignDialog()).getByRole('checkbox', { name: /Bloom Health/ }))
      expect(assignDialog()).toHaveTextContent('1 mailbox will change.')
      fireEvent.click(within(assignDialog()).getByRole('button', { name: 'Save changes' }))

      await waitFor(() => expect(setWorkspaceMailboxClient).toHaveBeenCalledWith({
        workspaceId, clientId: 'client-2', email: 'sender000@example.com', assigned: true,
      }))
      await waitFor(() => expect(screen.queryByTestId('mailbox-assign')).not.toBeInTheDocument())
      rerender(<QueryClientProvider client={queryClient}><Page /></QueryClientProvider>)

      const status = screen.getByTestId('mailbox-status')
      // Still blocked: only a refresh from the platform can say otherwise.
      expect(status).toHaveTextContent('3 mailboxes can’t send')
      expect(status).toHaveTextContent('2 also need a client.')
      expect(view(/No client/)).toHaveTextContent('2')
      expect(view(/Needs attention/)).toHaveTextContent('3')
    })

    it('preselects a mailbox’s clients and confirms before taking one away', async () => {
      renderPage()
      fireEvent.click(screen.getByRole('button', { name: 'Client for sender005@example.com: Daybreak Studio, Forma Design' }))
      expect(within(assignDialog()).getByRole('checkbox', { name: /Daybreak Studio/ })).toBeChecked()
      expect(within(assignDialog()).getByRole('checkbox', { name: /Forma Design/ })).toBeChecked()
      expect(within(assignDialog()).getByRole('button', { name: 'Save changes' })).toBeDisabled()

      fireEvent.click(within(assignDialog()).getByRole('checkbox', { name: /Forma Design/ }))
      fireEvent.click(within(assignDialog()).getByRole('button', { name: 'Save changes' }))
      expect(within(assignDialog()).getByRole('heading', { name: 'Remove clients?' })).toBeInTheDocument()
      expect(setWorkspaceMailboxClient).not.toHaveBeenCalled()
      // There is no undo to offer, so none is shown.
      expect(screen.queryByRole('button', { name: /Undo/ })).not.toBeInTheDocument()

      fireEvent.click(within(assignDialog()).getByRole('button', { name: 'Remove and save' }))
      await waitFor(() => expect(setWorkspaceMailboxClient).toHaveBeenCalledTimes(1))
      // Only the client taken away is written; Daybreak Studio is not touched.
      expect(setWorkspaceMailboxClient).toHaveBeenCalledWith({ workspaceId, clientId: 'client-7', email: 'sender005@example.com', assigned: false })
    })

    it('adds a client to a selection by default, keeping what each mailbox already has', async () => {
      renderPage()
      for (const email of ['sender003@example.com', 'sender004@example.com', 'sender005@example.com']) {
        fireEvent.click(screen.getByRole('checkbox', { name: `Select ${email}` }))
      }
      fireEvent.click(within(screen.getByRole('region', { name: 'Bulk actions' })).getByRole('button', { name: 'Assign clients' }))
      expect(within(assignDialog()).getByRole('button', { name: 'Add' })).toHaveAttribute('aria-pressed', 'true')
      expect(assignDialog()).toHaveTextContent('3 selected mailboxes')

      // sender004 already sends for Strata Partners, so two mailboxes change, not three.
      fireEvent.click(within(assignDialog()).getByRole('checkbox', { name: /Strata Partners/ }))
      expect(assignDialog()).toHaveTextContent('2 mailboxes will change.')
      fireEvent.click(within(assignDialog()).getByRole('button', { name: 'Update 2 mailboxes' }))

      await waitFor(() => expect(setWorkspaceMailboxClient).toHaveBeenCalledTimes(2))
      const calls = vi.mocked(setWorkspaceMailboxClient).mock.calls.map(([input]) => input)
      expect(calls.every((input) => input.assigned && input.clientId === 'client-5')).toBe(true)
      expect(calls.map((input) => input.email)).toEqual(['sender003@example.com', 'sender005@example.com'])
    })

    it('requires confirmation before replacing assignments, and says how many end with no client', async () => {
      renderPage()
      for (const email of ['sender003@example.com', 'sender004@example.com']) {
        fireEvent.click(screen.getByRole('checkbox', { name: `Select ${email}` }))
      }
      fireEvent.click(within(screen.getByRole('region', { name: 'Bulk actions' })).getByRole('button', { name: 'Assign clients' }))
      fireEvent.click(within(assignDialog()).getByRole('button', { name: 'Replace' }))
      expect(assignDialog()).toHaveTextContent('2 mailboxes will change. 2 will have no client.')

      fireEvent.click(within(assignDialog()).getByRole('checkbox', { name: /Cove Media/ }))
      fireEvent.click(within(assignDialog()).getByRole('button', { name: 'Update 2 mailboxes' }))
      expect(within(assignDialog()).getByRole('heading', { name: 'Replace client assignments?' })).toBeInTheDocument()
      expect(assignDialog()).toHaveTextContent('will send only for Cove Media')
      expect(setWorkspaceMailboxClient).not.toHaveBeenCalled()

      fireEvent.click(within(assignDialog()).getByRole('button', { name: 'Go back' }))
      fireEvent.click(within(assignDialog()).getByRole('button', { name: 'Update 2 mailboxes' }))
      fireEvent.click(within(assignDialog()).getByRole('button', { name: 'Replace assignments' }))
      // Each mailbox gains Cove Media before it loses its old client.
      await waitFor(() => expect(setWorkspaceMailboxClient).toHaveBeenCalledTimes(4))
      expect(vi.mocked(setWorkspaceMailboxClient).mock.calls.map(([input]) => [input.email, input.clientId, input.assigned])).toEqual([
        ['sender003@example.com', 'client-8', true],
        ['sender003@example.com', 'client-4', false],
        ['sender004@example.com', 'client-8', true],
        ['sender004@example.com', 'client-5', false],
      ])
    })

    it('reports the mailboxes that failed, keeps them selected, and retries only those', async () => {
      vi.mocked(setWorkspaceMailboxClient).mockImplementation(async ({ email }) => {
        if (email === 'sender004@example.com') throw new Error('This mailbox cannot send right now.')
        return { sender_accounts: [] }
      })
      renderPage()
      for (const email of ['sender003@example.com', 'sender004@example.com', 'sender006@example.com']) {
        fireEvent.click(screen.getByRole('checkbox', { name: `Select ${email}` }))
      }
      fireEvent.click(within(screen.getByRole('region', { name: 'Bulk actions' })).getByRole('button', { name: 'Assign clients' }))
      fireEvent.click(within(assignDialog()).getByRole('checkbox', { name: /Northstar Capital/ }))
      fireEvent.click(within(assignDialog()).getByRole('button', { name: 'Update 3 mailboxes' }))

      expect(await within(assignDialog()).findByRole('heading', { name: 'Some changes were not saved' })).toBeInTheDocument()
      expect(assignDialog()).toHaveTextContent('sender004@example.com')
      expect(assignDialog()).toHaveTextContent('Northstar Capital: This mailbox cannot send right now.')
      // Behind the dialog, so hidden from the accessibility tree for now.
      expect(screen.getByRole('region', { name: 'Bulk actions', hidden: true })).toHaveTextContent('1 selected')

      vi.mocked(setWorkspaceMailboxClient).mockClear()
      vi.mocked(setWorkspaceMailboxClient).mockResolvedValue({ sender_accounts: [] })
      fireEvent.click(within(assignDialog()).getByRole('button', { name: 'Retry 1 failed mailbox' }))
      await waitFor(() => expect(screen.queryByTestId('mailbox-assign')).not.toBeInTheDocument())
      expect(vi.mocked(setWorkspaceMailboxClient).mock.calls.map(([input]) => input.email)).toEqual(['sender004@example.com'])
    })

    it('never has two assignment writes in flight', async () => {
      let finishFirst: () => void = () => undefined
      vi.mocked(setWorkspaceMailboxClient)
        .mockImplementationOnce(() => new Promise((resolve) => { finishFirst = () => resolve({ sender_accounts: [] }) }))
        .mockResolvedValue({ sender_accounts: [] })
      renderPage()
      for (const email of ['sender003@example.com', 'sender006@example.com']) {
        fireEvent.click(screen.getByRole('checkbox', { name: `Select ${email}` }))
      }
      fireEvent.click(within(screen.getByRole('region', { name: 'Bulk actions' })).getByRole('button', { name: 'Assign clients' }))
      fireEvent.click(within(assignDialog()).getByRole('checkbox', { name: /Northstar Capital/ }))
      fireEvent.click(within(assignDialog()).getByRole('button', { name: 'Update 2 mailboxes' }))

      await waitFor(() => expect(setWorkspaceMailboxClient).toHaveBeenCalledTimes(1))
      // Each write reads a campaign's sender list and writes it back whole.
      await new Promise((resolve) => setTimeout(resolve, 50))
      expect(setWorkspaceMailboxClient).toHaveBeenCalledTimes(1)
      finishFirst()
      await waitFor(() => expect(setWorkspaceMailboxClient).toHaveBeenCalledTimes(2))
    })

    it('gives a read-only member the list and the details, and nothing that changes an assignment', async () => {
      renderPage(payload(), { canManage: false })
      expect(screen.queryByRole('button', { name: /Client for/ })).not.toBeInTheDocument()
      expect(mailboxRows()[0]).toHaveTextContent('Unassigned')
      fireEvent.click(screen.getByRole('checkbox', { name: 'Select sender004@example.com' }))
      const bar = screen.getByRole('region', { name: 'Bulk actions' })
      expect(within(bar).queryByRole('button', { name: 'Assign clients' })).not.toBeInTheDocument()
      expect(within(bar).getByRole('button', { name: 'Copy emails' })).toBeInTheDocument()

      const menu = await openMenu(screen.getByRole('button', { name: 'Actions for sender004@example.com' }))
      expect(within(menu).queryByRole('menuitem', { name: 'Assign to clients' })).not.toBeInTheDocument()
      fireEvent.click(within(menu).getByRole('menuitem', { name: 'View details' }))
      expect(within(screen.getByTestId('mailbox-details')).queryByRole('button', { name: /Edit clients|Assign client/ })).not.toBeInTheDocument()
    })
  })

  describe('sending platform', () => {
    it('offers no pause where the platform cannot pause one mailbox, and says where to manage it', async () => {
      renderPage()
      fireEvent.click(screen.getByRole('checkbox', { name: 'Select sender004@example.com' }))
      const bar = screen.getByRole('region', { name: 'Bulk actions' })
      expect(within(bar).queryByRole('button', { name: 'Pause' })).not.toBeInTheDocument()
      expect(screen.getByText(/Manage daily history in Email Bison\./)).toBeInTheDocument()

      fireEvent.click(screen.getByRole('button', { name: 'Learn more' }))
      expect(screen.getByTestId('mailbox-info')).toHaveTextContent('Email Bison does not let this page read daily send counts')
      expect(screen.getByTestId('mailbox-info')).toHaveTextContent('Assigning a client does not repair a connection')
    })

    it('pauses a selection where the platform can', async () => {
      vi.mocked(setWorkspaceMailboxesPaused).mockImplementation(async ({ emails }) => ({ paused: true, updated: emails, failed: [] }))
      renderPage(payload(accounts(12), {
        provider: 'instantly',
        provider_label: 'Instantly',
        capabilities: { mailboxPause: true, mailboxSendHistory: true, sendingStatus: true, inbox: true, replies: true },
      } as Partial<WorkspaceMailboxesResponse>))
      fireEvent.click(screen.getByRole('checkbox', { name: 'Select all shown mailboxes' }))
      fireEvent.click(within(screen.getByRole('region', { name: 'Bulk actions' })).getByRole('button', { name: 'Pause' }))
      await waitFor(() => expect(setWorkspaceMailboxesPaused).toHaveBeenCalledTimes(1))
      expect(vi.mocked(setWorkspaceMailboxesPaused).mock.calls[0][0].emails).toHaveLength(12)
      // Done rows leave the selection, so a second action cannot reach them unseen.
      await waitFor(() => expect(screen.queryByRole('region', { name: 'Bulk actions' })).not.toBeInTheDocument())
    })

    it('says when and where it synced', () => {
      renderPage()
      expect(screen.getByTestId('mailbox-sync-status')).toHaveTextContent('Email Bison · Synced 12 min ago')
    })

    it('keeps the last list and its sync time when a refresh fails, and offers a retry', () => {
      const onRetry = vi.fn()
      renderPage(payload(), { error: new Error('Email Bison did not answer.'), onRetry })
      const alert = screen.getByRole('alert')
      expect(alert).toHaveTextContent('Mailboxes could not be refreshed. Email Bison did not answer. Showing the list as last synced 12 min ago.')
      expect(screen.getByTestId('mailbox-sync-status')).toHaveTextContent('Synced 12 min ago')
      expect(mailboxRows()).toHaveLength(50)
      fireEvent.click(within(alert).getByRole('button', { name: 'Retry' }))
      expect(onRetry).toHaveBeenCalledTimes(1)
    })

    it('says a failed first load is a failure, not an empty workspace', () => {
      renderPage(null, { error: new Error('The request timed out.') })
      expect(screen.getByRole('alert')).toHaveTextContent('The request timed out.')
      expect(screen.getByText('No mailbox list to show')).toBeInTheDocument()
      expect(screen.queryByText('No sending platform is connected')).not.toBeInTheDocument()
    })

    it('does not call a disconnected workspace Instantly, and keeps the name after a disconnect', () => {
      const { unmount } = renderPage({ connected: false, provider: null, provider_label: null, provider_workspace_name: null, accounts: [], last_synced_at: null, analytics_errors: [] })
      expect(screen.getByText('No sending platform is connected')).toBeInTheDocument()
      expect(screen.getByTestId('mailboxes-page')).not.toHaveTextContent(/Instantly ·/)
      unmount()

      renderPage({ connected: false, provider: 'emailbison', provider_label: 'Email Bison', provider_workspace_name: 'Agency Team', accounts: [], last_synced_at: new Date(Date.now() - 3 * 60 * 60_000).toISOString(), analytics_errors: [] })
      expect(screen.getByTestId('mailbox-sync-status')).toHaveTextContent('Email Bison · Last synced 3 hr ago')
    })
  })
})
