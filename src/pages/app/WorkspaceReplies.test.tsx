import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { toast } from 'sonner'
import { useAuth } from '@/contexts/AuthContext'
import WorkspaceReplies from '@/pages/app/WorkspaceReplies'
import { createHostRelationship } from '@/services/hostRelationships'
import {
  getWorkspaceMailboxes, getWorkspaceRecentReplies, type WorkspaceRecentReply, type WorkspaceRecentRepliesResponse,
} from '@/services/workspaceCampaigns'

vi.mock('@/contexts/AuthContext', () => ({ useAuth: vi.fn() }))
vi.mock('@/components/workspace/WorkspaceLayout', () => ({
  WorkspaceLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}))
vi.mock('@/services/adminWorkspaces', () => ({ getAdminWorkspaceView: vi.fn() }))
vi.mock('@/services/hostRelationships', () => ({ createHostRelationship: vi.fn() }))
vi.mock('@/services/workspaceCampaigns', () => ({ getWorkspaceRecentReplies: vi.fn(), getWorkspaceMailboxes: vi.fn() }))
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))

const mockedUseAuth = vi.mocked(useAuth)
const mockedReplies = vi.mocked(getWorkspaceRecentReplies)
const mockedMailboxes = vi.mocked(getWorkspaceMailboxes)
const mockedCreate = vi.mocked(createHostRelationship)

const workspaceId = '11111111-1111-4111-8111-111111111111'
const clientId = '22222222-2222-4222-8222-222222222222'
const otherClientId = '33333333-3333-4333-8333-333333333333'

const reply = (overrides: Partial<WorkspaceRecentReply>): WorkspaceRecentReply => ({
  id: 'reply-1',
  provider_campaign_id: 'campaign-1',
  from_email: 'morgan@show.fm',
  from_name: 'Morgan Host',
  subject: 'Re: an idea',
  body_text: 'Happy to have Taylor on in January.\n\nOn Mon, Nov 17, 2026 at 9:00 AM Sam <sam@agency.com> wrote:\n> Would Taylor fit Founder Stories?',
  received_at: '2026-11-20T10:00:00Z',
  automated: false,
  interested: true,
  target: {
    id: 'target-1',
    shortlist_podcast_id: 'shortlist-1',
    podcast_id: 'podscan-123',
    podcast_name: 'Founder Stories',
    host_name: 'Morgan Host',
  },
  client: { id: clientId, name: 'Taylor Client' },
  relationship_podcast_id: null,
  ...overrides,
})

const response = (replies: WorkspaceRecentReply[]): WorkspaceRecentRepliesResponse => ({
  supported: true,
  provider_label: 'Instantly',
  truncated: false,
  failed_campaigns: 0,
  checked_at: '2026-11-23T10:00:00Z',
  replies,
})

const defaultReplies = () => [
  reply({}),
  reply({
    id: 'reply-2',
    from_email: 'sam@other.fm',
    from_name: 'Sam Other',
    body_text: 'Already booked, thanks.',
    received_at: '2026-11-19T10:00:00Z',
    interested: null,
    target: { id: 'target-2', shortlist_podcast_id: 'shortlist-2', podcast_id: 'podscan-456', podcast_name: 'Other Show', host_name: 'Sam Other' },
    client: { id: otherClientId, name: 'Jordan Client' },
    relationship_podcast_id: 'podscan-456',
  }),
  reply({ id: 'reply-3', subject: 'Out of office', body_text: 'I am out of office.', received_at: '2026-11-18T10:00:00Z', automated: true, interested: null }),
]

let currentSearch = ''
const LocationProbe = () => {
  currentSearch = useLocation().search
  return null
}

function setDesktop(desktop: boolean) {
  vi.mocked(window.matchMedia).mockImplementation((query: string) => ({
    matches: desktop && query.includes('min-width: 1024px'),
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }))
}

function renderPage() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={['/app/replies']} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <WorkspaceReplies />
        <LocationProbe />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

const list = () => screen.getByRole('list', { name: 'Replies' })
const detail = () => screen.getByRole('region', { name: 'Selected conversation' })
const viewTab = (name: RegExp) => screen.getByRole('button', { name })
const rowFor = (title: string) => within(list()).getByText(title).closest('button') as HTMLButtonElement

async function chooseClient(name: string) {
  fireEvent.click(screen.getByRole('combobox', { name: 'Client' }))
  fireEvent.click(await screen.findByRole('option', { name }))
  // Radix hands focus back to the trigger on a timer; let it land first.
  await act(() => new Promise((done) => setTimeout(done, 0)))
}

describe('WorkspaceReplies', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    setDesktop(true)
    mockedUseAuth.mockReturnValue({
      user: { id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', email: 'owner@agency.com' },
      workspace: { id: workspaceId, name: 'Acme Workspace' },
      membership: { role: 'owner' },
      isPlatformAdmin: false,
    } as never)
    mockedReplies.mockResolvedValue(response(defaultReplies()))
    mockedMailboxes.mockResolvedValue({ connected: true, provider_workspace_name: null, accounts: [], last_synced_at: null, analytics_errors: [] })
    mockedCreate.mockResolvedValue({ podcast_id: 'podscan-123', created: true })
  })

  describe('on desktop', () => {
    it('shows the queue beside the newest reply, with its quoted history folded away', async () => {
      renderPage()
      expect(await screen.findByRole('list', { name: 'Replies' })).toBeInTheDocument()
      expect(mockedReplies).toHaveBeenCalledWith(workspaceId, { limit: 200 })
      expect(within(list()).getByText('Founder Stories')).toBeInTheDocument()
      expect(within(list()).getByText('Other Show')).toBeInTheDocument()
      // Automatic replies wait behind the filter.
      expect(within(list()).queryByText('I am out of office.')).not.toBeInTheDocument()

      const pane = detail()
      expect(within(pane).getByRole('heading', { level: 2, name: 'Founder Stories' })).toBeInTheDocument()
      expect(within(pane).getByText('Happy to have Taylor on in January.')).toBeInTheDocument()
      const history = within(pane).getByText('Earlier messages').closest('details') as HTMLDetailsElement
      expect(history.open).toBe(false)
      expect(within(history).getByText(/Would Taylor fit Founder Stories\?/)).toBeInTheDocument()
      expect(within(pane).getByRole('link', { name: 'View campaign' }))
        .toHaveAttribute('href', `/app/client-campaigns/${clientId}?tab=replies&reply_podcast=shortlist-1`)

      fireEvent.click(rowFor('Other Show'))
      expect(within(detail()).getByRole('heading', { level: 2, name: 'Other Show' })).toBeInTheDocument()
      expect(within(detail()).getByRole('link', { name: 'View campaign' }))
        .toHaveAttribute('href', `/app/client-campaigns/${otherClientId}?tab=replies&reply_podcast=shortlist-2`)
      // Desktop selection does not touch history.
      expect(currentSearch).toBe('')
    })

    it('renders mail as text, never markup', async () => {
      mockedReplies.mockResolvedValue(response([reply({ body_text: '<img src=x onerror="alert(1)">Hello <b>there</b>' })]))
      const { container } = renderPage()
      expect(await within(await screen.findByRole('region', { name: 'Selected conversation' }))
        .findByText('<img src=x onerror="alert(1)">Hello <b>there</b>')).toBeInTheDocument()
      expect(container.querySelector('img')).toBeNull()
      expect(container.querySelector('b')).toBeNull()
    })

    it('uses one client scope for the queue, the search and every view count', async () => {
      renderPage()
      await screen.findByRole('list', { name: 'Replies' })
      expect(viewTab(/^All replies/)).toHaveTextContent('2')
      expect(viewTab(/^Interested/)).toHaveTextContent('1')
      expect(viewTab(/^Not in Relationships/)).toHaveTextContent('1')
      expect(viewTab(/^In Relationships/)).toHaveTextContent('1')

      await chooseClient('Jordan Client')
      expect(within(list()).queryByText('Founder Stories')).not.toBeInTheDocument()
      expect(within(list()).getByText('Other Show')).toBeInTheDocument()
      expect(viewTab(/^All replies/)).toHaveTextContent('1')
      expect(viewTab(/^Interested/)).toHaveTextContent('0')
      expect(viewTab(/^In Relationships/)).toHaveTextContent('1')
      expect(within(detail()).getByRole('heading', { level: 2, name: 'Other Show' })).toBeInTheDocument()

      // Searching for another client's host inside this scope finds nothing.
      fireEvent.change(screen.getByLabelText('Search replies'), { target: { value: 'Morgan' } })
      expect(screen.queryByRole('list', { name: 'Replies' })).not.toBeInTheDocument()
      expect(screen.getByText('No matching conversations')).toBeInTheDocument()
      expect(viewTab(/^All replies/)).toHaveTextContent('0')
      expect(screen.getByText('0 conversations')).toBeInTheDocument()
      expect(screen.getByText('Select a conversation to read its reply.')).toBeInTheDocument()

      fireEvent.click(screen.getByRole('button', { name: 'Show all replies' }))
      expect(within(list()).getByText('Founder Stories')).toBeInTheDocument()
      expect(screen.getByRole('combobox', { name: 'Client' })).toHaveTextContent('All clients')
    })

    it('searches by what the host said', async () => {
      renderPage()
      await screen.findByRole('list', { name: 'Replies' })
      fireEvent.change(screen.getByLabelText('Search replies'), { target: { value: 'already booked' } })
      expect(within(list()).queryByText('Founder Stories')).not.toBeInTheDocument()
      expect(within(list()).getByText('Other Show')).toBeInTheDocument()
      expect(viewTab(/^All replies/)).toHaveTextContent('1')
    })

    it('includes automatic replies only when asked, and counts them accurately', async () => {
      renderPage()
      await screen.findByRole('list', { name: 'Replies' })
      fireEvent.click(screen.getByRole('button', { name: 'Filter replies' }))
      const include = screen.getByRole('checkbox', { name: 'Include automatic replies (1)' })
      fireEvent.click(include)
      expect(viewTab(/^All replies/)).toHaveTextContent('3')
      expect(within(list()).getByText('I am out of office.')).toBeInTheDocument()
      fireEvent.click(within(list()).getByText('I am out of office.'))
      // An out-of-office is read, not saved.
      expect(within(detail()).getByText(/Automatic reply ·/)).toBeInTheDocument()
      expect(within(detail()).queryByRole('button', { name: 'Add to Relationships' })).not.toBeInTheDocument()
    })

    it('links hosts already in Relationships instead of offering to add them', async () => {
      renderPage()
      await screen.findByRole('list', { name: 'Replies' })
      fireEvent.click(viewTab(/^In Relationships/))
      expect(within(list()).getByText('Other Show')).toBeInTheDocument()
      expect(within(list()).queryByText('Founder Stories')).not.toBeInTheDocument()
      expect(within(detail()).getByRole('link', { name: 'In Relationships' }))
        .toHaveAttribute('href', '/app/relationships?open=podscan-456')
      expect(within(detail()).queryByRole('button', { name: 'Add to Relationships' })).not.toBeInTheDocument()
    })

    it('saves a host once, however many times it is clicked, and confirms only after the server answers', async () => {
      let resolve: (value: { podcast_id: string; created: boolean }) => void = () => undefined
      mockedCreate.mockReturnValue(new Promise((done) => { resolve = done }))
      // The same host also answered a second campaign.
      mockedReplies.mockResolvedValue(response([
        reply({}),
        reply({ id: 'reply-4', provider_campaign_id: 'campaign-2', received_at: '2026-11-15T10:00:00Z', body_text: 'Following up.' }),
      ]))
      renderPage()
      const button = await within(await screen.findByRole('region', { name: 'Selected conversation' }))
        .findByRole('button', { name: 'Add to Relationships' })
      fireEvent.click(button)
      fireEvent.click(button)
      expect(within(detail()).getByRole('button', { name: 'Adding to Relationships…' })).toBeDisabled()
      // The other reply from the same host cannot start a second save either.
      fireEvent.click(within(list()).getByText('Following up.'))
      fireEvent.click(within(detail()).getByRole('button', { name: 'Adding to Relationships…' }))
      await waitFor(() => expect(mockedCreate).toHaveBeenCalled())
      await act(() => new Promise((done) => setTimeout(done, 0)))
      expect(mockedCreate).toHaveBeenCalledTimes(1)
      expect(mockedCreate).toHaveBeenCalledWith(workspaceId, {
        podcastId: 'podscan-123',
        podcastName: 'Founder Stories',
        hostName: 'Morgan Host',
        contactEmail: 'morgan@show.fm',
      })
      expect(toast.success).not.toHaveBeenCalled()
      expect(within(detail()).queryByRole('link', { name: 'In Relationships' })).not.toBeInTheDocument()

      await act(async () => resolve({ podcast_id: 'podscan-123', created: true }))
      expect(within(detail()).getByRole('link', { name: 'In Relationships' }))
        .toHaveAttribute('href', '/app/relationships?open=podscan-123')
      expect(within(detail()).getByText('Morgan Host was added to Relationships.')).toBeInTheDocument()
      expect(toast.success).toHaveBeenCalledTimes(1)
      expect(viewTab(/^In Relationships/)).toHaveTextContent('2')
      expect(viewTab(/^Not in Relationships/)).toHaveTextContent('0')
      fireEvent.click(within(list()).getByText('Happy to have Taylor on in January.'))
      expect(within(detail()).getByRole('link', { name: 'In Relationships' })).toBeInTheDocument()
      expect(mockedCreate).toHaveBeenCalledTimes(1)
    })

    it('says when the host was already in Relationships', async () => {
      mockedCreate.mockResolvedValue({ podcast_id: 'podscan-123', created: false })
      renderPage()
      fireEvent.click(await within(await screen.findByRole('region', { name: 'Selected conversation' }))
        .findByRole('button', { name: 'Add to Relationships' }))
      expect(await within(detail()).findByText('Morgan Host was already in Relationships.')).toBeInTheDocument()
    })

    it('shows a failed save and lets it be tried again', async () => {
      mockedCreate.mockRejectedValueOnce(new Error('The relationship could not be created.'))
      renderPage()
      fireEvent.click(await within(await screen.findByRole('region', { name: 'Selected conversation' }))
        .findByRole('button', { name: 'Add to Relationships' }))
      expect(await within(detail()).findByRole('alert')).toHaveTextContent('The relationship could not be created.')
      expect(toast.error).toHaveBeenCalledWith('The relationship could not be created.')
      expect(within(detail()).queryByRole('link', { name: 'In Relationships' })).not.toBeInTheDocument()

      fireEvent.click(within(detail()).getByRole('button', { name: 'Try again' }))
      expect(await within(detail()).findByRole('link', { name: 'In Relationships' })).toBeInTheDocument()
      expect(within(detail()).queryByRole('alert')).not.toBeInTheDocument()
      expect(mockedCreate).toHaveBeenCalledTimes(2)
    })

    it('shows members the replies without the add button', async () => {
      mockedUseAuth.mockReturnValue({
        user: { id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' },
        workspace: { id: workspaceId, name: 'Acme Workspace' },
        membership: { role: 'member' },
        isPlatformAdmin: false,
      } as never)
      renderPage()
      expect(await within(await screen.findByRole('region', { name: 'Selected conversation' }))
        .findByText('Happy to have Taylor on in January.')).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Add to Relationships' })).not.toBeInTheDocument()
      expect(within(detail()).getByRole('link', { name: 'View campaign' })).toBeInTheDocument()
    })

    it('marks mail from the team\'s own mailboxes and does not offer to save it', async () => {
      mockedMailboxes.mockResolvedValue({
        connected: true, provider_workspace_name: null, last_synced_at: null, analytics_errors: [],
        accounts: [{ email: 'Sam@Agency.com' } as never],
      })
      mockedReplies.mockResolvedValue(response([
        reply({ id: 'team-1', from_email: 'sam@agency.com', from_name: 'Sam', target: null, interested: null, body_text: 'Looping in Taylor.' }),
      ]))
      renderPage()
      expect(await within(await screen.findByRole('region', { name: 'Selected conversation' }))
        .findByText(/Your team ·/)).toBeInTheDocument()
      // No show is known, so the sender stands in for it.
      expect(within(detail()).getByRole('heading', { level: 2, name: 'Sam' })).toBeInTheDocument()
      expect(within(detail()).queryByRole('button', { name: 'Add to Relationships' })).not.toBeInTheDocument()
      expect(viewTab(/^Not in Relationships/)).toHaveTextContent('0')
    })

    it('keeps working when the mailbox list cannot be read', async () => {
      mockedMailboxes.mockRejectedValue(new Error('nope'))
      renderPage()
      expect(await within(await screen.findByRole('region', { name: 'Selected conversation' }))
        .findByRole('button', { name: 'Add to Relationships' })).toBeInTheDocument()
    })

    it('refreshes replies from the sending platform', async () => {
      renderPage()
      await screen.findByRole('list', { name: 'Replies' })
      fireEvent.click(screen.getByRole('button', { name: 'Refresh' }))
      await waitFor(() => expect(mockedReplies).toHaveBeenCalledTimes(2))
    })

    it('says when there are no replies at all', async () => {
      mockedReplies.mockResolvedValue(response([]))
      renderPage()
      expect(await screen.findByText('No replies yet')).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Show all replies' })).not.toBeInTheDocument()
    })

    it('says so when the sending platform cannot list replies', async () => {
      mockedReplies.mockResolvedValue({
        supported: false, provider_label: 'ReachInbox', replies: [], truncated: false, failed_campaigns: 0, checked_at: '',
      })
      renderPage()
      expect(await screen.findByText(/ReachInbox does not let us read campaign replies yet/)).toBeInTheDocument()
      expect(mockedMailboxes).not.toHaveBeenCalled()
    })
  })

  describe('on a phone', () => {
    beforeEach(() => setDesktop(false))

    it('shows one pane at a time and returns to the same filtered place on Back', async () => {
      const scrollTo = vi.fn()
      window.scrollTo = scrollTo as never
      mockedReplies.mockResolvedValue(response([
        ...defaultReplies(),
        reply({ id: 'reply-5', provider_campaign_id: 'campaign-5', from_email: 'lee@pod.fm', from_name: 'Lee', target: { id: 't-5', shortlist_podcast_id: 's-5', podcast_id: 'podscan-5', podcast_name: 'Second Taylor Show', host_name: 'Lee' }, body_text: 'Count us in.' }),
      ]))
      renderPage()
      await screen.findByRole('list', { name: 'Replies' })
      // The reading pane is not shown until a conversation is opened.
      expect(screen.queryByRole('region', { name: 'Selected conversation' })).not.toBeInTheDocument()

      await chooseClient('Taylor Client')
      fireEvent.change(screen.getByLabelText('Search replies'), { target: { value: 'taylor' } })
      fireEvent.click(viewTab(/^Interested/))
      expect(within(list()).getAllByRole('button')).toHaveLength(2)

      Object.defineProperty(window, 'scrollY', { configurable: true, value: 640 })
      fireEvent.click(rowFor('Second Taylor Show'))
      expect(currentSearch).toBe('?reply=campaign-5%3Areply-5')
      expect(within(detail()).getByRole('heading', { level: 2, name: 'Second Taylor Show' })).toHaveFocus()
      expect(screen.getByRole('list', { name: 'Replies', hidden: true }).closest('[hidden]')).not.toBeNull()

      fireEvent.click(within(detail()).getByRole('button', { name: 'Back to replies' }))
      await waitFor(() => expect(currentSearch).toBe(''))
      expect(screen.queryByRole('region', { name: 'Selected conversation' })).not.toBeInTheDocument()
      // Same client, search, view and row, at the same scroll position.
      expect(screen.getByRole('combobox', { name: 'Client' })).toHaveTextContent('Taylor Client')
      expect(screen.getByLabelText('Search replies')).toHaveValue('taylor')
      expect(viewTab(/^Interested/)).toHaveAttribute('aria-pressed', 'true')
      expect(within(list()).getAllByRole('button')).toHaveLength(2)
      expect(rowFor('Second Taylor Show')).toHaveFocus()
      expect(rowFor('Second Taylor Show')).toHaveAttribute('aria-current', 'true')
      expect(scrollTo).toHaveBeenLastCalledWith(0, 640)
    })
  })
})
