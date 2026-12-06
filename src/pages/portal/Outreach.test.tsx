import { fireEvent, render, screen, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import PortalOutreach from '@/pages/portal/Outreach'
import { usePortalExperience } from '@/hooks/usePortalExperience'

vi.mock('@/components/portal/PortalLayout', () => ({ PortalLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }))
vi.mock('@/hooks/usePortalExperience', () => ({ usePortalExperience: vi.fn() }))

const mockedUseExperience = vi.mocked(usePortalExperience)

describe('PortalOutreach', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockedUseExperience.mockReturnValue({
      data: {
        outreach: {
          emails_sent: 42,
          podcasts_contacted: 18,
          replies: 5,
          meetings_booked: 2,
          in_outreach_count: 7,
          replied_count: 3,
          completed_count: 1,
        },
        outreach_targets: [
          {
            id: 't1',
            podcast_name: 'Founder Stories',
            podcast_image_url: null,
            stage: 'contacted',
            first_message_at: '2026-07-20T10:00:00.000Z',
            last_activity_at: '2026-07-24T10:00:00.000Z',
            opens: 3,
            replies: 0,
          },
          {
            id: 't2',
            podcast_name: 'Operator Weekly',
            podcast_image_url: null,
            stage: 'replied',
            audience_size: 12400,
            itunes_rating: 4.8,
            first_message_at: '2026-07-10T10:00:00.000Z',
            last_activity_at: '2026-07-12T10:00:00.000Z',
            opens: 5,
            replies: 1,
            fit_reasons: ['The host interviews operators who scaled service businesses'],
            rating: { value: 4.8, count: 212, source: 'Apple Podcasts' },
            reply_outcome: 'interested',
          },
          {
            id: 't3',
            podcast_name: 'Growth Lab',
            podcast_image_url: null,
            stage: 'preparing',
            first_message_at: null,
            last_activity_at: null,
            opens: 0,
            replies: 0,
          },
        ],
        bookings: [
          { id: 'b1', podcast_name: 'Live Show', status: 'published', publish_date: '2026-07-01', scheduled_date: null, recording_date: null, episode_url: null, podcast_url: null, host_name: null, podcast_image_url: null, podcast_description: null, audience_size: null, itunes_rating: null, episode_count: null },
        ],
      },
      isLoading: false,
      error: null,
    } as never)
  })

  it('shows outreach stat tiles and the per-podcast activity feed', async () => {
    render(<PortalOutreach />)

    // One count for the page, summed from each show's single stage. The
    // platform's own totals (18 contacted, 5 replies) no longer override the
    // per-show record, because they disagreed with the list beneath them.
    expect(await screen.findByText('Hosts contacted')).toBeInTheDocument()
    expect(screen.getByText('Hosts contacted').nextElementSibling).toHaveTextContent('3')
    expect(screen.getByText('Replies').nextElementSibling).toHaveTextContent('2')
    expect(screen.getByText('Shows secured').nextElementSibling).toHaveTextContent('1')
    expect(screen.getByText('Episodes live').nextElementSibling).toHaveTextContent('1')
    expect(screen.queryByText('Meetings booked')).not.toBeInTheDocument()
    expect(screen.getByText('1 episode live')).toBeInTheDocument()
    expect(screen.getByText('Founder Stories')).toBeInTheDocument()
    expect(screen.getByText(/Emailed Jul 20, 2026/)).toBeInTheDocument()
    // Appears as both a stage badge and a pipeline row label.
    expect(screen.getAllByText('Host replied').length).toBeGreaterThan(0)
    expect(screen.getAllByText('Pitch sent').length).toBeGreaterThan(0)
    expect(screen.getByText('Your personalized pitch is being written')).toBeInTheDocument()
    expect(screen.getByText('5 opens')).toBeInTheDocument()
    // A reply says how it went, not just that it happened.
    expect(screen.queryByText('1 reply')).not.toBeInTheDocument()
    expect(screen.getByText('Host is interested')).toBeInTheDocument()
    // Why the show fits leads; reach and rating follow, and the rating is
    // shown with its count and source.
    expect(screen.getByText('The host interviews operators who scaled service businesses')).toBeInTheDocument()
    expect(screen.getByText(/12.4K listeners/)).toBeInTheDocument()
    expect(screen.getByText('4.8 from 212 ratings on Apple Podcasts')).toBeInTheDocument()
  })

  it('hides a rating that comes without a count, and clamps long titles with the full name on hover', () => {
    render(<PortalOutreach />)
    // t2's bare itunes_rating alone is never shown.
    expect(screen.queryByText('4.8')).not.toBeInTheDocument()
    const title = screen.getByText('Founder Stories')
    expect(title).toHaveAttribute('title', 'Founder Stories')
    expect(title.className).toContain('line-clamp-2')
  })

  it('shows no outcome until the team has classified the reply', () => {
    const base = structuredClone(mockedUseExperience()) as unknown as { data: { outreach_targets: Array<Record<string, unknown>> } }
    base.data.outreach_targets = base.data.outreach_targets.map((target) => ({ ...target, reply_outcome: null }))
    mockedUseExperience.mockReturnValue(base as never)
    render(<PortalOutreach />)
    expect(screen.queryByText('Host is interested')).not.toBeInTheDocument()
    expect(screen.getAllByText('Host replied').length).toBeGreaterThan(0)
  })

  // The stage words are the shared client vocabulary, not the workspace's.
  it('summarizes the pipeline from outreach stages and booking statuses', async () => {
    render(<PortalOutreach />)

    const pipeline = await screen.findByLabelText('Your shows by stage')
    expect(pipeline).toHaveTextContent('Pitch being written')
    expect(pipeline).toHaveTextContent('Pitch sent')
    expect(pipeline).toHaveTextContent('Host replied')
    expect(pipeline).toHaveTextContent('Talking to the host')
    expect(pipeline).toHaveTextContent('Live')
    expect(pipeline).not.toHaveTextContent('Published')
    expect(pipeline).not.toHaveTextContent('Message sent')
    expect(screen.getByLabelText('Bar chart of outreach messages sent per month')).toBeInTheDocument()
  })

  // A pitch added straight into the sending campaign is written and waiting
  // to go out: not "being written", and not yet "sent".
  it('shows a pitch waiting in the sending campaign as scheduled', async () => {
    mockedUseExperience.mockReturnValue({
      data: {
        outreach: null,
        outreach_targets: [
          {
            id: 'q1',
            podcast_name: 'Exit Insights',
            podcast_image_url: null,
            stage: 'queued',
            first_message_at: null,
            queued_at: '2026-11-16T10:00:00.000Z',
            last_activity_at: '2026-11-16T12:00:00.000Z',
            opens: 0,
            replies: 0,
          },
        ],
        bookings: [],
      },
      isLoading: false,
      error: null,
    } as never)

    render(<PortalOutreach />)

    const pipeline = await screen.findByLabelText('Your shows by stage')
    expect(pipeline).toHaveTextContent('Pitch scheduled')
    expect(screen.getByText(/Pitch written and scheduled to send · Added Nov 16, 2026/)).toBeInTheDocument()
    expect(screen.queryByText('Your personalized pitch is being written')).not.toBeInTheDocument()
    expect(screen.queryByText(/Latest activity/)).not.toBeInTheDocument()
  })

  it('filters the activity list by stage', async () => {
    render(<PortalOutreach />)

    const filters = await screen.findByRole('group', { name: 'Filter shows by stage' })
    // "All" is every show, the live booking included: the same total the
    // stage chart above it reports.
    expect(within(filters).getByRole('button', { name: /All 4/ })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByText('4 shows in total.')).toBeInTheDocument()
    fireEvent.click(within(filters).getByRole('button', { name: /Host replied 1/ }))

    expect(screen.getByText('Operator Weekly')).toBeInTheDocument()
    expect(screen.queryByText('Founder Stories')).not.toBeInTheDocument()
    expect(screen.queryByText('Growth Lab')).not.toBeInTheDocument()
  })

  // The pipeline reads the server's totals, which stay exact when the list
  // carries only the two hundred shows furthest along.
  it('draws the pipeline from the server totals and says when the list is partial', async () => {
    mockedUseExperience.mockReturnValue({
      data: {
        outreach: null,
        outreach_pipeline: { preparing: 0, queued: 240, contacted: 10, replied: 0, completed: 0 },
        outreach_targets: [
          { id: 'q1', podcast_name: 'Exit Insights', podcast_image_url: null, stage: 'queued', first_message_at: null, queued_at: null, last_activity_at: null, opens: 0, replies: 0 },
        ],
        bookings: [],
      },
      isLoading: false,
      error: null,
    } as never)

    render(<PortalOutreach />)

    expect((await screen.findByText('Pitches scheduled')).nextElementSibling).toHaveTextContent('240')
    expect(screen.getByText('Your pitch has reached 10 hosts')).toBeInTheDocument()
    expect(screen.getByText('Showing the 1 show furthest along, of 250.')).toBeInTheDocument()
    // No month has anything to chart, so the two charts stay out of the way.
    expect(screen.queryByText('Pitches emailed by month')).not.toBeInTheDocument()
  })

  it('before any outreach, shows one card that says nothing is needed', async () => {
    mockedUseExperience.mockReturnValue({
      data: { outreach: null, outreach_targets: [], bookings: [], review: { awaiting_count: 0, dashboard_slug: 'taylor' } },
      isLoading: false,
      error: null,
    } as never)

    render(<PortalOutreach />)

    expect(await screen.findByText('No outreach yet')).toBeInTheDocument()
    expect(screen.getByText(/Nothing needed from you right now/)).toBeInTheDocument()
    // One card, not an empty chart above an empty list.
    expect(screen.queryByText('Where everything stands')).not.toBeInTheDocument()
    expect(screen.queryByText('Outreach activity')).not.toBeInTheDocument()
  })

  it('before any outreach, sends the client to the shortlist when picks are waiting', async () => {
    mockedUseExperience.mockReturnValue({
      data: { outreach: null, outreach_targets: [], bookings: [], review: { awaiting_count: 4, dashboard_slug: 'taylor' } },
      isLoading: false,
      error: null,
    } as never)

    render(<PortalOutreach />)

    expect(await screen.findByRole('link', { name: 'Review 4 new shows' })).toHaveAttribute('href', '/client/taylor?from=portal')
  })

  it('while loading, shows a placeholder that screen readers announce once', () => {
    mockedUseExperience.mockReturnValue({ data: undefined, isLoading: true, error: null } as never)
    render(<PortalOutreach />)
    const status = screen.getByRole('status')
    expect(status).toHaveAttribute('aria-busy', 'true')
    expect(status).toHaveTextContent('Loading your outreach')
  })

  /*
   * The bug a live account showed: filter chips said "Pitch scheduled 161"
   * while the stage chart said "Pitch sent 161, Pitch scheduled 0", and the
   * tiles, "All" and the chart summed to 181, 184 and 188. Every number on the
   * page now comes from the same stages.
   */
  it('shows the same count for every stage in the chart, the chips and the tiles', async () => {
    mockedUseExperience.mockReturnValue({
      data: {
        outreach: { emails_sent: 400, podcasts_contacted: 181, replies: 9, meetings_booked: 0, in_outreach_count: 0, replied_count: 0, completed_count: 0 },
        outreach_pipeline: { preparing: 0, queued: 0, contacted: 161, replied: 20, completed: 3 },
        outreach_targets: [
          { id: 's1', podcast_name: 'Sent Show', podcast_image_url: null, stage: 'contacted', first_message_at: null, last_activity_at: null, opens: 0, replies: 0 },
          { id: 'r1', podcast_name: 'Replied Show', podcast_image_url: null, stage: 'replied', first_message_at: null, last_activity_at: null, opens: 0, replies: 1 },
        ],
        bookings: [
          { id: 'b1', podcast_name: 'Lisa Show', status: 'conversation_started', recording_date: '2099-12-17', scheduled_date: null, publish_date: null, episode_url: null, podcast_url: null, host_name: 'Lisa Virtue', podcast_image_url: null, podcast_description: null, audience_size: null, itunes_rating: null, episode_count: null },
          { id: 'b2', podcast_name: 'HEARTset', status: 'in_progress', recording_date: null, scheduled_date: '2099-02-04', publish_date: null, episode_url: null, podcast_url: null, host_name: null, podcast_image_url: null, podcast_description: null, audience_size: null, itunes_rating: null, episode_count: null },
          { id: 'b3', podcast_name: 'Talk A', status: 'conversation_started', recording_date: null, scheduled_date: null, publish_date: null, episode_url: null, podcast_url: null, host_name: null, podcast_image_url: null, podcast_description: null, audience_size: null, itunes_rating: null, episode_count: null },
          { id: 'b4', podcast_name: 'Talk B', status: 'in_progress', recording_date: null, scheduled_date: null, publish_date: null, episode_url: null, podcast_url: null, host_name: null, podcast_image_url: null, podcast_description: null, audience_size: null, itunes_rating: null, episode_count: null },
        ],
      },
      isLoading: false,
      error: null,
    } as never)

    render(<PortalOutreach />)

    const chart = await screen.findByLabelText('Your shows by stage')
    const chartCount = (label: string) => {
      const row = within(chart).getByText(label).closest('li') as HTMLElement
      return Number(row.lastElementChild?.textContent)
    }
    const chips = screen.getByRole('group', { name: 'Filter shows by stage' })
    const chipCount = (label: string) => {
      const chip = within(chips).getByRole('button', { name: new RegExp(`^${label} \\d+$`) })
      return Number(chip.textContent?.replace(label, '').trim())
    }

    for (const label of ['Pitch sent', 'Host replied', 'Conversation closed', 'Talking to the host', 'Recording planned']) {
      expect(chipCount(label)).toBe(chartCount(label))
    }
    expect(within(chips).queryByRole('button', { name: /Pitch scheduled/ })).not.toBeInTheDocument()
    expect(chartCount('Pitch scheduled')).toBe(0)

    const stageSum = Array.from(chart.querySelectorAll('li')).reduce((total, row) => total + Number(row.lastElementChild?.textContent), 0)
    expect(stageSum).toBe(188)
    expect(chipCount('All')).toBe(188)
    expect(screen.getByText('188 shows in total.')).toBeInTheDocument()
    expect(screen.getByText('Hosts contacted').nextElementSibling).toHaveTextContent('188')
    expect(screen.getByText('Shows secured').nextElementSibling).toHaveTextContent('2')
    expect(screen.getByText('2 recordings planned, 2 more hosts in conversation')).toBeInTheDocument()
  })
})
