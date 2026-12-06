import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { toast } from 'sonner'

import PortalDashboardMvp from '@/pages/portal/DashboardMvp'
import { useClientPortal } from '@/contexts/ClientPortalContext'
import {
  getPortalExperience,
  removePortalCalendarEvent,
  setPortalNotifications,
  type PortalExperienceBooking,
  type PortalExperienceOverview,
} from '@/services/clientPortal'

const config = vi.hoisted(() => ({
  global: null as null | { name: string; email: string; role?: string; bookingUrl?: string },
  overrides: {} as Record<string, { name: string; email: string; bookingUrl?: string }>,
  timing: {} as Record<string, string>,
}))

vi.mock('@/lib/portalConfig', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/portalConfig')>()
  return {
    ...actual,
    resolveTeamContact: (clientId: string) => actual.resolveTeamContact(clientId, config.overrides, config.global),
    stageTimingLine: (index: number) => actual.stageTimingLine(index, config.timing),
  }
})
vi.mock('@/components/portal/PortalLayout', () => ({ PortalLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }))
vi.mock('@/contexts/ClientPortalContext', () => ({ useClientPortal: vi.fn() }))
vi.mock('@/services/clientPortal', () => ({ getPortalExperience: vi.fn(), removePortalCalendarEvent: vi.fn(), setPortalNotifications: vi.fn() }))
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }))
// The prep kit's guide list reads its own query; these pages are not under test for it.
vi.mock('@/hooks/usePortalGuestResources', () => ({ usePortalGuestResources: () => ({ data: [] }) }))

const clientId = '22222222-2222-4222-8222-222222222222'

const localDay = (offset: number) => {
  const date = new Date(Date.now() + offset * 86_400_000)
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

const booking = (id: string, status: string, extra: Partial<PortalExperienceBooking> = {}): PortalExperienceBooking => ({
  id, podcast_name: `Show ${id}`, podcast_url: null, host_name: null, scheduled_date: null, recording_date: null, publish_date: null,
  status, episode_url: null, podcast_image_url: null, podcast_description: null, audience_size: null, itunes_rating: null, episode_count: null,
  ...extra,
})

const overview = (bookings: PortalExperienceBooking[], awaiting = 0): PortalExperienceOverview => ({
  profile: { name: 'Robin Client', photo_url: null, bio: null, media_kit_url: null, calendar_link: null, dashboard_tagline: null, notifications_enabled: true },
  review: { dashboard_slug: 'robin', total_visible: 10, awaiting_count: awaiting, approved_count: 10 - awaiting, rejected_count: 0 },
  outreach: null,
  outreach_pipeline: { preparing: 0, queued: 0, contacted: 40, replied: 5, completed: 0 },
  outreach_targets: [],
  pitch_profile: null,
  bookings,
})

const renderPage = () => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <MemoryRouter><PortalDashboardMvp /></MemoryRouter>
  </QueryClientProvider>,
)

const nextStep = () => screen.getByRole('region', { name: 'Your next step' })

describe('dashboard next step, team and timing', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    config.global = null
    config.overrides = {}
    config.timing = {}
    vi.mocked(useClientPortal).mockReturnValue({
      client: { id: clientId, name: 'Robin Client', dashboard_slug: 'robin' },
      isImpersonating: false,
    } as never)
  })

  it('says plainly when nothing is needed', async () => {
    vi.mocked(getPortalExperience).mockResolvedValue(overview([booking('talk', 'in_progress')]))
    renderPage()
    expect(await screen.findByText("Nothing needed from you right now. We'll email you when that changes.")).toBeInTheDocument()
  })

  it('shows one action and keeps the rest behind "+n more", in priority order', async () => {
    vi.mocked(getPortalExperience).mockResolvedValue(overview([
      booking('prep', 'booked', { recording_date: localDay(3) }),
      booking('confirm', 'conversation_started', { recording_date: localDay(5) }),
    ], 2))
    renderPage()
    await screen.findByRole('region', { name: 'Your next step' })
    expect(within(nextStep()).getByText('Confirm your recording time for Show confirm')).toBeInTheDocument()
    expect(within(nextStep()).queryByText(/^Prep for Show prep/)).not.toBeInTheDocument()
    fireEvent.click(within(nextStep()).getByRole('button', { name: '+2 more' }))
    const more = within(nextStep()).getByRole('list', { name: 'More next steps' })
    expect(within(more).getAllByRole('listitem').map((item) => item.querySelector('p')?.textContent))
      .toEqual([expect.stringMatching(/^Prep for Show prep on /), 'Review 2 new shows'])
  })

  it('opens the show details from a prep step', async () => {
    vi.mocked(getPortalExperience).mockResolvedValue(overview([booking('prep', 'booked', { recording_date: localDay(3), host_name: 'Dana Host' })]))
    renderPage()
    await screen.findByRole('region', { name: 'Your next step' })
    fireEvent.click(within(nextStep()).getByRole('button', { name: /See show details/ }))
    expect(await screen.findByRole('dialog')).toHaveTextContent('Hosted by Dana Host')
  })

  it('shows the global team contact when the client has no override, one click to email', async () => {
    config.global = { name: 'Jordan Lee', email: 'team@example.com', role: 'Bookings and prep' }
    config.overrides = { 'someone-else': { name: 'Sam Rivera', email: 'sam@example.com' } }
    vi.mocked(getPortalExperience).mockResolvedValue(overview([booking('talk', 'in_progress')]))
    renderPage()
    const team = await screen.findByRole('region', { name: 'Your team' })
    expect(team).toHaveTextContent('Jordan Lee')
    expect(team).toHaveTextContent('JL')
    expect(within(team).getByRole('link', { name: /Message Jordan/ }))
      .toHaveAttribute('href', 'mailto:team@example.com?subject=Question%20from%20Robin%20Client')
    expect(within(team).queryByRole('link', { name: /Book a call/ })).not.toBeInTheDocument()
  })

  it('uses the client override, with a call link when one exists', async () => {
    config.global = { name: 'Jordan Lee', email: 'team@example.com' }
    config.overrides = { [clientId]: { name: 'Sam Rivera', email: 'sam@example.com', bookingUrl: 'https://cal.example.com/sam' } }
    vi.mocked(getPortalExperience).mockResolvedValue(overview([]))
    renderPage()
    const team = await screen.findByRole('region', { name: 'Your team' })
    expect(team).toHaveTextContent('Sam Rivera')
    expect(within(team).getByRole('link', { name: /Book a call/ })).toHaveAttribute('href', 'https://cal.example.com/sam')
  })

  it('hides the team block when no contact is configured', async () => {
    vi.mocked(getPortalExperience).mockResolvedValue(overview([]))
    renderPage()
    await screen.findByRole('region', { name: 'Your next step' })
    expect(screen.queryByRole('region', { name: 'Your team' })).not.toBeInTheDocument()
  })

  it('hides the stage timing line when config is missing, and shows it when set', async () => {
    vi.mocked(getPortalExperience).mockResolvedValue(overview([]))
    const { unmount } = renderPage()
    await screen.findByText('5 hosts have replied')
    expect(screen.queryByText(/usually takes/)).not.toBeInTheDocument()
    unmount()

    config.timing = { host_reply_to_booked: '2 to 3 weeks' }
    renderPage()
    expect(await screen.findByText('Host reply to booked usually takes 2 to 3 weeks.')).toBeInTheDocument()
  })

  it('never shows a zero tile, and shows the reply rate', async () => {
    vi.mocked(getPortalExperience).mockResolvedValue(overview([]))
    renderPage()
    expect(await screen.findByText('Replies')).toBeInTheDocument()
    expect(screen.getByText('11% reply rate')).toBeInTheDocument()
    for (const label of ['Episodes live', 'Shows secured', 'Recordings planned']) {
      expect(screen.queryByText(label)).not.toBeInTheDocument()
    }
  })

  it('lists recent activity with a link to all of it, or says what will appear', async () => {
    vi.mocked(getPortalExperience).mockResolvedValue(overview([]))
    renderPage()
    const feed = await screen.findByRole('region', { name: 'Recent activity' })
    expect(feed).toHaveTextContent('Activity will show up here as hosts respond.')
    expect(within(feed).getByRole('link', { name: 'See all activity' })).toHaveAttribute('href', '/portal/outreach')
  })

  it('in preview, renders every action but fires no write and opens nothing', async () => {
    vi.mocked(useClientPortal).mockReturnValue({
      client: { id: clientId, name: 'Robin Client', dashboard_slug: 'robin' },
      isImpersonating: true,
    } as never)
    config.global = { name: 'Jordan Lee', email: 'team@example.com', bookingUrl: 'https://cal.example.com/j' }
    vi.mocked(getPortalExperience).mockResolvedValue(overview([
      booking('prep', 'booked', { recording_date: localDay(3) }),
      booking('own', 'booked', { created_by_client: true, recording_date: localDay(30) }),
    ], 1))
    renderPage()
    await screen.findByRole('region', { name: 'Your next step' })

    fireEvent.click(within(nextStep()).getByRole('button', { name: /See show details/ }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    const team = screen.getByRole('region', { name: 'Your team' })
    for (const link of within(team).getAllByRole('link')) {
      // fireEvent returns false when the default (navigation) was prevented.
      expect(fireEvent.click(link)).toBe(false)
    }
    expect(screen.getByRole('switch', { name: 'Email updates' })).toBeDisabled()

    // A self-added event's Remove does nothing either.
    const ownDetails = screen.getAllByRole('button', { name: 'Details' })
      .find((button) => button.closest('.py-4')?.textContent?.includes('Show own'))!
    fireEvent.click(ownDetails)
    const remove = await screen.findByRole('button', { name: /Remove/ })
    fireEvent.click(remove)
    fireEvent.click(remove)

    await waitFor(() => expect(toast.info).toHaveBeenCalled())
    expect(setPortalNotifications).not.toHaveBeenCalled()
    expect(removePortalCalendarEvent).not.toHaveBeenCalled()
  })
})
