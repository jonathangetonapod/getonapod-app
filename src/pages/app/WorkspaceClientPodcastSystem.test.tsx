import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { toast } from 'sonner'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useAuth } from '@/contexts/AuthContext'
import WorkspaceClientPodcastSystem from '@/pages/app/WorkspaceClientPodcastSystem'
import { saveWorkspaceClientBooking } from '@/services/clients'
import {
  getWorkspaceClientPodcastSystem,
  type ClientPodcastSystemItem,
  type ClientPodcastSystemResponse,
} from '@/services/clientPodcastSystem'

// The page mounts the booking dialog, which reaches services that build a
// Supabase client at import time. The suite runs without env, so stub it.
vi.mock('@/lib/supabase', () => ({ supabase: { functions: { invoke: vi.fn() } } }))
vi.mock('@/contexts/AuthContext', () => ({ useAuth: vi.fn() }))
vi.mock('@/services/clientPodcastSystem', () => ({ getWorkspaceClientPodcastSystem: vi.fn() }))
vi.mock('@/services/clients', async (original) => ({
  ...(await original<typeof import('@/services/clients')>()),
  saveWorkspaceClientBooking: vi.fn(),
}))
vi.mock('sonner', () => ({
  toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), info: vi.fn() }),
}))
/*
 * Surfaces the booking seed rather than driving the real dialog, because the
 * defect this pins is entirely in which id the page hands over.
 */
vi.mock('@/components/workspace/ClientBookingDialog', () => ({
  ClientBookingDialog: ({ open, booking }: {
    open: boolean
    booking?: { shortlist_podcast_id: string | null } | null
  }) => (open ? <div>seeded shortlist row {booking?.shortlist_podcast_id ?? 'none'}</div> : null),
}))
vi.mock('@/components/workspace/WorkspaceLayout', () => ({
  // Surfaces the branding the shell would draw, so the platform view's logo is
  // assertable without rendering the real sidebar.
  WorkspaceLayout: ({ children, platformWorkspace, headerActions }: {
    children: React.ReactNode
    platformWorkspace?: { logoUrl?: string | null; workspaceName?: string }
    headerActions?: React.ReactNode
  }) => (
    <div>
      {headerActions}
      {platformWorkspace && (
        <img src={platformWorkspace.logoUrl || ''} alt={`${platformWorkspace.workspaceName} shell logo`} />
      )}
      {children}
    </div>
  ),
}))

const mockedUseAuth = vi.mocked(useAuth)
const mockedGetSystem = vi.mocked(getWorkspaceClientPodcastSystem)
const mockedSaveBooking = vi.mocked(saveWorkspaceClientBooking)
const workspaceId = '11111111-1111-4111-8111-111111111111'
const clientId = '22222222-2222-4222-8222-222222222222'
const formerClientId = '99999999-9999-4999-8999-999999999999'

const awaitingReview: ClientPodcastSystemItem = {
  id: 'shortlist-one',
  client: { id: clientId, name: 'Taylor Client', status: 'active', photo_url: null },
  podcast: {
    id: '33333333-3333-4333-8333-333333333333',
    podscan_id: 'podscan-one',
    name: 'Founder Frequency',
    description: 'Founder interviews.',
    image_url: null,
    url: 'https://podcasts.example.com/founder-frequency',
    publisher_name: 'Frequency Media',
    host_name: 'Morgan Host',
    audience_size: 25_000,
    last_posted_at: '2026-07-20T12:00:00.000Z',
  },
  stage: 'awaiting_review',
  outcome: null,
  terminal: false,
  has_conflict: false,
  next_action: 'Get the client decision',
  contact: { available: false, source: 'none', email: null, verified_at: null },
  decision: { status: null, notes: null, updated_at: null },
  analysis: {
    source: 'normalized',
    clean_description: 'A practical founder show for growth-stage operators.',
    fit_reasons: ['Taylor has operating experience that fits this audience.'],
    pitch_angles: [{ title: 'Durable growth', description: 'How founders can scale without operational debt.' }],
    analyzed_at: '2026-07-24T12:00:00.000Z',
  },
  campaign: null,
  legacy_outreach_at: null,
  conversation: null,
  booking: null,
  operator_notes: null,
  shortlist_created_at: '2026-07-20T12:00:00.000Z',
  shortlist_updated_at: '2026-07-24T12:00:00.000Z',
  last_activity_at: '2026-07-24T12:00:00.000Z',
}

const ready: ClientPodcastSystemItem = {
  ...awaitingReview,
  id: 'shortlist-two',
  podcast: {
    ...awaitingReview.podcast,
    id: '44444444-4444-4444-8444-444444444444',
    podscan_id: 'podscan-two',
    name: 'Operator Stories',
    url: 'https://podcasts.example.com/operator-stories',
    host_name: 'Jamie Operator',
  },
  stage: 'ready',
  next_action: 'Launch the reviewed campaign pitch',
  contact: {
    available: true,
    source: 'direct',
    email: 'jamie@operator.example',
    verified_at: '2026-07-24T10:00:00.000Z',
  },
  decision: {
    status: 'approved',
    notes: 'Strong fit for the launch.',
    updated_at: '2026-07-23T12:00:00.000Z',
  },
  campaign: {
    id: '55555555-5555-4555-8555-555555555555',
    target_id: '66666666-6666-4666-8666-666666666666',
    status: 'ready',
    research_ready: true,
    pitch_ready: true,
    open_count: 0,
    reply_count: 0,
    launched_at: null,
    last_activity_at: null,
    last_error: null,
  },
}

const published: ClientPodcastSystemItem = {
  ...awaitingReview,
  id: 'shortlist-three',
  podcast: {
    ...awaitingReview.podcast,
    id: '77777777-7777-4777-8777-777777777777',
    podscan_id: 'podscan-three',
    name: 'Scale Notes',
    url: 'https://podcasts.example.com/scale-notes',
    host_name: 'Alex Scale',
  },
  stage: 'published',
  terminal: true,
  next_action: null,
  decision: { status: 'approved', notes: null, updated_at: '2026-06-01T12:00:00.000Z' },
  booking: {
    id: '88888888-8888-4888-8888-888888888888',
    match: 'podcast_id',
    status: 'published',
    host_name: 'Alex Scale',
    scheduled_date: '2099-06-10',
    recording_date: '2099-06-12',
    publish_date: '2026-07-01',
    episode_url: 'https://podcasts.example.com/scale-notes/episode-42',
    prep_sent: true,
    notes: null,
    created_at: '2026-06-01T12:00:00.000Z',
    updated_at: '2026-07-01T12:00:00.000Z',
  },
  last_activity_at: '2026-07-01T12:00:00.000Z',
}

const response: ClientPodcastSystemResponse = {
  workspace: {
    id: workspaceId,
    name: 'Acme Workspace',
    logo_path: `${workspaceId}/66666666-6666-4666-8666-666666666666.png`,
    logo_updated_at: '2026-07-25T11:00:00.000Z',
  },
  viewer_role: 'owner',
  can_manage: true,
  generated_at: '2026-07-25T12:00:00.000Z',
  clients: [{
    id: clientId,
    name: 'Taylor Client',
    status: 'active',
    photo_url: null,
    email: 'taylor@example.com',
    contact_person: null,
    website: null,
    bio: null,
    profile: {
      ready: true,
      completed_fields: 4,
      total_fields: 6,
      positioning: 'Fintech founder',
      updated_at: '2026-07-01T12:00:00.000Z',
      has_calendar: true,
      has_media_kit: false,
    },
    dashboard_configured: true,
    portal: { enabled: true, last_login_at: null },
    onboarding: null,
    podcast_count: 3,
    created_at: '2026-06-01T12:00:00.000Z',
    updated_at: '2026-07-01T12:00:00.000Z',
    last_activity_at: '2026-07-01T12:00:00.000Z',
  }, {
    id: formerClientId,
    name: 'Jordan Former',
    status: 'churned',
    photo_url: null,
    email: 'jordan@example.com',
    contact_person: null,
    website: null,
    bio: null,
    profile: {
      ready: false,
      completed_fields: 0,
      total_fields: 6,
      positioning: null,
      updated_at: null,
      has_calendar: false,
      has_media_kit: false,
    },
    dashboard_configured: false,
    portal: { enabled: false, last_login_at: null },
    onboarding: null,
    podcast_count: 0,
    created_at: '2026-05-01T12:00:00.000Z',
    updated_at: '2026-06-01T12:00:00.000Z',
    last_activity_at: '2026-06-01T12:00:00.000Z',
  }],
  summary: {
    total: 3,
    active: 2,
    completed: 1,
    needs_attention: 0,
    upcoming_recordings: 0,
    awaiting_publication: 0,
    stage_counts: {
      awaiting_review: 1,
      approved: 0,
      contact_needed: 0,
      research_needed: 0,
      ready: 1,
      outreach: 0,
      conversation: 0,
      booked: 0,
      recorded: 0,
      published: 1,
    },
  },
  items: [awaitingReview, ready, published],
}

/** A booked show for Taylor whose prep has not been sent. */
function booked(id: string, name: string, recording: string | null): ClientPodcastSystemItem {
  return {
    ...ready,
    id,
    podcast: { ...ready.podcast, id: `catalog-${id}`, podscan_id: `podscan-${id}`, name },
    stage: 'booked',
    booking: { ...published.booking!, id: `booking-${id}`, status: 'booked', recording_date: recording, scheduled_date: null, publish_date: null, episode_url: null, prep_sent: false },
  }
}

function renderPage(path = '/app/client-podcast-system', platformWorkspaceId?: string) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[path]} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <WorkspaceClientPodcastSystem platformWorkspaceId={platformWorkspaceId} />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

const row = (name: string) => screen.getByRole('button', { name: new RegExp(`^${name}, .*Open client record$`) })
const queryRow = (name: string) => screen.queryByRole('button', { name: new RegExp(`^${name}, .*Open client record$`) })
const queueLabels = () => Array.from(document.querySelectorAll('#pipeline-attention .ppl-action')).map((node) => node.getAttribute('aria-label'))

/** Radix menus open from the keyboard here; jsdom has no pointer events to open them with. */
function chooseFromMenu(trigger: HTMLElement, option: string) {
  fireEvent.keyDown(trigger, { key: 'Enter' })
  fireEvent.click(screen.getByRole('menuitemradio', { name: option }))
}

async function closePanel() {
  fireEvent.keyDown(document.activeElement || document.body, { key: 'Escape' })
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
}

describe('WorkspaceClientPodcastSystem', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockedUseAuth.mockReturnValue({
      user: { id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', email: 'owner@example.com' },
      workspace: {
        id: workspaceId,
        name: 'Acme Workspace',
        logo_path: `${workspaceId}/66666666-6666-4666-8666-666666666666.png`,
        logo_updated_at: '2026-07-25T11:00:00.000Z',
      },
      membership: { role: 'owner', full_name: 'Workspace Owner' },
      isPlatformAdmin: false,
    } as never)
    mockedGetSystem.mockResolvedValue(response)
    mockedSaveBooking.mockResolvedValue({} as never)
    // The day the fixtures were written for; only the clock's date is held still.
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 6, 5, 12))
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  /*
   * This was the one page that sent the shell no logo, so an operator walking
   * Clients → Pipeline watched the tenant's mark drop to initials and return
   * on the next page. Nothing about the logo was wrong; the payload simply
   * never carried it.
   */
  it('brands the shell with the viewed workspace logo like every neighbouring page', async () => {
    renderPage(`/app/workspaces/${workspaceId}/client-podcast-system`, workspaceId)

    const logo = await screen.findByRole('img', { name: 'Acme Workspace shell logo' })
    expect(logo).toHaveAttribute(
      'src',
      expect.stringContaining(`${workspaceId}/66666666-6666-4666-8666-666666666666.png`),
    )
  })

  // The bundle and the function ship separately, so a page can be talking to a
  // function deployed before this field existed. No logo, not a broken one.
  it('draws no logo rather than a broken one when the payload predates the field', async () => {
    mockedGetSystem.mockResolvedValue({
      ...response,
      workspace: { id: workspaceId, name: 'Acme Workspace' },
    } as never)

    renderPage(`/app/workspaces/${workspaceId}/client-podcast-system`, workspaceId)

    const logo = await screen.findByRole('img', { name: 'Acme Workspace shell logo' })
    expect(logo).toHaveAttribute('src', '')
  })

  /*
   * bookings_shortlist_podcast_fk points at client_dashboard_podcasts by
   * (client_id, shortlist_podcast_id). The page was seeding the dialog with
   * item.podcast.id, the global catalog row, so the insert failed the
   * constraint and every placement logged from this page came back "The
   * placement could not be saved". Not an edge case: the whole action.
   */
  it('hands the booking dialog the shortlist row, not the catalog show', async () => {
    mockedGetSystem.mockResolvedValue({
      ...response,
      items: [{ ...ready, booking: null }],
    } as never)

    renderPage(`/app/client-podcast-system?client=${clientId}&podcast=${ready.podcast.podscan_id}`)

    fireEvent.click(await screen.findByRole('button', { name: /log a placement/i }))

    expect(await screen.findByText(`seeded shortlist row ${ready.id}`)).toBeInTheDocument()
    // The id the constraint rejects.
    expect(screen.queryByText(`seeded shortlist row ${ready.podcast.id}`)).not.toBeInTheDocument()
  })

  it('asks no one to reply to a host, since replies are not managed here', async () => {
    mockedGetSystem.mockResolvedValue({
      ...response,
      items: [{
        ...ready,
        stage: 'conversation',
        conversation: { thread_key: 'thread-42', status: 'needs_reply', replied: true, updated_at: '2026-07-27T10:00:00Z' },
      }],
    } as never)

    renderPage()

    expect(await screen.findByText(/all caught up/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Reply to/ })).not.toBeInTheDocument()
    // The conversation is still counted, and its stat lists it with the way to Replies.
    fireEvent.click(screen.getByRole('button', { name: 'Open conversations: 1' }))
    const panel = await screen.findByRole('dialog', { name: 'Open conversations' })
    expect(within(panel).getByText('Operator Stories')).toBeInTheDocument()
    expect(within(panel).getByText('Taylor Client · Host replied')).toBeInTheDocument()
    expect(within(panel).getByRole('link', { name: 'Open Replies' })).toHaveAttribute('href', '/app/replies')
  })

  it('opens the placement a reply belongs to when the inbox links back', async () => {
    mockedGetSystem.mockResolvedValue({
      ...response,
      items: [{ ...ready, conversation: null }],
    } as never)

    renderPage(`/app/client-podcast-system?client=${clientId}&podcast=${ready.podcast.podscan_id}`)

    // Resolved by show, because a thread knows the podcast and not the
    // shortlist row it came from.
    const sheet = await screen.findByRole('dialog')
    expect(within(sheet).getByText(ready.podcast.name)).toBeInTheDocument()
  })

  it('is the overview: five stats, the action queue and one line per client', async () => {
    renderPage()

    expect(await screen.findByRole('heading', { name: 'Pipeline' })).toBeInTheDocument()
    const views = screen.getByRole('group', { name: 'Pipeline view' })
    expect(within(views).getByRole('button', { name: 'Overview' })).toHaveAttribute('aria-pressed', 'true')
    expect(within(views).getByRole('button', { name: 'Calendar' })).toHaveAttribute('aria-pressed', 'false')
    expect(screen.getByRole('link', { name: 'Find podcasts' })).toHaveAttribute('href', '/app/podcast-finder')
    // The header's selector says who is selected; the page does not label it again.
    expect(screen.queryByText(/Working on/)).not.toBeInTheDocument()

    // Counted from the records on the page, never typed in.
    const summary = await screen.findByRole('region', { name: 'Pipeline summary' })
    expect(within(summary).getAllByRole('button').map((stat) => stat.getAttribute('aria-label'))).toEqual([
      'Active clients: 1',
      'Need attention: 1',
      'Open conversations: 0',
      'Upcoming recordings: 0',
      'Published episodes: 1',
    ])
    expect(screen.getByRole('button', { name: 'Pipeline actions: 1' })).toBeInTheDocument()

    // Review decisions are one batch row per client, never a row per podcast.
    const queue = screen.getByRole('region', { name: /^Needs attention/ })
    expect(within(queue).getByText('1 podcast to review')).toBeInTheDocument()
    expect(within(queue).getByRole('link', { name: "Review shows: 1 podcast waiting on Taylor's review for Taylor Client" })).toHaveAttribute(
      'href',
      `/app/clients/${clientId}?tab=shortlist&filter=not_reviewed`,
    )
    expect(within(queue).queryByText('Jordan Former')).not.toBeInTheDocument()
    expect(within(queue).queryByRole('button', { name: /^View all/ })).not.toBeInTheDocument()

    // One row per client; archived clients wait behind the filter.
    const table = screen.getByRole('region', { name: 'Client pipeline' })
    expect(within(table).getByRole('status')).toHaveTextContent('1 client shown')
    expect(row('Taylor Client')).toHaveAccessibleName('Taylor Client, Active. Open client record')
    expect(queryRow('Jordan Former')).not.toBeInTheDocument()

    // Every count opens exactly the records it counts.
    expect(within(table).getByRole('button', { name: 'Taylor Client · 3 podcasts' })).toBeInTheDocument()
    expect(within(table).getByRole('button', { name: 'Taylor Client · 1 placements' })).toBeInTheDocument()
    fireEvent.click(within(table).getByRole('button', { name: 'Taylor Client · 1 to review' }))
    const panel = await screen.findByRole('dialog', { name: 'To review' })
    expect(within(panel).getAllByRole('button', { name: /Founder Frequency|Operator Stories|Scale Notes/ })).toHaveLength(1)
    // The client is named once, above the list.
    expect(within(panel).getByText('Taylor Client')).toBeInTheDocument()
    expect(within(panel).queryByText(/Taylor Client ·/)).not.toBeInTheDocument()
    expect(within(panel).getByRole('link', { name: 'Open in client shortlist' })).toHaveAttribute(
      'href',
      `/app/clients/${clientId}?tab=shortlist&filter=not_reviewed`,
    )
    expect(within(panel).getByRole('link', { name: 'Find podcasts' })).toHaveAttribute('href', `/app/podcast-finder?client=${clientId}`)

    // A record in the list opens the existing details, review controls and all.
    fireEvent.click(within(panel).getByRole('button', { name: /Founder Frequency/ }))
    expect(await screen.findByText('A practical founder show for growth-stage operators.')).toBeInTheDocument()

    expect(mockedGetSystem).toHaveBeenCalledWith(workspaceId)
    expect(mockedGetSystem).toHaveBeenCalledTimes(1)
  })

  it('opens the client record beside the table, with setup, last activity and every stage', async () => {
    mockedGetSystem.mockResolvedValue({
      ...response,
      clients: [
        { ...response.clients[0], contact_person: 'Taylor Lead', website: 'https://taylor.example', profile: { ...response.clients[0].profile, ready: false, completed_fields: 2 } },
        { ...response.clients[1], status: 'active', last_activity_at: null },
      ],
    } as never)

    renderPage()

    // The row says the gap; the queue does not repeat it.
    fireEvent.click(await screen.findByRole('button', { name: 'Taylor Client, Setup 3/4. Open client record' }))
    const panel = await screen.findByRole('dialog', { name: 'Client record' })
    expect(within(panel).getByText('Taylor Lead')).toBeInTheDocument()
    expect(within(panel).getByRole('link', { name: 'taylor@example.com' })).toHaveAttribute('href', 'mailto:taylor@example.com')
    expect(within(panel).getByRole('link', { name: /taylor\.example/ })).toHaveAttribute('href', 'https://taylor.example/')
    // The server's client-level activity, which counts only real events.
    expect(within(panel).getByText('Jul 1, 2026, 12:00 PM')).toBeInTheDocument()
    expect(within(panel).getByRole('heading', { name: 'Setup · 3 of 4' })).toBeInTheDocument()
    expect(within(panel).getByText(/2\/6 sections complete/)).toBeInTheDocument()
    expect(within(panel).getByText(/Done outside intake/)).toBeInTheDocument()
    expect(within(panel).getByRole('link', { name: 'Fix host brief for Taylor Client' })).toHaveAttribute('href', `/app/clients/${clientId}?tab=profile`)
    expect(within(panel).getByRole('link', { name: 'Open full client record' })).toHaveAttribute('href', `/app/clients/${clientId}`)
    expect(within(panel).getByRole('button', { name: 'Podcasts: 3' })).toBeInTheDocument()

    // A stage in the panel leads to that stage's records.
    fireEvent.click(within(panel).getByRole('button', { name: 'Placements: 1' }))
    const placements = await screen.findByRole('dialog', { name: 'Placements' })
    expect(within(placements).getByText('Scale Notes')).toBeInTheDocument()
    expect(within(placements).getByRole('link', { name: 'Open placements' })).toHaveAttribute('href', `/app/clients/${clientId}?tab=placements`)
    await closePanel()

    // No pipeline history and no intake: genuinely not started.
    fireEvent.click(row('Jordan Former'))
    const jordan = await screen.findByRole('dialog', { name: 'Client record' })
    expect(within(jordan).getByText('No podcast activity yet')).toBeInTheDocument()
    expect(within(jordan).getByText(/Not started/)).toBeInTheDocument()
  })

  it('opens the records behind each stat without touching the table', async () => {
    const pausedId = '12121212-1212-4212-8212-121212121212'
    mockedGetSystem.mockResolvedValue({
      ...response,
      clients: [...response.clients, { ...response.clients[0], id: pausedId, name: 'Pat Paused', status: 'paused' }],
      items: [
        ...response.items,
        booked('rec-one', 'Morning Operators', '2099-03-01'),
        { ...published, id: 'paused-published', podcast: { ...published.podcast, name: 'Paused Show' }, client: { ...published.client, id: pausedId, name: 'Pat Paused', status: 'paused' } },
      ],
    } as never)

    renderPage()

    // Published counts every client's episodes, paused ones included.
    fireEvent.click(await screen.findByRole('button', { name: 'Published episodes: 2' }))
    const publishedPanel = await screen.findByRole('dialog', { name: 'Published episodes' })
    expect(within(publishedPanel).getByText('All clients')).toBeInTheDocument()
    expect(within(publishedPanel).getByText('Pat Paused · Published Jul 1, 2026')).toBeInTheDocument()
    expect(within(publishedPanel).getByText('Taylor Client · Published Jul 1, 2026')).toBeInTheDocument()
    await closePanel()
    expect(row('Pat Paused')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Upcoming recordings: 1' }))
    const recordings = await screen.findByRole('dialog', { name: 'Upcoming recordings' })
    expect(within(recordings).getByText('Taylor Client · Records Mar 1, 2099')).toBeInTheDocument()
    // On to the calendar, at the month of the first recording.
    fireEvent.click(within(recordings).getByRole('button', { name: 'See calendar' }))
    expect(await screen.findByRole('heading', { name: 'March 2099' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Calendar activity, Recording' })).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

    // Active clients lists clients, and each opens its record.
    fireEvent.click(screen.getByRole('button', { name: 'Active clients: 1' }))
    const active = await screen.findByRole('dialog', { name: 'Active clients' })
    expect(within(active).queryByText('Pat Paused')).not.toBeInTheDocument()
    fireEvent.click(within(active).getByRole('button', { name: /Taylor Client/ }))
    expect(await screen.findByRole('dialog', { name: 'Client record' })).toBeInTheDocument()
    await closePanel()

    // Need attention is the queue itself: back on the overview, opened in full.
    fireEvent.click(screen.getByRole('button', { name: 'Need attention: 2' }))
    expect(await screen.findByRole('region', { name: /^Needs attention/ })).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('keeps the search and the filter through a panel, and clears them on request', async () => {
    const pausedId = '12121212-1212-4212-8212-121212121212'
    mockedGetSystem.mockResolvedValue({
      ...response,
      clients: [...response.clients, { ...response.clients[0], id: pausedId, name: 'Pat Paused', status: 'paused' }],
    } as never)

    renderPage()

    // Paused clients are in the default view; narrowing to Active hides them.
    expect(await screen.findByRole('button', { name: 'Pat Paused, Paused. Open client record' })).toBeInTheDocument()
    chooseFromMenu(screen.getByRole('button', { name: 'Filter clients, Active and paused' }), 'Active')
    expect(queryRow('Pat Paused')).not.toBeInTheDocument()

    const search = screen.getByRole('textbox', { name: 'Search clients' })
    fireEvent.change(search, { target: { value: 'tay' } })
    fireEvent.click(row('Taylor Client'))
    expect(await screen.findByRole('dialog', { name: 'Client record' })).toBeInTheDocument()
    await closePanel()
    expect(screen.getByRole('textbox', { name: 'Search clients' })).toHaveValue('tay')
    expect(screen.getByRole('button', { name: 'Filter clients, Active' })).toBeInTheDocument()

    // A search with no match says so and offers the way back.
    fireEvent.change(screen.getByRole('textbox', { name: 'Search clients' }), { target: { value: 'nobody' } })
    expect(screen.getByRole('heading', { name: 'No matching clients' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }))
    expect(screen.getByRole('textbox', { name: 'Search clients' })).toHaveValue('')
    expect(row('Pat Paused')).toBeInTheDocument()

    // "/" goes to the search box from anywhere on the page.
    fireEvent.keyDown(document.body, { key: '/' })
    expect(screen.getByRole('textbox', { name: 'Search clients' })).toHaveFocus()

    // Archived clients are one filter away, and nothing asks for work on them.
    chooseFromMenu(screen.getByRole('button', { name: 'Filter clients, Active and paused' }), 'Archived')
    expect(row('Jordan Former')).toHaveAccessibleName('Jordan Former, Archived. Open client record')
    expect(queryRow('Taylor Client')).not.toBeInTheDocument()
    expect(queueLabels().join(' ')).not.toContain('Jordan Former')

    chooseFromMenu(screen.getByRole('button', { name: 'Filter clients, Archived' }), 'Needs attention')
    expect(row('Taylor Client')).toBeInTheDocument()
    expect(queryRow('Pat Paused')).not.toBeInTheDocument()
  })

  it('says so instead of showing an empty queue when no client has an action', async () => {
    mockedGetSystem.mockResolvedValue({ ...response, items: [published] } as never)

    renderPage()

    expect(await screen.findByRole('heading', { name: /all caught up/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Need attention: 0' })).toBeInTheDocument()
  })

  it('marks an active client quiet past the threshold, and says nothing before it', async () => {
    const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString()
    const recentId = '13131313-1313-4313-8313-131313131313'
    mockedGetSystem.mockResolvedValue({
      ...response,
      clients: [
        { ...response.clients[0], last_activity_at: daysAgo(80) },
        { ...response.clients[0], id: recentId, name: 'Riley Recent', last_activity_at: daysAgo(10) },
        { ...response.clients[1], last_activity_at: daysAgo(90) },
      ],
      // A published placement, so setup is complete and quiet is the thing to say.
      items: [{ ...awaitingReview, last_activity_at: daysAgo(80) }, published],
    } as never)

    renderPage()

    const taylor = await screen.findByRole('button', { name: 'Taylor Client, Quiet 80 days. Open client record' })
    expect(taylor.closest('li')).toHaveAttribute('data-stale', 'true')
    expect(row('Riley Recent')).not.toHaveAccessibleName(expect.stringContaining('Quiet'))
    expect(row('Riley Recent').closest('li')).not.toHaveAttribute('data-stale')
    // Taylor has work waiting, so is listed first.
    expect(screen.getAllByRole('button', { name: /Open client record$/ }).map((button) => button.textContent)).toEqual([
      expect.stringContaining('Taylor Client'),
      expect.stringContaining('Riley Recent'),
    ])

    // An archived client is quiet on purpose.
    chooseFromMenu(screen.getByRole('button', { name: 'Filter clients, Active and paused' }), 'Archived')
    expect(row('Jordan Former')).toHaveAccessibleName('Jordan Former, Archived. Open client record')
    expect(row('Jordan Former').closest('li')).not.toHaveAttribute('data-stale')
  })

  // The header's client selector opens this page on one client. Everything on
  // it narrows to that client, and one click widens it again.
  it('narrows every part of the page to the client the address names, until cleared', async () => {
    const otherId = '14141414-1414-4414-8414-141414141414'
    mockedGetSystem.mockResolvedValue({
      ...response,
      clients: [...response.clients, { ...response.clients[0], id: otherId, name: 'Riley Other' }],
      items: [...response.items, { ...awaitingReview, id: 'riley-review', client: { ...awaitingReview.client, id: otherId, name: 'Riley Other' } }],
    } as never)

    renderPage(`/app/client-podcast-system?client=${clientId}`)

    expect(await screen.findByRole('heading', { name: 'Pipeline stages' })).toBeInTheDocument()
    expect(row('Taylor Client')).toBeInTheDocument()
    expect(queryRow('Riley Other')).not.toBeInTheDocument()
    expect(screen.queryByRole('textbox', { name: 'Search clients' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Active clients: 1' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Need attention: 1' })).toBeInTheDocument()
    expect(queueLabels()).toEqual(["Review shows: 1 podcast waiting on Taylor's review for Taylor Client"])
    // Find podcasts carries the client, so a show can only land on their list.
    expect(screen.getByRole('link', { name: 'Find podcasts' })).toHaveAttribute('href', `/app/podcast-finder?client=${clientId}`)

    fireEvent.click(screen.getByRole('button', { name: 'All clients' }))
    expect(await screen.findByRole('heading', { name: 'Client pipeline' })).toBeInTheDocument()
    expect(row('Riley Other')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Active clients: 2' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Need attention: 2' })).toBeInTheDocument()

    // And back to one client from its record.
    fireEvent.click(row('Riley Other'))
    fireEvent.click(within(await screen.findByRole('dialog', { name: 'Client record' })).getByRole('button', { name: 'Focus on this client' }))
    expect(await screen.findByRole('heading', { name: 'Pipeline stages' })).toBeInTheDocument()
    expect(queryRow('Taylor Client')).not.toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('lists the queue earliest deadline first, three rows until View all', async () => {
    mockedGetSystem.mockResolvedValue({
      ...response,
      items: [
        awaitingReview,
        // Deliberately out of order: the later recording arrives first.
        booked('late', 'Later Show', '2099-09-10'),
        booked('none', 'Undated Show', null),
        booked('soon', 'Sooner Show', '2099-02-03'),
        booked('mid', 'Middle Show', '2099-05-20'),
      ],
    } as never)

    renderPage()

    const expand = await screen.findByRole('button', { name: 'View all 5' })
    expect(queueLabels()).toEqual([
      'Prep client: Sooner Show for Taylor Client',
      'Prep client: Middle Show for Taylor Client',
      'Prep client: Later Show for Taylor Client',
    ])
    expect(screen.getByText('Records Feb 3, 2099')).toBeInTheDocument()

    fireEvent.click(expand)
    expect(queueLabels()).toEqual([
      'Prep client: Sooner Show for Taylor Client',
      'Prep client: Middle Show for Taylor Client',
      'Prep client: Later Show for Taylor Client',
      'Prep client: Undated Show for Taylor Client',
      "Review shows: 1 podcast waiting on Taylor's review for Taylor Client",
    ])
    expect(screen.getByRole('button', { name: 'Show less' })).toHaveAttribute('aria-expanded', 'true')
  })

  it('marks prep as sent only on the button, and only once the save has come back', async () => {
    const show = booked('prep', 'Operator Stories', '2099-06-12')
    mockedGetSystem.mockResolvedValue({ ...response, items: [show, published] } as never)

    renderPage()

    fireEvent.click(await screen.findByRole('button', { name: 'Prep client: Operator Stories for Taylor Client' }))
    const panel = await screen.findByRole('dialog', { name: 'Prep client' })
    // Opening the panel is not doing the work.
    expect(mockedSaveBooking).not.toHaveBeenCalled()
    expect(within(panel).getByText('Not marked as sent')).toBeInTheDocument()
    expect(within(panel).getByText(/it does not send an email/)).toBeInTheDocument()
    expect(within(panel).getByRole('link', { name: 'Google Calendar' })).toHaveAttribute('href', expect.stringContaining('20990612'))
    expect(queueLabels()).toHaveLength(1)

    mockedGetSystem.mockResolvedValue({
      ...response,
      items: [{ ...show, booking: { ...show.booking!, prep_sent: true } }, published],
    } as never)
    fireEvent.click(within(panel).getByRole('button', { name: 'Mark prep as sent' }))

    await waitFor(() => expect(toast.success).toHaveBeenCalledWith(
      'Prep marked as sent: Operator Stories for Taylor Client.',
      { action: { label: 'Undo', onClick: expect.any(Function) } },
    ))
    // The whole placement goes back as it was, with one field changed.
    expect(mockedSaveBooking).toHaveBeenCalledWith(workspaceId, clientId, {
      podcast_name: 'Operator Stories',
      podcast_url: 'https://podcasts.example.com/operator-stories',
      host_name: 'Alex Scale',
      status: 'booked',
      scheduled_date: null,
      recording_date: '2099-06-12',
      publish_date: null,
      episode_url: null,
      notes: null,
      prep_sent: true,
    }, 'booking-prep')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(await screen.findByRole('heading', { name: /all caught up/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Need attention: 0' })).toBeInTheDocument()

    // Undo flips the same field back and says what it did.
    mockedGetSystem.mockResolvedValue({ ...response, items: [show, published] } as never)
    const undo = vi.mocked(toast.success).mock.calls[0][1] as unknown as { action: { onClick: () => void } }
    undo.action.onClick()
    await waitFor(() => expect(toast.success).toHaveBeenLastCalledWith('Prep reopened: Operator Stories for Taylor Client.'))
    expect(mockedSaveBooking).toHaveBeenLastCalledWith(workspaceId, clientId, expect.objectContaining({ prep_sent: false }), 'booking-prep')
    expect(await screen.findByRole('button', { name: 'Prep client: Operator Stories for Taylor Client' })).toBeInTheDocument()
  })

  it('leaves the action and the panel in place when the prep save fails', async () => {
    mockedGetSystem.mockResolvedValue({ ...response, items: [booked('prep', 'Operator Stories', '2099-06-12')] } as never)
    mockedSaveBooking.mockRejectedValue(new Error('The placement could not be saved.'))

    renderPage()

    fireEvent.click(await screen.findByRole('button', { name: 'Prep client: Operator Stories for Taylor Client' }))
    const panel = await screen.findByRole('dialog', { name: 'Prep client' })
    fireEvent.click(within(panel).getByRole('button', { name: 'Mark prep as sent' }))

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('The placement could not be saved. Prep was not changed.'))
    expect(toast.success).not.toHaveBeenCalled()
    expect(screen.getByRole('dialog', { name: 'Prep client' })).toBeInTheDocument()
    expect(within(panel).getByRole('button', { name: 'Mark prep as sent' })).toBeEnabled()
    expect(queueLabels()).toEqual(['Prep client: Operator Stories for Taylor Client'])
    expect(mockedGetSystem).toHaveBeenCalledTimes(1)
  })

  it('draws the calendar as a month and as an agenda of the same entries', async () => {
    vi.setSystemTime(new Date(2026, 11, 20, 12))
    const otherId = '14141414-1414-4414-8414-141414141414'
    const recording = booked('dec', 'Operator Stories', '2026-12-31')
    mockedGetSystem.mockResolvedValue({
      ...response,
      clients: [...response.clients, { ...response.clients[0], id: otherId, name: 'Riley Other' }],
      items: [
        { ...recording, booking: { ...recording.booking!, publish_date: '2027-01-08' } },
        { ...booked('other', 'Other Show', '2026-12-09'), client: { ...ready.client, id: otherId, name: 'Riley Other' } },
        booked('undated', 'Undated Show', null),
      ],
    } as never)

    renderPage('/app/client-podcast-system?view=calendar')

    expect(await screen.findByRole('heading', { name: 'December 2026' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Calendar' })).toHaveAttribute('aria-pressed', 'true')
    // The stats stay; the queue and the table belong to the overview.
    expect(screen.getByRole('region', { name: 'Pipeline summary' })).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Client pipeline' })).not.toBeInTheDocument()
    const calendar = screen.getByRole('region', { name: 'Calendar' })
    expect(within(calendar).getByText('20')).toHaveAttribute('aria-current', 'date')
    expect(within(calendar).getByRole('button', { name: /Dec(ember)? 31.*Recording for Taylor Client: Operator Stories/ })).toBeInTheDocument()
    expect(within(calendar).getByRole('button', { name: /Recording for Riley Other: Other Show/ })).toBeInTheDocument()
    expect(within(calendar).getByText('1 placement has no date')).toBeInTheDocument()

    // The agenda is the same two entries, in date order.
    fireEvent.click(within(calendar).getByRole('button', { name: 'Agenda view' }))
    expect(Array.from(calendar.querySelectorAll('.ppl-agenda .ppl-entry strong')).map((node) => node.textContent)).toEqual(['Other Show', 'Operator Stories'])

    // Across the year boundary and back.
    fireEvent.click(within(calendar).getByRole('button', { name: 'Next month' }))
    expect(within(calendar).getByRole('heading', { name: 'January 2027' })).toBeInTheDocument()
    fireEvent.click(within(calendar).getByRole('button', { name: /Jan(uary)? 8.*Release for Taylor Client: Operator Stories/ }))
    const details = await screen.findByRole('dialog', { name: 'Podcast details' })
    expect(within(details).getByText('Add to calendar')).toBeInTheDocument()
    await closePanel()

    // Narrowing to one client keeps the month and the layout.
    fireEvent.click(within(calendar).getByRole('button', { name: 'Today' }))
    chooseFromMenu(within(calendar).getByRole('button', { name: 'Calendar activity, All activity' }), 'Release')
    expect(within(calendar).getByRole('heading', { name: 'Nothing scheduled' })).toBeInTheDocument()
    expect(within(calendar).getByRole('status')).toHaveTextContent('Next scheduled: Release, Operator Stories for Taylor Client')
    fireEvent.click(within(calendar).getByRole('button', { name: 'Go to January 2027' }))
    expect(within(calendar).getByRole('heading', { name: 'January 2027' })).toBeInTheDocument()
    expect(within(calendar).getByRole('button', { name: 'Agenda view' })).toHaveAttribute('aria-pressed', 'true')

    fireEvent.click(screen.getByRole('button', { name: 'Overview' }))
    expect(await screen.findByRole('region', { name: 'Client pipeline' })).toBeInTheDocument()
  })

  it('shows only the selected client on the calendar', async () => {
    vi.setSystemTime(new Date(2026, 11, 20, 12))
    const otherId = '14141414-1414-4414-8414-141414141414'
    mockedGetSystem.mockResolvedValue({
      ...response,
      clients: [...response.clients, { ...response.clients[0], id: otherId, name: 'Riley Other' }],
      items: [
        booked('dec', 'Operator Stories', '2026-12-31'),
        { ...booked('other', 'Other Show', '2026-12-28'), client: { ...ready.client, id: otherId, name: 'Riley Other' } },
      ],
    } as never)

    renderPage(`/app/client-podcast-system?view=calendar&client=${otherId}`)

    const calendar = await screen.findByRole('region', { name: 'Calendar' })
    expect(within(calendar).getByRole('button', { name: /Recording for Riley Other: Other Show/ })).toBeInTheDocument()
    expect(within(calendar).queryByRole('button', { name: /Operator Stories/ })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Upcoming recordings: 1' })).toBeInTheDocument()
  })

  it('says the pipeline could not be loaded, and tries again on request', async () => {
    mockedGetSystem.mockRejectedValueOnce(new Error('The pipeline service is unavailable.'))

    renderPage()

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('Pipeline unavailable')
    expect(alert).toHaveTextContent('The pipeline service is unavailable.')
    fireEvent.click(within(alert).getByRole('button', { name: 'Try again' }))
    expect(await screen.findByRole('region', { name: 'Client pipeline' })).toBeInTheDocument()
  })

  it('invites the first client when the workspace has none', async () => {
    mockedGetSystem.mockResolvedValue({ ...response, clients: [], items: [] } as never)

    renderPage()

    expect(await screen.findByRole('heading', { name: 'No clients in this workspace yet' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Open Clients' })).toHaveAttribute('href', '/app/clients')
    expect(screen.queryByRole('region', { name: 'Pipeline summary' })).not.toBeInTheDocument()
  })

  it('keeps raw contact emails out of the member-safe lifecycle response', async () => {
    mockedUseAuth.mockReturnValue({
      user: { id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', email: 'member@example.com' },
      workspace: {
        id: workspaceId,
        name: 'Acme Workspace',
        logo_path: `${workspaceId}/66666666-6666-4666-8666-666666666666.png`,
        logo_updated_at: '2026-07-25T11:00:00.000Z',
      },
      membership: { role: 'member', full_name: 'Workspace Member' },
      isPlatformAdmin: false,
    } as never)
    // Emails stay populated so this exercises the component's own canManage gate,
    // not just server-side redaction (covered by the edge contract script).
    mockedGetSystem.mockResolvedValue({
      ...response,
      viewer_role: 'member',
      can_manage: false,
      items: [awaitingReview, { ...ready, stage: 'booked', booking: { ...published.booking, status: 'booked', prep_sent: false } }, published],
    })

    renderPage(`/app/client-podcast-system?client=${clientId}`)
    fireEvent.click(await screen.findByRole('button', { name: 'Client record' }))
    expect(within(await screen.findByRole('dialog', { name: 'Client record' })).getByText(/Owner\/admin only/)).toBeInTheDocument()
    await closePanel()

    fireEvent.click(screen.getByRole('button', { name: /^Prep client: Operator Stories/ }))
    const prep = await screen.findByRole('dialog', { name: 'Prep client' })
    // A member reads the prep; recording that it was sent is a manager's change.
    expect(within(prep).queryByRole('button', { name: 'Mark prep as sent' })).not.toBeInTheDocument()
    expect(within(prep).queryByRole('button', { name: 'Update placement' })).not.toBeInTheDocument()
    expect(within(prep).getByText('Owners and admins record when prep has been sent.')).toBeInTheDocument()

    fireEvent.click(within(prep).getByRole('button', { name: 'Podcast details' }))
    expect(await screen.findByText(/Owners and admins manage client decisions/i)).toBeInTheDocument()
    expect(screen.queryByText('jamie@operator.example')).not.toBeInTheDocument()
    expect(mockedSaveBooking).not.toHaveBeenCalled()
  })
})
