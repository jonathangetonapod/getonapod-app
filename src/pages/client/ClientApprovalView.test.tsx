import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { HelmetProvider } from 'react-helmet-async'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import ClientApprovalView from '@/pages/client/ClientApprovalView'

vi.mock('canvas-confetti', () => ({ default: vi.fn() }))
vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn(), info: vi.fn() } }))
import { toast } from 'sonner'

const dashboard = {
  id: '22222222-2222-4222-8222-222222222222',
  name: 'Dallas Fontaine',
  bio: 'Dallas helps leaders communicate with clarity and build lasting authority.',
  photo_url: null,
  media_kit_url: 'https://example.com/media-kit',
  dashboard_tagline: 'Conversations where practical leadership and communication expertise can create real value.',
  dashboard_view_count: 12,
  dashboard_last_viewed_at: null,
  dashboard_enabled: true,
  workspace: {
    name: 'Northstar Advisory',
    logo_url: 'https://project.supabase.co/storage/v1/object/public/workspace-logos/northstar/logo.png',
    primary_color: '#16324F',
    accent_color: '#E07A5F',
  },
}

const podcasts = [
  {
    podcast_id: 'show-one',
    podcast_name: 'The Clear Leader',
    podcast_description: 'Conversations about practical leadership and communication.',
    podcast_image_url: null,
    podcast_url: 'https://example.com/clear-leader',
    publisher_name: 'Morgan Host',
    itunes_rating: 4.9,
    episode_count: 146,
    audience_size: 42000,
    podcast_categories: [{ category_id: 'leadership', category_name: 'Leadership' }],
    last_posted_at: '2026-07-20T00:00:00.000Z',
    is_featured: true,
    featured_order: 1,
    display_order: 1,
    ai_clean_description: 'A thoughtful show for leaders building strong teams.',
    ai_fit_reasons: ['Dallas can give this audience a practical framework for communicating under pressure.'],
    ai_pitch_angles: [],
    demographics: null,
  },
  {
    podcast_id: 'show-two',
    podcast_name: 'Founder Signal',
    podcast_description: 'How founders build trust and momentum.',
    podcast_image_url: null,
    podcast_url: 'https://example.com/founder-signal',
    publisher_name: 'Taylor Host',
    itunes_rating: 4.7,
    episode_count: 82,
    audience_size: 18000,
    podcast_categories: [{ category_id: 'business', category_name: 'Business' }],
    last_posted_at: '2026-07-18T00:00:00.000Z',
    is_featured: false,
    featured_order: null,
    display_order: 2,
    ai_clean_description: 'A founder interview show focused on trust and growth.',
    ai_fit_reasons: ['Dallas can connect clear positioning with durable founder trust.'],
    ai_pitch_angles: [],
    demographics: null,
  },
]

let feedback = [
  {
    id: 'feedback-one',
    client_id: dashboard.id,
    podcast_id: 'show-one',
    podcast_name: 'The Clear Leader',
    status: 'approved' as const,
    notes: null,
    created_at: '2026-07-22T00:00:00.000Z',
    updated_at: '2026-07-22T00:00:00.000Z',
  },
]

function jsonResponse(body: unknown) {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  })
}

function renderDashboard({ preview = false, query = '' }: { preview?: boolean; query?: string } = {}) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <HelmetProvider>
      <QueryClientProvider client={queryClient}>
        <MemoryRouter
          initialEntries={['/client/dallas-fontaine-a0fd037530f8577cc03eb87b' + (query ? `?${query}` : preview ? '?preview=1' : '')]}
          future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
        >
          <Routes>
            <Route path="/client/:slug" element={<ClientApprovalView />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    </HelmetProvider>,
  )
}

describe('ClientApprovalView', () => {
  beforeEach(() => {
    feedback = [
      {
        id: 'feedback-one',
        client_id: dashboard.id,
        podcast_id: 'show-one',
        podcast_name: 'The Clear Leader',
        status: 'approved',
        notes: null,
        created_at: '2026-07-22T00:00:00.000Z',
        updated_at: '2026-07-22T00:00:00.000Z',
      },
    ]

    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      const body = JSON.parse(String(init?.body || '{}')) as { action?: string; podcast_id?: string; podcast_name?: string; status?: 'approved' | 'rejected' | null; notes?: string | null }

      if (url.includes('/get-client-podcasts')) return jsonResponse({ podcasts })
      if (body.action === 'get') return jsonResponse({ dashboard })
      if (body.action === 'feedback_list') return jsonResponse({ feedback })
      if (body.action === 'feedback_upsert' && body.podcast_id) {
        const saved = {
          id: feedback.find((entry) => entry.podcast_id === body.podcast_id)?.id || `feedback-${body.podcast_id}`,
          client_id: dashboard.id,
          podcast_id: body.podcast_id,
          podcast_name: body.podcast_name || null,
          status: body.status ?? null,
          notes: body.notes ?? null,
          created_at: '2026-07-22T00:00:00.000Z',
          updated_at: '2026-07-23T00:00:00.000Z',
        }
        feedback = [...feedback.filter((entry) => entry.podcast_id !== body.podcast_id), saved as (typeof feedback)[number]]
        return jsonResponse({ feedback: saved })
      }

      return new Response(JSON.stringify({ error: 'Unexpected request' }), { status: 400 })
    }))
  })

  it('leads with a focused campaign and removes the repetitive database framing', async () => {
    renderDashboard()

    expect(await screen.findByRole('heading', { name: 'The right rooms for your next big ideas.' })).toBeInTheDocument()
    expect(screen.getByText('Prepared for Dallas Fontaine')).toBeInTheDocument()
    expect(screen.getAllByText('Northstar Advisory').length).toBeGreaterThan(0)
    expect(screen.getByAltText('Northstar Advisory logo')).toBeInTheDocument()
    expect(screen.queryByText('Get On A Pod')).not.toBeInTheDocument()
    // Ten, or the whole list when it is shorter than ten.
    const firstBatch = screen.getByRole('group', { name: 'First shortlist goal' })
    expect(within(firstBatch).getByText('Choose 2 shows to start')).toBeInTheDocument()
    expect(within(firstBatch).getByText('1 of 2 chosen')).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: /Top matches 2/i })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('heading', { name: 'The Clear Leader' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Founder Signal' })).toBeInTheDocument()
    expect(screen.queryByText('Featured Opportunities')).not.toBeInTheDocument()
    expect(screen.queryByText('Your Podcast Opportunities')).not.toBeInTheDocument()
    expect(screen.queryByText('AI Ready')).not.toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'What happens next' })).toBeInTheDocument()
    expect(screen.getByText('Northstar Advisory pitches the hosts')).toBeInTheDocument()
    expect(screen.queryByText('Curated matches')).not.toBeInTheDocument()
    expect(screen.queryByText('Avg. Apple rating')).not.toBeInTheDocument()
    expect(screen.queryByText(/Top match #/)).not.toBeInTheDocument()
    expect(screen.queryByPlaceholderText('Search shows, hosts, or topics')).not.toBeInTheDocument()
    expect(screen.queryByText(/not another spreadsheet/)).not.toBeInTheDocument()
    expect(screen.queryByText('Available add-on')).not.toBeInTheDocument()
    expect(screen.queryByText(/Clips & analytics/)).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Open your portal' }))
      .toHaveAttribute('href', '/portal/login?b=dallas-fontaine-a0fd037530f8577cc03eb87b')
  })

  // The page explains itself; the walkthrough waits under "How it works".
  it('does not open the walkthrough on a first visit', async () => {
    renderDashboard()
    await screen.findByRole('heading', { name: 'The Clear Leader' })

    await new Promise((resolve) => setTimeout(resolve, 1200))
    expect(screen.queryByRole('dialog', { name: 'How this works' })).not.toBeInTheDocument()

    fireEvent.click(screen.getAllByRole('button', { name: /How it works/i })[0])
    const tour = await screen.findByRole('dialog', { name: 'How this works' })
    expect(within(tour).getByRole('button', { name: 'Skip' })).toBeInTheDocument()
    expect(tour.textContent).not.toMatch(/!/u)
  })

  // The last decision is a state of the page, not a toast that disappears.
  it('says what happens next once every show has a decision', async () => {
    renderDashboard()
    await screen.findByRole('heading', { name: 'The Clear Leader' })
    expect(screen.queryByText(/You have reviewed all/)).not.toBeInTheDocument()

    fireEvent.click(screen.getAllByRole('button', { name: 'Not a fit' })[1])

    expect(await screen.findByText('You have reviewed all 2 shows')).toBeInTheDocument()
    expect(screen.getByText(/Northstar Advisory will start outreach on your 1 pick\./)).toBeInTheDocument()
    expect(screen.getByText(/There is nothing to submit/)).toBeInTheDocument()
    expect(toast.success).not.toHaveBeenCalled()
  })

  it('tells the client to wait when saving is throttled', async () => {
    const baseFetch = globalThis.fetch as (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body || '{}')) as { action?: string }
      if (body.action === 'feedback_upsert') {
        return new Response('not json', { status: 429 })
      }
      return baseFetch(input, init)
    }))
    renderDashboard()
    await screen.findByRole('heading', { name: 'The Clear Leader' })

    fireEvent.click(screen.getAllByRole('button', { name: 'Not a fit' })[1])

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(
      'You are saving choices faster than we can record them. Wait a few minutes, then try again.',
    ))
    expect(screen.queryByText('You have reviewed all 2 shows')).not.toBeInTheDocument()
  })

  it('offers a way back when opened from the portal', async () => {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    render(
      <HelmetProvider>
        <QueryClientProvider client={queryClient}>
          <MemoryRouter
            initialEntries={['/client/dallas-fontaine-a0fd037530f8577cc03eb87b?from=portal']}
            future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
          >
            <Routes>
              <Route path="/client/:slug" element={<ClientApprovalView />} />
            </Routes>
          </MemoryRouter>
        </QueryClientProvider>
      </HelmetProvider>,
    )
    await screen.findByRole('heading', { name: 'The Clear Leader' })

    expect(screen.getByRole('link', { name: /Back to your portal/ })).toHaveAttribute('href', '/portal/dashboard')
    expect(screen.getByRole('link', { name: 'Open your portal' })).toHaveAttribute('href', '/portal/dashboard')
  })

  it('keeps positive choices in My picks and uses direct decision language', async () => {
    renderDashboard()
    await screen.findByRole('heading', { name: 'The Clear Leader' })

    fireEvent.click(screen.getByRole('tab', { name: /My picks 1/i }))

    expect(screen.getByRole('heading', { name: 'Shows you are interested in' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'The Clear Leader' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Founder Signal' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Interested' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Not a fit' })).toBeInTheDocument()
    expect(screen.queryByText('Approved')).not.toBeInTheDocument()
    expect(screen.queryByText('Rejected')).not.toBeInTheDocument()
  })

  it('supports a one-show-at-a-time focused review and persists the choice', async () => {
    renderDashboard()
    await screen.findByRole('heading', { name: 'The Clear Leader' })

    fireEvent.click(screen.getAllByRole('button', { name: /Focused review/i })[0])
    const review = screen.getByRole('dialog', { name: 'Focused review' })
    expect(within(review).getByRole('heading', { name: 'Founder Signal' })).toBeInTheDocument()
    expect(within(review).getByText('Dallas can connect clear positioning with durable founder trust.')).toBeInTheDocument()

    fireEvent.click(within(review).getByRole('button', { name: 'Interested' }))

    await waitFor(() => expect(feedback.find((entry) => entry.podcast_id === 'show-two')?.status).toBe('approved'))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Focused review' })).not.toBeInTheDocument())
  })

  it('scopes focused review to My picks when that view is active', async () => {
    renderDashboard()
    await screen.findByRole('heading', { name: 'The Clear Leader' })

    fireEvent.click(screen.getByRole('tab', { name: /My picks 1/i }))
    fireEvent.click(screen.getByRole('button', { name: 'Focused review · My picks' }))

    const review = screen.getByRole('dialog', { name: 'Focused review' })
    expect(within(review).getByRole('heading', { name: 'The Clear Leader' })).toBeInTheDocument()
    expect(within(review).getByText(/My picks · Match 1 of 1/iu)).toBeInTheDocument()
  })

  // A card-level click sends no notes; the saved note must survive it rather
  // than being overwritten with null.
  it('keeps the saved note when a card-level choice is made', async () => {
    feedback[0] = { ...feedback[0], status: null, notes: 'Keep the intro short' }
    renderDashboard()
    await screen.findByRole('heading', { name: 'The Clear Leader' })

    fireEvent.click(screen.getAllByRole('button', { name: 'Interested' })[0])

    await waitFor(() => {
      const upsert = vi.mocked(fetch).mock.calls
        .map((call) => JSON.parse(String((call[1] as RequestInit | undefined)?.body || '{}')) as { action?: string; podcast_id?: string; notes?: string | null })
        .find((body) => body.action === 'feedback_upsert' && body.podcast_id === 'show-one')
      expect(upsert?.notes).toBe('Keep the intro short')
    })
  })

  it('does not save choices in admin preview', async () => {
    renderDashboard({ preview: true })
    await screen.findByRole('heading', { name: 'The Clear Leader' })
    expect(screen.getByRole('status')).toHaveTextContent(/admin preview/iu)

    fireEvent.click(screen.getAllByRole('button', { name: 'Interested' })[0])

    await waitFor(() => expect(toast.info).toHaveBeenCalledWith('Preview only. Choices are not saved.'))
    const upserts = vi.mocked(fetch).mock.calls
      .map((call) => JSON.parse(String((call[1] as RequestInit | undefined)?.body || '{}')) as { action?: string })
      .filter((body) => body.action === 'feedback_upsert')
    expect(upserts).toHaveLength(0)
  })

  it('uses the active Explore all filters for focused review', async () => {
    renderDashboard()
    await screen.findByRole('heading', { name: 'The Clear Leader' })

    fireEvent.click(screen.getByRole('tab', { name: /Explore all 2/i }))
    fireEvent.change(screen.getByPlaceholderText('Search shows, hosts, or topics'), {
      target: { value: 'Founder' },
    })
    await waitFor(() => expect(screen.queryByRole('heading', { name: 'The Clear Leader' })).not.toBeInTheDocument())
    fireEvent.click(screen.getByRole('button', { name: 'Focused review · Explore all' }))

    const review = screen.getByRole('dialog', { name: 'Focused review' })
    expect(within(review).getByRole('heading', { name: 'Founder Signal' })).toBeInTheDocument()
    expect(within(review).getByText(/Explore all · Match 1 of 1/iu)).toBeInTheDocument()
  })

  // A link sent for particular shows opens on those shows, not the whole list.
  it('opens a link for several shows on just those shows', async () => {
    renderDashboard({ query: 'shows=show-two,show-one' })
    await screen.findByRole('heading', { name: 'Founder Signal' })

    expect(screen.getByRole('tab', { name: /Sent to you 2/i })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('heading', { name: 'Shows picked for you' })).toBeInTheDocument()
    const sent = screen.getByRole('group', { name: 'Shows sent to you' })
    expect(within(sent).getByText('2 shows sent to you')).toBeInTheDocument()
    expect(within(sent).getByText('1 of 2 decided')).toBeInTheDocument()
    expect(screen.queryByRole('group', { name: 'First shortlist goal' })).not.toBeInTheDocument()
    // Listed in the order the link gives, with their stats on the card.
    const titles = screen.getAllByRole('heading', { level: 3 }).map((heading) => heading.textContent)
    expect(titles.slice(0, 2)).toEqual(['Founder Signal', 'The Clear Leader'])
    expect(screen.getByText('18K est. listeners')).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('tab', { name: /Explore all 2/i }))
    expect(screen.getByRole('heading', { name: 'Explore every opportunity' })).toBeInTheDocument()
  })

  it('opens a link for one show on that show\'s full profile', async () => {
    renderDashboard({ query: 'shows=show-two' })

    const profile = await screen.findByRole('dialog', { name: 'Founder Signal' })
    expect(within(profile).getByText('Est. listeners')).toBeInTheDocument()
    expect(within(profile).getByText('Episodes')).toBeInTheDocument()
    // The sheet is modal, so the page behind it is hidden until it closes.
    expect(screen.getByRole('tab', { name: /Sent to you 1/i, hidden: true })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('group', { name: 'Shows sent to you', hidden: true })).toHaveTextContent('0 of 1 decided')
  })

  it('falls back to the usual page when the linked shows are no longer on the list', async () => {
    renderDashboard({ query: 'shows=removed-show' })
    await screen.findByRole('heading', { name: 'Founder Signal' })

    await waitFor(() => expect(screen.getByRole('tab', { name: /Top matches 2/i })).toHaveAttribute('aria-selected', 'true'))
    expect(screen.queryByRole('tab', { name: /Sent to you/i })).not.toBeInTheDocument()
    expect(screen.getByRole('group', { name: 'First shortlist goal' })).toBeInTheDocument()
  })
})
