import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { toast } from 'sonner'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import WorkspaceClientPitch from '@/pages/app/WorkspaceClientPitch'
import { useAuth } from '@/contexts/AuthContext'
import { PROMPT_VARIABLES } from '@/lib/promptVariables'
import { getWorkspaceClientDetail, getWorkspaceClients, updateWorkspaceClient, type WorkspaceClientDetail as WorkspaceClientDetailData } from '@/services/clients'
import {
  ensureClientShortlistEpisodes,
  generateClientShortlistPitch,
  getClientShortlist,
  getClientShortlistResearchDocument,
  getPromptPreview,
  runClientShortlistEmailSearch,
  runClientShortlistResearch,
  saveClientShortlistRecipients,
  updateClientShortlistPodcast,
  type ClientShortlistPodcast,
} from '@/services/clientShortlist'
import {
  getClientInstantlyCampaignLinks,
  getClientSdrPrompts,
  getWorkspaceCampaign,
  getWorkspacePromptModels,
  getClientPromptRequirements,
  getWorkspacePromptRequirements,
  resetClientPromptRequirements,
  setClientPromptRequirements,
  getWorkspaceResearchPromptOverrides,
  prepareWorkspaceCampaignPodcast,
  removeWorkspaceCampaignLead,
  saveWorkspaceCampaignPitch,
  setWorkspacePromptModel,
  setClientSdrPrompt,
} from '@/services/workspaceCampaigns'

vi.mock('@/contexts/AuthContext', () => ({ useAuth: vi.fn() }))
vi.mock('@/services/clients', () => ({
  getWorkspaceClientDetail: vi.fn(),
  getWorkspaceClients: vi.fn(),
  updateWorkspaceClient: vi.fn(),
  updateWorkspaceClientProfile: vi.fn(),
}))
vi.mock('@/services/clientShortlist', () => ({
  ensureClientShortlistEpisodes: vi.fn(),
  generateClientShortlistPitch: vi.fn(),
  getClientShortlist: vi.fn(),
  getClientShortlistResearchDocument: vi.fn(),
  getPromptPreview: vi.fn(),
  refreshClientShortlistEpisodes: vi.fn(),
  runClientShortlistEmailSearch: vi.fn(),
  runClientShortlistResearch: vi.fn(),
  saveClientShortlistRecipients: vi.fn(),
  updateClientShortlistPodcast: vi.fn(),
}))
vi.mock('@/services/workspaceCampaigns', () => ({
  getWorkspaceCampaign: vi.fn(),
  // Omitting this made the flow's links query throw, React Query swallow it,
  // and every test exercise the no-links path, so a picker test written
  // against the mock would have passed without rendering a picker at all.
  getClientInstantlyCampaignLinks: vi.fn(),
  prepareWorkspaceCampaignPodcast: vi.fn(),
  removeWorkspaceCampaignLead: vi.fn(),
  saveWorkspaceCampaignPitch: vi.fn(),
  getWorkspacePromptModels: vi.fn(),
  setWorkspacePromptModel: vi.fn(),
  getWorkspacePromptRequirements: vi.fn(),
  setWorkspacePromptRequirements: vi.fn(),
  getClientPromptRequirements: vi.fn(),
  resetClientPromptRequirements: vi.fn(),
  setClientPromptRequirements: vi.fn(),
  getWorkspaceResearchPromptOverrides: vi.fn(),
  getClientSdrPrompts: vi.fn(),
  setClientSdrPrompt: vi.fn(),
  resetClientSdrPrompt: vi.fn(),
}))
vi.mock('@/components/admin/WorkspaceSwitcher', () => ({ WorkspaceSwitcher: () => <div>Workspace switcher</div> }))
vi.mock('sonner', () => ({ toast: { error: vi.fn(), info: vi.fn(), success: vi.fn(), warning: vi.fn() } }))

const mockedUseAuth = vi.mocked(useAuth)
const mockedDetail = vi.mocked(getWorkspaceClientDetail)
const workspaceId = '11111111-1111-4111-8111-111111111111'
const clientId = '22222222-2222-4222-8222-222222222222'
const podcastRowId = '33333333-3333-4333-8333-333333333333'
const tenantPath = `/app/clients/${clientId}/podcasts/${podcastRowId}/pitch`
const adminPath = `/app/workspaces/${workspaceId}/clients/${clientId}/podcasts/${podcastRowId}/pitch`

// Only what the page reads: the workspace for the shell, the viewer's role
// for the owner controls, and the client's name and bio for the flow.
const detail = {
  workspace: {
    id: workspaceId,
    name: 'Acme Workspace',
    slug: 'acme-workspace',
    status: 'active',
    is_default: false,
    logo_path: null,
    logo_updated_at: null,
  },
  viewer_role: 'owner',
  can_manage: true,
  client: {
    id: clientId,
    workspace_id: workspaceId,
    name: 'Taylor Client',
    bio: 'Taylor helps founders turn complicated ideas into practical growth systems.',
    status: 'active',
  },
  dashboard: {},
  outreach: {},
  bookings: [],
  onboarding: null,
} as unknown as WorkspaceClientDetailData

function podcast(overrides: Partial<ClientShortlistPodcast> = {}): ClientShortlistPodcast {
  return {
    id: '33333333-3333-4333-8333-333333333333',
    client_id: clientId,
    podcast_id: 'podcast-one',
    podcast_name: 'Founder Stories',
    podcast_description: 'Conversations with company builders.',
    podcast_image_url: null,
    podcast_url: 'https://example.com/founder-stories',
    publisher_name: 'Example Media',
    itunes_rating: 4.8,
    episode_count: 120,
    audience_size: 24_000,
    last_posted_at: '2026-07-20T00:00:00.000Z',
    podcast_categories: [
      { category_id: 'business', category_name: 'Business' },
      { category_id: 'entrepreneurship', category_name: 'Entrepreneurship' },
    ],
    podcast_email: 'hello@founderstories.fm',
    ai_clean_description: null,
    ai_fit_reasons: null,
    ai_pitch_angles: null,
    ai_analyzed_at: '2026-07-21T00:00:00.000Z',
    // Legacy ai_analyzed_at alone no longer unlocks the pitch flow — the
    // fixture must have completed the real prompt pipeline.
    research_progress: {
      status: 'completed',
      current_stage: null,
      completed_stages: ['podcast_profile', 'recent_episodes', 'host_profile', 'guest_patterns', 'guest_fit', 'pitch_angles'],
      started_at: '2026-07-21T00:00:00.000Z',
      updated_at: '2026-07-21T00:02:00.000Z',
    },
    visibility: 'visible',
    display_order: 0,
    is_featured: true,
    featured_order: 0,
    operator_notes: null,
    archived_at: null,
    feedback_status: 'approved',
    feedback_notes: 'This one looks great.',
    feedback_updated_at: '2026-07-22T00:00:00.000Z',
    prior_outreach_at: null,
    created_at: '2026-07-20T00:00:00.000Z',
    updated_at: '2026-07-22T00:00:00.000Z',
    ...overrides,
  }
}

function renderRoutes(path: string) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[path]} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <Routes>
          <Route path="/app/clients/:clientId/podcasts/:podcastId/pitch" element={<WorkspaceClientPitch />} />
          <Route
            path="/app/workspaces/:workspaceId/clients/:clientId/podcasts/:podcastId/pitch"
            element={<WorkspaceClientPitch platformWorkspaceId={workspaceId} />}
          />
          <Route path="/app/clients/:clientId" element={<div>Client detail page</div>} />
          <Route path="/app/workspaces/:workspaceId/clients/:clientId" element={<div>Client detail page</div>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
  return queryClient
}

async function renderPage(options: { viewerRole?: WorkspaceClientDetailData['viewer_role']; path?: string } = {}) {
  if (options.viewerRole) mockedDetail.mockResolvedValue({ ...detail, viewer_role: options.viewerRole })
  const queryClient = renderRoutes(options.path ?? tenantPath)
  await screen.findByRole('heading', { name: 'Write a pitch for Founder Stories' })
  return queryClient
}

describe('WorkspaceClientPitch', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    window.localStorage.clear()
    mockedUseAuth.mockReturnValue({
      user: { id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', email: 'owner@example.com' },
      workspace: { id: workspaceId, name: 'Acme Workspace', is_default: false },
      membership: { role: 'owner', full_name: 'Workspace Owner' },
      isPlatformAdmin: false,
      signOut: vi.fn(),
    } as never)
    mockedDetail.mockResolvedValue(detail)
    // The shell's working-client picker reads the client list.
    vi.mocked(getWorkspaceClients).mockResolvedValue([])
    vi.mocked(ensureClientShortlistEpisodes).mockResolvedValue({ episodes: [], last_posted_at: null, episodes_fetched_at: null })
    vi.mocked(getPromptPreview).mockResolvedValue(null as never)
    vi.mocked(getWorkspaceResearchPromptOverrides).mockResolvedValue({})
    vi.mocked(getWorkspacePromptModels).mockResolvedValue([])
    vi.mocked(getWorkspacePromptRequirements).mockResolvedValue({})
    vi.mocked(getClientPromptRequirements).mockResolvedValue({})
    // restoreMocks wipes the factory default, so without this the client layer
    // resolves undefined and every other test exercises the prompt editor
    // against an ERRORED query rather than a client with no prompts of its own.
    vi.mocked(getClientSdrPrompts).mockResolvedValue({})
    // Research and email searches stay pending so tests can assert the in-flight UI.
    vi.mocked(runClientShortlistResearch).mockImplementation(() => new Promise(() => {}))
    vi.mocked(runClientShortlistEmailSearch).mockImplementation(() => new Promise(() => {}))
    vi.mocked(generateClientShortlistPitch).mockResolvedValue({
      subject: 'Research-backed pitch subject',
      body: 'Research-backed pitch body',
    } as never)
    vi.mocked(getClientShortlistResearchDocument).mockResolvedValue(null)
    vi.mocked(getClientShortlist).mockResolvedValue({
      client: { id: clientId, name: 'Taylor Client' },
      podcasts: [
        podcast(),
        podcast({
          id: '44444444-4444-4444-8444-444444444444',
          podcast_id: 'podcast-two',
          podcast_name: 'Operator Weekly',
          feedback_status: null,
          feedback_notes: null,
          is_featured: false,
          featured_order: null,
          display_order: 1,
        }),
      ],
    })
    vi.mocked(saveWorkspaceCampaignPitch).mockResolvedValue({} as never)
    // The server stores what it is sent; the tests that care assert the payload.
    vi.mocked(saveClientShortlistRecipients).mockImplementation(async (_w, _c, _p, recipients) => recipients)
    vi.mocked(updateClientShortlistPodcast).mockResolvedValue(podcast())
    // Connected with no extra links: the client's own campaign is the only
    // send target, so no picker renders unless a test adds one.
    vi.mocked(getClientInstantlyCampaignLinks).mockResolvedValue({
      connected: true,
      links: [],
      provider_campaigns: [],
    })
    vi.mocked(getWorkspaceCampaign).mockResolvedValue({
      integration: {} as never,
      can_manage_campaigns: true,
      campaign: {
        id: 'campaign-one',
        name: 'Taylor Client Podcast Outreach',
        instantly_campaign_id: '77777777-7777-4777-8777-777777777777',
      } as never,
      targets: [],
    })
    vi.mocked(prepareWorkspaceCampaignPodcast).mockResolvedValue({
      added: true,
      campaign: { name: 'Taylor Client Podcast Outreach' } as never,
      target: {} as never,
      lead_staged: true,
      // The default fixture campaign is paused, so preparing stages the lead
      // without contacting anyone.
      will_send: false,
      provider_campaign_status: 2,
    })
    vi.mocked(removeWorkspaceCampaignLead).mockResolvedValue({
      removed: true,
      campaign: {} as never,
      target: {} as never,
    })
  })

  it('does not label an unreviewed catalog addition as approved', async () => {
    vi.mocked(getClientShortlist).mockResolvedValue({ client: { id: clientId, name: 'Taylor Client' }, podcasts: [podcast({ feedback_status: null })] } as never)
    await renderPage()
    expect(screen.getByText('Not yet reviewed')).toBeInTheDocument()
    expect(screen.queryByText('Approved podcast')).not.toBeInTheDocument()
  })

  it('shows a loading state, then says when the podcast is not on the shortlist', async () => {
    renderRoutes(`/app/clients/${clientId}/podcasts/not-on-the-list/pitch`)

    expect(screen.getByRole('status', { name: 'Loading the pitch workspace' })).toBeInTheDocument()
    expect(await screen.findByRole('heading', { name: 'Podcast not found' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Back to shortlist' })).toHaveAttribute('href', `/app/clients/${clientId}?tab=shortlist`)
    expect(screen.queryByRole('heading', { name: /Write a pitch/ })).not.toBeInTheDocument()
  })

  it('lays the steps out beside the current step and keeps owner controls under the flow', async () => {
    await renderPage()

    expect(screen.getByRole('navigation', { name: 'Pitch workflow steps' })).toHaveClass('lg:grid-cols-1')
    expect(screen.getByLabelText('Pitch actions')).toHaveClass('sticky', 'bottom-0')
    // Research configuration lives with Research, collapsed; choosing an
    // address does not carry it.
    expect(screen.queryByRole('button', { name: /^Research instructions/ })).not.toBeInTheDocument()
    fireEvent.click(await screen.findByRole('button', { name: 'Continue to research' }))
    expect(screen.getByRole('button', { name: /^Research instructions/ })).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByLabelText('Prompt for Podcast research')).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Taylor Client’s shortlist' })).toHaveAttribute('href', `/app/clients/${clientId}?tab=shortlist`)
  })

  it('says research and the direct email search are included when the workspace runs on its own key', async () => {
    mockedDetail.mockResolvedValue({ ...detail, ai_keys: { anthropic: true, openai: false } })
    await renderPage()

    fireEvent.click(screen.getByRole('radio', { name: 'Use verified host email' }))
    expect(screen.getByText('Nothing runs until you start the search.')).toBeInTheDocument()
    expect(screen.queryByText('1 credit on success')).not.toBeInTheDocument()
    expect(screen.getByText('Billed to your AI provider. No app credits.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^Find verified email/ })).toBeEnabled()

    // Choosing the verified card means sending to the host, so research waits
    // for an address; back on the free inbox it is unlocked again.
    expect(screen.getByRole('button', { name: 'Continue to research' })).toBeDisabled()
    fireEvent.click(screen.getByRole('radio', { name: 'Use free podcast inbox' }))
    fireEvent.click(screen.getByRole('button', { name: 'Continue to research' }))
    expect(screen.getByText('Your AI provider account')).toBeInTheDocument()
    expect(screen.queryByText('2 credits per run')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^Regenerate/ })).toHaveTextContent('· Your provider account')
  })

  it('allows direct host search and research with only an OpenAI key', async () => {
    mockedDetail.mockResolvedValue({ ...detail, ai_keys: { anthropic: false, openai: true } })
    await renderPage()
    fireEvent.click(screen.getByRole('radio', { name: 'Use verified host email' }))
    expect(screen.getByRole('button', { name: /^Find verified email/ })).toBeEnabled()
    expect(screen.getByText('Billed to your AI provider. No app credits.')).toBeInTheDocument()
    expect(screen.queryByText(/Connect your Claude, OpenAI or OpenRouter key in Billing/)).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('radio', { name: 'Use free podcast inbox' }))
    fireEvent.click(screen.getByRole('button', { name: 'Continue to research' }))
    expect(screen.getByRole('button', { name: /^Regenerate/ })).toBeEnabled()
    expect(screen.getByText('Your AI provider account')).toBeInTheDocument()
  })

  it('allows direct host search with only an OpenRouter key', async () => {
    mockedDetail.mockResolvedValue({ ...detail, ai_keys: { anthropic: false, openai: false, openrouter: true } })
    await renderPage()
    fireEvent.click(screen.getByRole('radio', { name: 'Use verified host email' }))
    expect(screen.getByRole('button', { name: /^Find verified email/ })).toBeEnabled()
    expect(screen.getByText('Billed to your AI provider. No app credits.')).toBeInTheDocument()
    expect(screen.queryByText(/Connect your Claude, OpenAI or OpenRouter key in Billing/)).not.toBeInTheDocument()
  })

  it('requires a workspace AI key without offering app credits as a substitute', async () => {
    await renderPage()
    fireEvent.click(screen.getByRole('radio', { name: 'Use verified host email' }))
    expect(screen.getByRole('button', { name: /^Find verified email/ })).toBeDisabled()
    expect(screen.getByText(/Connect your Claude, OpenAI or OpenRouter key in Billing/)).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Buy credits in Billing' })).not.toBeInTheDocument()
    expect(vi.mocked(runClientShortlistEmailSearch)).not.toHaveBeenCalled()
  })

  it('shows a discovered profile without treating it as an email', async () => {
    vi.mocked(getClientShortlist).mockResolvedValue({
      client: { id: clientId, name: 'Taylor Client' },
      podcasts: [podcast({ podcast_email: null, email_unlock: {
        status: 'not_found', current_stage: null, completed_stages: ['identify_contact'],
        linkedin_url: 'https://www.linkedin.com/in/example-host',
        message: 'Profile found, but no verified work email.',
      } })],
    })
    await renderPage()
    fireEvent.click(screen.getByRole('radio', { name: 'Use verified host email' }))
    expect(screen.getByRole('link', { name: 'https://www.linkedin.com/in/example-host' }))
      .toHaveAttribute('href', 'https://www.linkedin.com/in/example-host')
    expect(screen.getByRole('button', { name: 'Continue to research' })).toBeDisabled()
  })

  it('asks before leaving with unsaved pitch edits', async () => {
    await renderPage()
    fireEvent.click(await screen.findByRole('button', { name: 'Continue to research' }))
    fireEvent.click(screen.getByRole('button', { name: 'Continue with this draft' }))
    fireEvent.change(screen.getByLabelText('Subject'), { target: { value: 'A changed subject' } })
    expect(screen.getByText('Unsaved edits')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('link', { name: 'Back to shortlist' }))
    expect(await screen.findByRole('heading', { name: 'Leave without saving?' })).toBeInTheDocument()
    expect(screen.queryByText('Client detail page')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Keep editing' }))
    await waitFor(() => expect(screen.queryByRole('heading', { name: 'Leave without saving?' })).not.toBeInTheDocument())
    expect(screen.getByLabelText('Subject')).toHaveValue('A changed subject')
  })

  it('shows a stern relationship warning before any credit-bearing pitch work, then allows a reviewed re-pitch', async () => {
    // Persistent, not once: the test renders the page twice.
    vi.mocked(getClientShortlist).mockResolvedValue({
      client: { id: clientId, name: 'Taylor Client' },
      podcasts: [podcast({
        prior_outreach_at: '2026-07-10T00:00:00.000Z',
        agency_relationship: {
          podcast_id: 'podcast-one',
          state: 'pitched',
          touch_count: 1,
          last_contacted_at: '2026-07-10T00:00:00.000Z',
          last_client_name: 'Earlier Client',
          booked_client_name: null,
          booked_at: null,
          booked_episode_url: null,
          replied_client_name: null,
          contact_email: 'host@founderstories.fm',
          same_contact_other_show: false,
          manual_stage: null,
          summary: 'The first angle focused on founder operations.',
        },
      })],
    })
    await renderPage()

    expect(await screen.findByText("Warning: you've reached out to this podcast already")).toBeInTheDocument()
    expect(screen.getByText('CRM match · Podcast ID podcast-one')).toBeInTheDocument()
    expect(screen.getByText(/Research, pitch generation and contact enrichment will wait/i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Continue to research' })).toBeDisabled()
    expect(vi.mocked(ensureClientShortlistEpisodes)).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('checkbox', { name: 'I reviewed the prior relationship and still want to prepare this pitch' }))
    expect(screen.getByRole('button', { name: 'Continue to research' })).toBeEnabled()
    await waitFor(() => expect(vi.mocked(ensureClientShortlistEpisodes)).toHaveBeenCalledWith(
      workspaceId,
      clientId,
      'podcast-one',
      true,
    ))

    // Nothing acknowledges it on the operator's behalf: a fresh visit asks again.
    cleanup()
    await renderPage()
    expect(await screen.findByRole('checkbox', { name: 'I reviewed the prior relationship and still want to prepare this pitch' })).not.toBeChecked()
    expect(screen.getByRole('button', { name: 'Continue to research' })).toBeDisabled()
  })

  /*
   * The page decides these two addresses from the workspace being viewed.
   * Asserting them at their tenant defaults cannot tell a thread from a
   * hardcoded /app/… path, so a platform admin views a tenant instead.
   */
  it('keeps the CRM, billing and way back on the workspace being viewed', async () => {
    vi.mocked(getClientShortlist).mockResolvedValueOnce({
      client: { id: clientId, name: 'Taylor Client' },
      podcasts: [podcast({
        prior_outreach_at: '2026-07-10T00:00:00.000Z',
        agency_relationship: {
          podcast_id: 'podcast-one',
          state: 'pitched',
          touch_count: 1,
          last_contacted_at: '2026-07-10T00:00:00.000Z',
          last_client_name: 'Earlier Client',
          booked_client_name: null,
          booked_at: null,
          booked_episode_url: null,
          replied_client_name: null,
          contact_email: 'host@founderstories.fm',
          same_contact_other_show: false,
          manual_stage: null,
          summary: 'The first angle focused on founder operations.',
        },
      })],
    })
    mockedUseAuth.mockReturnValue({
      user: { id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', email: 'admin@example.com' },
      workspace: { id: '99999999-9999-4999-8999-999999999999', name: 'Platform Workspace', is_default: true },
      membership: { role: 'owner', full_name: 'Platform Admin' },
      isPlatformAdmin: true,
      signOut: vi.fn(),
    } as never)
    await renderPage({ path: adminPath })

    // The warning beside this link is about the viewed workspace's history with
    // the host, so the CRM it opens has to be that workspace's.
    expect(await screen.findByRole('link', { name: 'Open the relationship CRM' }))
      .toHaveAttribute('href', `/app/workspaces/${workspaceId}/relationships`)

    fireEvent.click(screen.getByRole('radio', { name: 'Use verified host email' }))
    // Billing is not workspace-scoped: a platform admin tops a tenant up from
    // the platform screen.
    expect(screen.queryByRole('link', { name: 'Buy credits in Billing' })).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Taylor Client’s shortlist' }))
      .toHaveAttribute('href', `/app/workspaces/${workspaceId}/clients/${clientId}?tab=shortlist`)
  })

  it('does not allow a do-not-contact relationship to be overridden from pitch preparation', async () => {
    vi.mocked(getClientShortlist).mockResolvedValueOnce({
      client: { id: clientId, name: 'Taylor Client' },
      podcasts: [podcast({
        agency_relationship: {
          podcast_id: 'podcast-one',
          state: 'suppressed',
          touch_count: 1,
          last_contacted_at: '2026-07-10T00:00:00.000Z',
          last_client_name: 'Earlier Client',
          booked_client_name: null,
          booked_at: null,
          booked_episode_url: null,
          replied_client_name: null,
          contact_email: 'host@founderstories.fm',
          same_contact_other_show: false,
          manual_stage: 'do_not_contact',
          summary: 'Host asked not to receive another pitch.',
        },
      })],
    })
    await renderPage()

    expect(await screen.findByRole('region', { name: 'Relationship review required' })).toBeInTheDocument()
    expect(screen.getByText('This instruction cannot be overridden from the pitch workflow.')).toBeInTheDocument()
    expect(screen.queryByRole('checkbox', { name: /reviewed the prior relationship/i })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Continue to research' })).toBeDisabled()
    expect(vi.mocked(ensureClientShortlistEpisodes)).not.toHaveBeenCalled()
  })

  it('opens a Write Pitch workspace for research, contact finding, and outreach preparation', async () => {
    mockedDetail.mockResolvedValue({ ...detail, ai_keys: { anthropic: true, openai: false } })
    await renderPage()

    expect(await screen.findByRole('heading', { name: 'Write a pitch for Founder Stories' })).toBeInTheDocument()
    const podcastContext = within(await screen.findByRole('region', { name: 'Podcast context' }))
    expect(podcastContext.getByRole('heading', { name: 'Founder Stories' })).toBeInTheDocument()
    expect(podcastContext.getByText('Example Media')).toBeInTheDocument()
    expect(podcastContext.queryByText('Conversations with company builders.')).not.toBeInTheDocument()
    expect(podcastContext.queryByText('24K')).not.toBeInTheDocument()
    const showDetailsButton = podcastContext.getByRole('button', { name: 'Show details' })
    expect(showDetailsButton).toHaveAttribute('aria-expanded', 'false')
    fireEvent.click(showDetailsButton)
    expect(podcastContext.getByRole('button', { name: 'Hide details' })).toHaveAttribute('aria-expanded', 'true')
    expect(podcastContext.getByRole('heading', { name: 'Show overview' })).toBeInTheDocument()
    expect(podcastContext.getByRole('heading', { name: 'Host and show' })).toBeInTheDocument()
    expect(podcastContext.getByRole('heading', { name: 'Audience snapshot' })).toBeInTheDocument()
    expect(podcastContext.getByText('Conversations with company builders.')).toBeInTheDocument()
    expect(podcastContext.getByText('24K')).toBeInTheDocument()
    expect(podcastContext.getByText('4.8')).toBeInTheDocument()
    expect(podcastContext.getByText('120')).toBeInTheDocument()
    expect(podcastContext.getByText('Jul 20, 2026')).toBeInTheDocument()
    expect(podcastContext.getByText('Business')).toBeInTheDocument()
    expect(podcastContext.getByText(/This one looks great/)).toBeInTheDocument()
    expect(podcastContext.getByRole('link', { name: 'Open show' })).toHaveAttribute('href', 'https://example.com/founder-stories')
    expect(screen.getByRole('heading', { name: /Find the email/ })).toBeInTheDocument()
    expect(screen.getByText('Choose who receives this pitch. Each pitch goes to one address.')).toBeInTheDocument()
    // The free inbox is chosen by default, so the simple case is no clicks.
    expect(screen.getByRole('radio', { name: 'Use free podcast inbox' })).toHaveAttribute('aria-checked', 'true')
    // A single Podscan address needs no picker.
    expect(screen.queryByRole('radiogroup', { name: 'Podscan addresses' })).not.toBeInTheDocument()
    expect(screen.getByText('Free · Podscan')).toBeInTheDocument()
    expect(screen.getByText(/a contact found once is reused free/i)).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: 'Use verified host email' })).toHaveAttribute('aria-checked', 'false')
    expect(screen.getByRole('radio', { name: 'Use an email you found' })).toHaveAttribute('aria-checked', 'false')
    expect(screen.getByText('Provider billed')).toBeInTheDocument()
    const sendingTo = within(screen.getByRole('region', { name: 'Sending to' }))
    expect(within(sendingTo.getByLabelText('Pitch recipient')).getByText('hello@founderstories.fm')).toBeInTheDocument()
    expect(screen.getByText('Sending to hello@founderstories.fm.', { selector: 'footer p' })).toBeInTheDocument()

    // Opening the verified card spends nothing; only its own button searches.
    fireEvent.click(screen.getByRole('radio', { name: 'Use verified host email' }))
    expect(runClientShortlistEmailSearch).not.toHaveBeenCalled()
    expect(screen.queryByRole('link', { name: 'Buy credits in Billing' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /^Find verified email/ }))
    expect(screen.getByText('Direct email search in progress')).toBeInTheDocument()
    expect(screen.getByText(/Finding the host’s LinkedIn profile/)).toBeInTheDocument()
    expect(sendingTo.getByText('Verified host email: searching…')).toBeInTheDocument()
    // The verified card is the choice now; the inbox is one click back.
    expect(screen.getByRole('radio', { name: 'Use verified host email' })).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByRole('radio', { name: 'Use free podcast inbox' })).toHaveAttribute('aria-checked', 'false')
    expect(screen.queryByRole('heading', { name: 'Choose your pitch' })).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Opening email')).not.toBeInTheDocument()

    // An address found by hand: one only, format checked, and it replaces the inbox.
    fireEvent.click(screen.getByRole('radio', { name: 'Use an email you found' }))
    const manualEmail = screen.getByLabelText('Email address')
    fireEvent.change(manualEmail, { target: { value: 'not-an-email' } })
    fireEvent.keyDown(manualEmail, { key: 'Enter' })
    expect(screen.getByText('not-an-email is not a valid email address.')).toBeInTheDocument()
    fireEvent.change(manualEmail, { target: { value: 'host@founderstories.fm, producer@founderstories.fm' } })
    fireEvent.keyDown(manualEmail, { key: 'Enter' })
    expect(screen.getByText('A pitch goes to one email address. Enter just one.')).toBeInTheDocument()
    fireEvent.change(manualEmail, { target: { value: 'host@founderstories.fm' } })
    fireEvent.keyDown(manualEmail, { key: 'Enter' })
    const added = within(screen.getByLabelText('Email you added'))
    expect(added.getByText('Unverified')).toBeInTheDocument()
    expect(screen.getByRole('combobox', { name: 'Role for host@founderstories.fm' })).toHaveTextContent('Host')
    expect(screen.getByRole('radio', { name: 'Use an email you found' })).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByRole('radio', { name: 'Use free podcast inbox' })).toHaveAttribute('aria-checked', 'false')
    expect(within(sendingTo.getByLabelText('Pitch recipient')).getByText('host@founderstories.fm')).toBeInTheDocument()
    expect(sendingTo.queryByText('hello@founderstories.fm')).not.toBeInTheDocument()
    await waitFor(() => expect(saveClientShortlistRecipients).toHaveBeenLastCalledWith(
      workspaceId, clientId, podcastRowId,
      [expect.objectContaining({ email: 'host@founderstories.fm', role: 'to', sources: ['manual'], contact_role: 'host' })],
    ))

    const continueButton = screen.getByRole('button', { name: 'Continue to research' })
    // Pinned to the bottom of the page, so the primary action never scrolls
    // out of reach on a long step.
    expect(screen.getByLabelText('Pitch actions')).toHaveClass('sticky', 'bottom-0')
    // Any one valid address is enough, even with the paid search still running.
    expect(continueButton).toBeEnabled()
    fireEvent.click(continueButton)

    expect(screen.getByRole('heading', { name: 'Choose your pitch' })).toBeInTheDocument()
    // A run charges research credits, so the step says so. It used to claim
    // the opposite to a customer who was being billed for it.
    expect(screen.getByText('Your AI provider account')).toBeInTheDocument()
    expect(screen.queryByText('Included with your plan')).not.toBeInTheDocument()
    expect(screen.getByText('Research complete')).toBeInTheDocument()
    const researchStepsButton = screen.getByRole('button', { name: 'Research details' })
    expect(researchStepsButton).toHaveAttribute('aria-expanded', 'false')
    fireEvent.click(researchStepsButton)
    expect(screen.getByRole('button', { name: 'Hide research details' })).toHaveAttribute('aria-expanded', 'true')
    const researchProgress = within(screen.getByRole('list', { name: 'Podcast research progress' }))
    expect(researchProgress.getByText('Reading the podcast profile')).toBeInTheDocument()
    expect(researchProgress.getByText('Confirming the host')).toBeInTheDocument()
    expect(researchProgress.getByText('Reviewing recent episodes')).toBeInTheDocument()
    expect(researchProgress.getByText('Checking guest patterns')).toBeInTheDocument()
    expect(researchProgress.getByText('Matching guest expertise')).toBeInTheDocument()
    expect(researchProgress.getByText('Preparing pitch angles')).toBeInTheDocument()
    expect(screen.getByText(/every stage is saved with this podcast/i)).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Choose a direction' })).toBeInTheDocument()
    const sequencePreview = within(screen.getByRole('region', { name: 'Pitch and follow-ups' }))
    expect(sequencePreview.getByRole('article', { name: 'Opening pitch preview' })).toHaveTextContent('Guest idea for Founder Stories: Taylor Client')
    fireEvent.click(sequencePreview.getByText('Follow-ups · 2 emails'))
    expect(sequencePreview.getByRole('article', { name: 'First follow-up preview' })).toHaveTextContent('Just following up')
    expect(sequencePreview.getByRole('article', { name: 'Second follow-up preview' })).toHaveTextContent('One last note')
    expect(sequencePreview.queryByRole('button', { name: 'Edit outputs' })).not.toBeInTheDocument()
    expect(sequencePreview.getByText(/Continue when you’re ready to edit and save/i)).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Podcast context' })).toBeInTheDocument()
    expect(screen.queryByLabelText('Research notes')).not.toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: /Find the email/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Use free podcast email' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Try waterfall enrichment' })).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Opening email')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Continue with this draft' }))

    expect(screen.getByRole('heading', { name: 'Finalize the selected pitch' })).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Podcast context' })).toBeInTheDocument()
    expect(screen.getByRole('navigation', { name: 'Sequence emails' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Edit Email 1: Opening pitch' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByLabelText('Opening email')).toBeInTheDocument()
    expect(screen.queryByLabelText('Follow-up 1 reply')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Edit Email 2: Follow-up' }))
    expect(screen.getByLabelText('Follow-up 1 reply')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Edit Email 3: Close the loop' }))
    expect(screen.getByLabelText('Follow-up 2 reply')).toBeInTheDocument()
    expect(screen.queryByLabelText('Follow-up 1 subject')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Follow-up 2 subject')).not.toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: /Find the email/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Choose your pitch' })).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Research notes')).not.toBeInTheDocument()
    expect(screen.getByText(/Nothing sends from this page/i)).toBeInTheDocument()

    // The draft shows the one address it goes to, with a way back to change it.
    const finalRecipient = within(screen.getByLabelText('Pitch recipient on the draft'))
    expect(finalRecipient.getByText('host@founderstories.fm')).toBeInTheDocument()
    expect(finalRecipient.getByRole('button', { name: 'Edit recipient' })).toBeInTheDocument()

    const saveButton = screen.getByRole('button', { name: 'Send to Client Campaign' })
    await waitFor(() => expect(saveButton).toBeEnabled())
    fireEvent.click(saveButton)

    await waitFor(() => expect(prepareWorkspaceCampaignPodcast).toHaveBeenCalledWith(expect.objectContaining({
      workspaceId,
      clientId,
      shortlistPodcastId: '33333333-3333-4333-8333-333333333333',
      contactEmail: 'host@founderstories.fm',
      subject: 'Guest idea for Founder Stories: Taylor Client',
      pitchBody: expect.stringContaining('Founder Stories'),
      followUpOneBody: expect.stringContaining('Just following up'),
      followUpTwoBody: expect.stringContaining('One last note'),
    })))
    // The dialog holds a confirmation rather than vanishing, so the operator
    // can see what was added, where, and whether it is sending.
    const confirmation = await screen.findByRole('status', { name: 'Pitch added to client campaign' })
    expect(within(confirmation).getByText('host@founderstories.fm')).toBeInTheDocument()
    expect(within(confirmation).getByText('Paused — nothing sends yet')).toBeInTheDocument()
    // A page has nothing to close: it offers the two places to go next.
    expect(within(confirmation).getByRole('link', { name: 'Back to shortlist' }))
      .toHaveAttribute('href', `/app/clients/${clientId}?tab=shortlist`)
    expect(within(confirmation).getByRole('link', { name: 'Open campaign' }))
      .toHaveAttribute('href', `/app/client-campaigns/${clientId}`)
    expect(screen.queryByRole('button', { name: 'Done' })).not.toBeInTheDocument()
  })

  it('keeps client fit in podcast context and offers three complete sequence directions', async () => {
    vi.mocked(getClientShortlist).mockResolvedValueOnce({
      client: { id: clientId, name: 'Taylor Client' },
      podcasts: [podcast({
        ai_fit_reasons: [
          'Taylor gives the audience a practical operating framework.',
          'The client has credible experience for the show topic.',
        ],
        ai_pitch_angles: [
          { title: 'Build a durable growth system', description: 'A practical operating playbook for founders.' },
          { title: 'Turn complexity into momentum', description: 'How leaders simplify difficult growth decisions.' },
          { title: 'Scale without adding chaos', description: 'Systems that keep a growing company focused.' },
        ],
      })],
    })
    await renderPage()

    const podcastContext = within(await screen.findByRole('region', { name: 'Podcast context' }))
    fireEvent.click(podcastContext.getByRole('button', { name: 'Show details' }))
    expect(podcastContext.getByRole('heading', { name: 'Why Taylor Client fits' })).toBeInTheDocument()
    expect(podcastContext.getByText('Taylor gives the audience a practical operating framework.')).toBeInTheDocument()
    fireEvent.click(podcastContext.getByRole('button', { name: 'Hide details' }))

    fireEvent.click(screen.getByRole('button', { name: 'Continue to research' }))
    expect(screen.getByRole('heading', { name: 'Why this show fits' })).toBeInTheDocument()
    expect(screen.getByText('Option 1 of 3')).toBeInTheDocument()
    const firstOption = screen.getByRole('button', { name: 'Select sequence 1: Build a durable growth system' })
    const secondOption = screen.getByRole('button', { name: 'Select sequence 2: Turn complexity into momentum' })
    const thirdOption = screen.getByRole('button', { name: 'Select sequence 3: Scale without adding chaos' })
    expect(firstOption).toHaveAttribute('aria-pressed', 'true')
    expect(secondOption).toHaveAttribute('aria-pressed', 'false')
    expect(thirdOption).toHaveAttribute('aria-pressed', 'false')
    expect(await screen.findByRole('article', { name: 'Opening pitch preview' })).toHaveTextContent('Research-backed pitch body')

    fireEvent.click(secondOption)
    expect(secondOption).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByText('Option 2 of 3')).toBeInTheDocument()
    expect(await screen.findByRole('article', { name: 'Opening pitch preview' })).toHaveTextContent('Research-backed pitch body')
  })

  it('waits for real copy and keeps a late option from replacing the current preview', async () => {
    const resolvers = new Map<number, (value: unknown) => void>()
    vi.mocked(generateClientShortlistPitch).mockImplementation(
      (_workspace, _client, _podcast, index) => new Promise((resolve) => { resolvers.set(index!, resolve) }) as never,
    )
    vi.mocked(getClientShortlist).mockResolvedValue({
      client: { id: clientId, name: 'Taylor Client' },
      podcasts: [podcast({ ai_pitch_angles: [
        { title: 'First angle', description: 'First direction' },
        { title: 'Second angle', description: 'Second direction' },
      ] })],
    })
    await renderPage()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Continue to research' })).toBeEnabled())
    fireEvent.click(screen.getByRole('button', { name: 'Continue to research' }))
    expect(screen.getByText('Preparing the emails for Option 1…')).toBeInTheDocument()
    expect(screen.queryByRole('article', { name: 'Opening pitch preview' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Continue with Option 1' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Step 3: Finalize pitch locked until the sequence is ready' })).toBeDisabled()

    fireEvent.click(screen.getByRole('button', { name: 'Select sequence 2: Second angle' }))
    await waitFor(() => expect(resolvers.size).toBe(2))
    resolvers.get(1)!({ subject: 'Second subject', body: 'Second sequence' })
    expect(await screen.findByRole('article', { name: 'Opening pitch preview' })).toHaveTextContent('Second sequence')
    expect(screen.getByRole('button', { name: 'Continue with Option 2' })).toBeEnabled()

    resolvers.get(0)!({ subject: 'First subject', body: 'First sequence' })
    await waitFor(() => expect(screen.getByRole('button', { name: 'Select sequence 1: First angle' })).toHaveTextContent('Ready'))
    expect(screen.getByRole('article', { name: 'Opening pitch preview' })).toHaveTextContent('Second sequence')
    fireEvent.click(screen.getByRole('button', { name: 'Continue with Option 2' }))
    expect(screen.getByLabelText('Opening email')).toHaveValue('Second sequence')
  })

  it('lets the user retry an unavailable sequence without rerunning research', async () => {
    vi.mocked(generateClientShortlistPitch).mockRejectedValueOnce(new Error('Temporary failure'))
    vi.mocked(getClientShortlist).mockResolvedValue({
      client: { id: clientId, name: 'Taylor Client' },
      podcasts: [podcast({ ai_pitch_angles: [{ title: 'First angle', description: 'First direction' }] })],
    })
    await renderPage()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Continue to research' })).toBeEnabled())
    fireEvent.click(screen.getByRole('button', { name: 'Continue to research' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Prepare this sequence' }))
    expect(await screen.findByRole('article', { name: 'Opening pitch preview' })).toHaveTextContent('Research-backed pitch body')
    expect(runClientShortlistResearch).not.toHaveBeenCalled()
  })

  it.each([false, true])('replaces an obsolete regeneration request (saved sequence: %s)', async (savedSequence) => {
    const requests: Array<{ resolve: (value: unknown) => void }> = []
    vi.mocked(generateClientShortlistPitch).mockImplementation(() => new Promise((resolve) => { requests.push({ resolve }) }) as never)
    const original = podcast({ ai_pitch_angles: [{ title: 'Original angle', description: 'Original direction' }] })
    const shortlist = { client: { id: clientId, name: 'Taylor Client' }, podcasts: [original] }
    vi.mocked(getClientShortlist).mockResolvedValue(shortlist)
    if (savedSequence) {
      vi.mocked(getWorkspaceCampaign).mockResolvedValue({
        can_manage_campaigns: true,
        campaign: { id: 'campaign-one', name: 'Taylor Client Podcast Outreach' },
        targets: [{ shortlist_podcast_id: original.id, pitch_subject: 'Saved subject', pitch_body: 'Saved copy' }],
      } as never)
    }
    vi.mocked(runClientShortlistResearch).mockResolvedValueOnce(original.research_progress!)
    const queryClient = await renderPage()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Continue to research' })).toBeEnabled())
    fireEvent.click(screen.getByRole('button', { name: 'Continue to research' }))
    if (!savedSequence) {
      await waitFor(() => expect(requests).toHaveLength(1))
      await act(async () => { requests[0].resolve({ subject: 'Original subject', body: 'Original copy' }) })
    }
    await waitFor(() => expect(screen.getByRole('button', { name: 'Continue with Option 1' })).toBeEnabled())
    fireEvent.click(screen.getByRole('button', { name: /^Regenerate/ }))
    const oldRequestIndex = savedSequence ? 0 : 1
    await waitFor(() => expect(requests).toHaveLength(oldRequestIndex + 1))
    const refreshed = { ...shortlist, podcasts: [{ ...original, ai_pitch_angles: [{ title: 'Fresh angle', description: 'Fresh direction' }] }] }
    vi.mocked(getClientShortlist).mockResolvedValue(refreshed)
    await act(async () => { queryClient.setQueryData(['client-shortlist', workspaceId, clientId], refreshed) })
    await waitFor(() => expect(requests).toHaveLength(oldRequestIndex + 2))
    await act(async () => { requests[oldRequestIndex].resolve({ subject: 'Obsolete subject', body: 'Obsolete copy' }) })
    expect(screen.getByText('Preparing the emails for Option 1…')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Continue with Option 1' })).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: 'Select sequence 1: Fresh angle' }))
    expect(requests).toHaveLength(oldRequestIndex + 2)
    await act(async () => { requests[oldRequestIndex + 1].resolve({ subject: 'Fresh subject', body: 'Fresh copy' }) })
    expect(await screen.findByRole('article', { name: 'Opening pitch preview' })).toHaveTextContent('Fresh copy')
    expect(screen.getByRole('button', { name: 'Continue with Option 1' })).toBeEnabled()
  })

  it('preserves instruction text when saving fails, then saves it on retry', async () => {
    vi.mocked(setClientSdrPrompt).mockRejectedValueOnce(new Error('Save unavailable')).mockResolvedValueOnce(undefined)
    await renderPage()
    fireEvent.click(await screen.findByRole('button', { name: 'Continue to research' }))
    fireEvent.click(screen.getByRole('button', { name: /^Research instructions/ }))
    const editor = within(screen.getByRole('dialog', { name: 'Research instructions' }))
    expect(editor.getByText(/Required-field switches save immediately for every client/)).toBeInTheDocument()
    const instructions = editor.getByLabelText('Prompt for Podcast research')
    fireEvent.change(instructions, { target: { value: 'Keep this carefully edited instruction.' } })
    fireEvent.click(editor.getByRole('button', { name: 'Save prompt' }))
    await waitFor(() => expect(editor.getByRole('button', { name: 'Save prompt' })).toBeEnabled())
    expect(instructions).toHaveValue('Keep this carefully edited instruction.')
    fireEvent.click(editor.getByRole('button', { name: 'Save prompt' }))
    await waitFor(() => expect(editor.getByRole('button', { name: 'Save prompt' })).toBeDisabled())
    expect(instructions).toHaveValue('Keep this carefully edited instruction.')
    fireEvent.click(editor.getByRole('button', { name: 'Close' }))
    expect(screen.queryByRole('dialog', { name: 'Research instructions' })).not.toBeInTheDocument()
  })

  it('keeps unsaved research instructions open until saved or discarded', async () => {
    await renderPage()
    fireEvent.click(await screen.findByRole('button', { name: 'Continue to research' }))
    fireEvent.click(screen.getByRole('button', { name: /^Research instructions/ }))
    const editor = screen.getByRole('dialog', { name: 'Research instructions' })
    const advanced = within(editor).getByText('Advanced settings · model and system instruction').closest('details')
    expect(advanced).not.toHaveAttribute('open')
    fireEvent.change(within(editor).getByLabelText('Prompt for Podcast research'), { target: { value: 'New client instructions' } })
    fireEvent.click(within(editor).getByRole('button', { name: 'Close' }))
    expect(editor).toBeInTheDocument()
    fireEvent.click(within(editor).getByRole('button', { name: 'Discard changes' }))
    fireEvent.click(within(editor).getByRole('button', { name: 'Close' }))
    expect(screen.queryByRole('dialog', { name: 'Research instructions' })).not.toBeInTheDocument()
    await waitFor(() => expect(screen.getByRole('button', { name: /^Research instructions/ })).toHaveFocus())
  })

  // Each option is two or three sequential model calls, so opening one to
  // compare it cost about a minute — and this panel exists to be compared.
  // The options not on screen are written while the operator reads the one
  // that is.
  it('writes the options it will be compared against in the background', async () => {
    vi.mocked(getClientShortlist).mockResolvedValue({
      client: { id: clientId, name: 'Taylor Client' },
      podcasts: [podcast({
        ai_pitch_angles: [
          { title: 'Build a durable growth system', description: 'A practical operating playbook.' },
          { title: 'Turn complexity into momentum', description: 'How leaders simplify decisions.' },
          { title: 'Scale without adding chaos', description: 'Systems that keep focus.' },
        ],
      })],
    })
    await renderPage()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Continue to research' })).toBeEnabled())
    fireEvent.click(screen.getByRole('button', { name: 'Continue to research' }))

    // The default option is prepared on entry; alternatives follow in the background.

    // All three written: the one opened, plus the two it is compared against.
    await waitFor(() => expect(vi.mocked(generateClientShortlistPitch)).toHaveBeenCalledTimes(3))
    const indexes = vi.mocked(generateClientShortlistPitch).mock.calls.map((call) => call[3]).sort()
    expect(indexes).toEqual([0, 1, 2])

    // Switching costs nothing now, and the background writes never disturbed
    // the option on screen.
    const secondOption = screen.getByRole('button', { name: 'Select sequence 2: Turn complexity into momentum' })
    fireEvent.click(secondOption)
    expect(secondOption).toHaveAttribute('aria-pressed', 'true')
    await waitFor(() => expect(vi.mocked(generateClientShortlistPitch)).toHaveBeenCalledTimes(3))
  })

  // Opening an option while it is already being written in the background used
  // to start a SECOND request for the same angle, so the operator waited out a
  // fresh run from zero while the first was nearly done — the pause that read
  // as a hang between clicking an option and its preview appearing.
  it('joins a background write instead of racing it', async () => {
    const resolvers: Array<(value: unknown) => void> = []
    vi.mocked(generateClientShortlistPitch).mockImplementation(
      () => new Promise((resolve) => { resolvers.push(resolve) }) as never,
    )
    vi.mocked(getClientShortlist).mockResolvedValue({
      client: { id: clientId, name: 'Taylor Client' },
      podcasts: [podcast({
        ai_pitch_angles: [
          { title: 'Build a durable growth system', description: 'A practical operating playbook.' },
          { title: 'Turn complexity into momentum', description: 'How leaders simplify decisions.' },
          { title: 'Scale without adding chaos', description: 'Systems that keep focus.' },
        ],
      })],
    })
    await renderPage()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Continue to research' })).toBeEnabled())
    fireEvent.click(screen.getByRole('button', { name: 'Continue to research' }))
    fireEvent.click(screen.getByRole('button', { name: 'Select sequence 1: Build a durable growth system' }))

    // Option 1 resolves, which starts the background writes for 2 and 3.
    await waitFor(() => expect(resolvers).toHaveLength(1))
    resolvers[0]({ subject: 'One', body: 'Body one' })
    await waitFor(() => expect(vi.mocked(generateClientShortlistPitch)).toHaveBeenCalledTimes(3))

    // Opening option 2 while its background write is still running must not
    // add a fourth request.
    fireEvent.click(screen.getByRole('button', { name: 'Select sequence 2: Turn complexity into momentum' }))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Select sequence 2: Turn complexity into momentum' })).toHaveAttribute('aria-pressed', 'true'))
    expect(vi.mocked(generateClientShortlistPitch)).toHaveBeenCalledTimes(3)
  })

  it('offers OpenAI stage models and shows an old Claude selection as unavailable', async () => {
    mockedDetail.mockResolvedValue({ ...detail, ai_keys: { anthropic: false, openai: true } })
    vi.mocked(getWorkspacePromptModels).mockResolvedValue([
      { id: 'gpt-4.1', label: 'OpenAI · gpt-4.1', contextTokens: null, maxOutputTokens: null, thinksByDefault: false },
    ])
    vi.mocked(getWorkspaceResearchPromptOverrides).mockResolvedValue({
      podcast_research: { content: null, model: 'claude-sonnet-5-5', updated_at: null },
    })
    vi.mocked(setWorkspacePromptModel).mockResolvedValue(undefined)
    await renderPage()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Continue to research' })).toBeEnabled())
    fireEvent.click(screen.getByRole('button', { name: 'Continue to research' }))
    fireEvent.click(screen.getByRole('button', { name: /^Research instructions/ }))
    fireEvent.click(screen.getByText('Advanced settings · model and system instruction'))
    const select = await screen.findByRole('combobox', { name: 'Model for this stage · workspace-wide' })
    await waitFor(() => expect(select).toBeEnabled())
    expect(within(select).getByRole('option', { name: /OpenAI · gpt-4.1/ })).toBeInTheDocument()
    // The saved Claude model is still what the stage asks for, so it is shown, flagged.
    expect(select).toHaveValue('claude-sonnet-5-5')
    expect(within(select).getByRole('option', { name: 'claude-sonnet-5-5 (not available with the current key)' })).toBeInTheDocument()
    vi.mocked(getWorkspaceResearchPromptOverrides).mockResolvedValue({
      podcast_research: { content: null, model: 'gpt-4.1', updated_at: '2026-10-29' },
    })
    fireEvent.change(select, { target: { value: 'gpt-4.1' } })
    await waitFor(() => expect(setWorkspacePromptModel).toHaveBeenCalledWith(workspaceId, 'podcast_research', 'gpt-4.1'))
    await waitFor(() => expect(select).toHaveValue('gpt-4.1'))
    expect(within(select).queryByRole('option', { name: /not available/ })).not.toBeInTheDocument()
  })

  it('lets only the workspace owner customize the prompt for each research stage', async () => {
    await renderPage()
    fireEvent.click(await screen.findByRole('button', { name: 'Continue to research' }))

    const editPrompts = screen.getByRole('button', { name: /^Research instructions/ })
    expect(editPrompts).toHaveAttribute('aria-expanded', 'false')
    fireEvent.click(editPrompts)

    const promptSettings = within(screen.getByRole('region', { name: 'Research prompts' }))
    expect(screen.getByRole('dialog', { name: 'Research instructions' })).toBeInTheDocument()
    expect(screen.getByText(/Prompt edits apply to this client’s next run/)).toBeInTheDocument()
    expect(promptSettings.getByRole('navigation', { name: 'Research prompt stages' })).toBeInTheDocument()
    // Scoped to the stage nav: the field palette also offers a "Podcast
    // research result" button, and an unscoped name match now finds both.
    const stageNav = within(promptSettings.getByRole('navigation', { name: 'Research prompt stages' }))
    const podcastResearchStage = stageNav.getByRole('button', { name: /Podcast research/ })
    expect(podcastResearchStage).toHaveAttribute('aria-pressed', 'true')
    const prompt = promptSettings.getByLabelText('Prompt for Podcast research')
    expect((prompt as HTMLTextAreaElement).value).toContain('{{client_name}}')
    expect((prompt as HTMLTextAreaElement).value).toContain('HOST INFORMATION')

    // The registry is reachable from inside the field now, so the editor rests
    // as one line of hint text instead of a wall of 81 chips. Browsing the full
    // grouped list is one click away, and still offers every registry variable
    // rather than the ones the shipped default happens to mention.
    expect(promptSettings.queryByLabelText('Search prompt variables')).not.toBeInTheDocument()
    fireEvent.click(promptSettings.getByRole('button', { name: `Browse ${PROMPT_VARIABLES.length} fields` }))
    fireEvent.change(prompt, { target: { value: 'Ground this in' } })
    ;(prompt as HTMLTextAreaElement).setSelectionRange(14, 14)
    fireEvent.click(await screen.findByRole('button', { name: 'Insert Audience size' }))
    await waitFor(() => expect((prompt as HTMLTextAreaElement).value).toBe('Ground this in {{audience_size}}'))

    // And typing a slash summons the same registry at the caret.
    fireEvent.change(prompt, { target: { value: 'Then /guest' } })
    const menu = within(await screen.findByRole('listbox', { name: 'Matching fields' }))
    const rows = menu.getAllByRole('option')
    // guest_report is written by guest_info, which runs AFTER this stage, so
    // this editor must not offer it — a prompt cannot read a later answer.
    expect(rows.some((node) => node.textContent?.startsWith('guest_report'))).toBe(false)
    // By text, not by accessible name: the matched substring is marked, which
    // splits it into its own element.
    const guestRow = rows.find((node) => node.textContent?.startsWith('episode_guests'))!
    fireEvent.click(guestRow)
    await waitFor(() => expect((prompt as HTMLTextAreaElement).value).toBe('Then {{episode_guests}}'))

    fireEvent.change(prompt, { target: { value: 'Use {{podcast_name}} to create a concise workspace-specific show brief.' } })
    expect(promptSettings.getByRole('button', { name: 'Save prompt' })).toBeEnabled()
    // Saved to the CLIENT layer — the one the run resolves first. This editor
    // used to save the workspace layer, so an edit made here was silently
    // shadowed by any client override and changed nothing for the client in
    // front of the operator.
    const { setClientSdrPrompt } = await import('@/services/workspaceCampaigns')
    fireEvent.click(promptSettings.getByRole('button', { name: 'Save prompt' }))
    await waitFor(() => expect(vi.mocked(setClientSdrPrompt)).toHaveBeenCalledWith(
      workspaceId,
      clientId,
      'podcast_research',
      'Use {{podcast_name}} to create a concise workspace-specific show brief.',
    ))

    fireEvent.click(stageNav.getByRole('button', { name: /Host identification/ }))
    expect((promptSettings.getByLabelText('Prompt for Host identification') as HTMLTextAreaElement).value).toContain('Identify ALL podcast hosts')
  })

  it('runs regeneration only from Research and Pitch through every saved prompt', async () => {
    await renderPage()
    fireEvent.click(await screen.findByRole('button', { name: 'Continue to research' }))

    expect(screen.getByRole('button', { name: /^Regenerate/ })).toHaveAttribute(
      'title',
      'Runs every research stage using the saved prompt for each stage, then writes the sequence',
    )
    fireEvent.click(screen.getByRole('button', { name: /^Regenerate/ }))

    expect(screen.getByRole('heading', { name: 'Choose your pitch' })).toBeInTheDocument()
    expect(screen.getByText('Reading the podcast profile · 0 of 6 prompts complete')).toBeInTheDocument()
    expect(screen.getByText(/Running your saved workspace prompts against live podcast data/i)).toBeInTheDocument()
    await waitFor(() => {
      expect(vi.mocked(runClientShortlistResearch)).toHaveBeenCalledWith(
        workspaceId,
        clientId,
        '33333333-3333-4333-8333-333333333333',
        false,
        // The run hands itself on between stages to stay inside the platform's
        // two-minute ceiling; this reports each invocation's progress so the
        // steps tick over rather than sitting still until the last one returns.
        expect.any(Function),
      )
    })
    const researchProgress = within(screen.getByRole('list', { name: 'Podcast research progress' }))
    expect(researchProgress.getByText('In progress')).toBeInTheDocument()
    expect(researchProgress.getAllByText('Waiting')).toHaveLength(6)
    expect(screen.getByRole('button', { name: 'Regenerating' })).toBeDisabled()
    expect(screen.getByRole('button', { name: /^Research instructions/ })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Continue with this draft' })).toBeDisabled()
    expect(screen.getAllByText(/all six saved workspace prompts run in order/i).length).toBeGreaterThan(0)
  })

  // The regression this pins: every derived flag compared the draft against
  // the WORKSPACE layer while the editor seeded from the CLIENT layer, so a
  // client-level prompt registered as an unsaved edit at open — locking stage
  // switching, closing, and research behind a save nobody had made.
  it('opens clean on a client that already carries its own prompt', async () => {
    vi.mocked(getClientSdrPrompts).mockResolvedValue({
      podcast_research: { content: 'Client-specific research instructions.', updated_at: '2026-08-01T00:00:00Z' },
    })
    await renderPage()
    fireEvent.click(await screen.findByRole('button', { name: 'Continue to research' }))
    fireEvent.click(screen.getByRole('button', { name: /^Research instructions/ }))

    const promptSettings = within(screen.getByRole('region', { name: 'Research prompts' }))
    // The editor shows what this client's runs actually use.
    await waitFor(() => expect(
      (promptSettings.getByLabelText('Prompt for Podcast research') as HTMLTextAreaElement).value,
    ).toBe('Client-specific research instructions.'))
    expect(promptSettings.getByText('Custom prompt')).toBeInTheDocument()

    // Not dirty at rest: switching stages must not demand saving an edit
    // nobody made.
    const stageNav = within(promptSettings.getByRole('navigation', { name: 'Research prompt stages' }))
    fireEvent.click(stageNav.getByRole('button', { name: /Host identification/ }))
    expect(
      (promptSettings.getByLabelText('Prompt for Host identification') as HTMLTextAreaElement).value,
    ).toContain('Identif')
  })

  it('keeps workspace research prompt controls owner-only', async () => {
    await renderPage({ viewerRole: 'admin' })
    fireEvent.click(await screen.findByRole('button', { name: 'Continue to research' }))

    expect(screen.queryByRole('button', { name: /^Research instructions/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Research prompts' })).not.toBeInTheDocument()
  })

  it('reuses a globally unlocked direct email without charging again', async () => {
    vi.mocked(getClientShortlist).mockResolvedValueOnce({
      client: { id: clientId, name: 'Taylor Client' },
      podcasts: [podcast({
        email_unlock: {
          status: 'unlocked',
          current_stage: null,
          completed_stages: ['identify_contact', 'find_email', 'verify_email'],
          email: 'direct@founderstories.fm',
          host_name: 'Jamie Host',
          unlocked_at: '2026-07-24T12:00:00.000Z',
        },
      })],
    })
    await renderPage()

    expect(await screen.findByText('Already shared across the Database. No new lookup needed.')).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: 'Use verified host email' })).toHaveAttribute('aria-checked', 'true')
    // The verified address outranks the free inbox as the default recipient.
    const sendingTo = within(screen.getByRole('region', { name: 'Sending to' }))
    expect(sendingTo.getByText('direct@founderstories.fm')).toBeInTheDocument()
    expect(sendingTo.getByText('Verified')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Find verified email/ })).not.toBeInTheDocument()
    expect(runClientShortlistEmailSearch).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Continue to research' })).toBeEnabled()
  })

  it('flags a direct email that has gone out of date instead of showing it as ready', async () => {
    vi.mocked(getClientShortlist).mockResolvedValueOnce({
      client: { id: clientId, name: 'Taylor Client' },
      podcasts: [podcast({
        email_unlock: {
          status: 'unlocked',
          current_stage: null,
          completed_stages: ['identify_contact', 'find_email', 'verify_email'],
          email: 'direct@founderstories.fm',
          host_name: 'Jamie Host',
          unlocked_at: '2026-01-04T12:00:00.000Z',
          verified_at: '2026-01-04T12:00:00.000Z',
          stale: true,
        },
      })],
    })
    await renderPage()

    expect(await screen.findByText('This contact needs a fresh lookup before outreach.')).toBeInTheDocument()
    // The address is still usable — withholding a contact the workspace owns
    // helps nobody — so the operator is not blocked, only told.
    expect(screen.getByRole('button', { name: 'Continue to research' })).toBeEnabled()
    expect(screen.queryByText('Direct email ready')).not.toBeInTheDocument()
  })

  it('restores an in-progress email search without holding research behind it', async () => {
    vi.mocked(getClientShortlist).mockResolvedValueOnce({
      client: { id: clientId, name: 'Taylor Client' },
      podcasts: [podcast({
        email_unlock: {
          status: 'running',
          current_stage: 'find_email',
          completed_stages: ['identify_contact'],
          started_at: '2026-07-24T12:00:00.000Z',
          updated_at: '2026-07-24T12:01:00.000Z',
        },
      })],
    })
    await renderPage()

    expect(await screen.findByText('Direct email search in progress')).toBeInTheDocument()
    // The search panel is open, but nothing it found is chosen yet.
    expect(screen.getByRole('radio', { name: 'Use verified host email' })).toHaveAttribute('aria-checked', 'false')
    expect(screen.getByText(/Finding the host’s LinkedIn profile/)).toBeInTheDocument()
    expect(screen.getByText(/Looking up the work email with Blitz/)).toBeInTheDocument()
    expect(screen.getByText(/Saving the verified email/)).toBeInTheDocument()
    // The free inbox carries the pitch meanwhile; the paid search is not waited for.
    expect(within(screen.getByRole('region', { name: 'Sending to' })).getByText('hello@founderstories.fm')).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: 'Use free podcast inbox' })).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByRole('button', { name: 'Continue to research' })).toBeEnabled()
    expect(vi.mocked(runClientShortlistEmailSearch)).not.toHaveBeenCalled()
  })

  it('shows a no-charge retry state when a direct email was not found', async () => {
    vi.mocked(getClientShortlist).mockResolvedValueOnce({
      client: { id: clientId, name: 'Taylor Client' },
      podcasts: [podcast({
        email_unlock: {
          status: 'not_found',
          current_stage: null,
          completed_stages: ['identify_contact', 'find_email'],
          message: 'We could not verify a direct host email for this show.',
        },
      })],
    })
    mockedDetail.mockResolvedValue({ ...detail, ai_keys: { anthropic: true, openai: false } })
    await renderPage()

    fireEvent.click(screen.getByRole('radio', { name: 'Use verified host email' }))
    expect(screen.getByText('We could not verify a direct host email for this show.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /^Try search again/ }))
    expect(screen.getByText('Direct email search in progress')).toBeInTheDocument()
  })

  it('keeps research read-only and saves edits only from Finalize Pitch', async () => {
    await renderPage()
    fireEvent.click(await screen.findByRole('button', { name: 'Continue to research' }))
    expect(screen.queryByRole('button', { name: 'Edit outputs' })).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Opening email')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Continue with this draft' }))
    expect(screen.queryByRole('button', { name: /Regenerate/ })).not.toBeInTheDocument()
    expect(screen.getByText('All edits saved')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Save edits' })).toBeDisabled()

    fireEvent.change(screen.getByLabelText('Subject'), { target: { value: 'A tailored Founder Stories idea' } })
    fireEvent.change(screen.getByLabelText('Opening email'), { target: { value: 'Hey Example,\n\nHere is the revised opening pitch.' } })
    expect(screen.getByText('Unsaved edits')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Send to Client Campaign' })).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: 'Save edits' }))
    expect(screen.getByText('All edits saved')).toBeInTheDocument()
    // Saved means persisted, not held in this tab until it is closed.
    await waitFor(() => expect(saveWorkspaceCampaignPitch).toHaveBeenCalledWith(expect.objectContaining({
      workspaceId,
      clientId,
      shortlistPodcastId: '33333333-3333-4333-8333-333333333333',
      subject: 'A tailored Founder Stories idea',
      pitchBody: 'Hey Example,\n\nHere is the revised opening pitch.',
      followUpOneSubject: 'Re: A tailored Founder Stories idea',
      followUpTwoSubject: 'Re: A tailored Founder Stories idea',
    })))

    const sendToCampaign = screen.getByRole('button', { name: 'Send to Client Campaign' })
    await waitFor(() => expect(sendToCampaign).toBeEnabled())
    fireEvent.click(sendToCampaign)

    await waitFor(() => expect(prepareWorkspaceCampaignPodcast).toHaveBeenCalledWith(expect.objectContaining({
      workspaceId,
      clientId,
      shortlistPodcastId: '33333333-3333-4333-8333-333333333333',
      contactEmail: 'hello@founderstories.fm',
      subject: 'A tailored Founder Stories idea',
      pitchBody: 'Hey Example,\n\nHere is the revised opening pitch.',
      followUpOneSubject: 'Re: A tailored Founder Stories idea',
      followUpTwoSubject: 'Re: A tailored Founder Stories idea',
    })))
    // The dialog stays open on a confirmation instead of vanishing behind a toast.
    const confirmation = await screen.findByRole('status', { name: 'Pitch added to client campaign' })
    expect(within(confirmation).getByText(/was added to Taylor Client Podcast Outreach/i)).toBeInTheDocument()
    expect(within(confirmation).getByText('Paused — nothing sends yet')).toBeInTheDocument()
    expect(within(confirmation).getByText(/Approve & start outreach when you are ready/i)).toBeInTheDocument()
    expect(within(confirmation).getByRole('link', { name: 'Open campaign' })).toHaveAttribute('href', `/app/client-campaigns/${clientId}`)
  })

  it('warns before sending into a live campaign, because the lead starts the sequence', async () => {
    vi.mocked(getWorkspaceCampaign).mockResolvedValue({
      integration: {} as never,
      can_manage_campaigns: true,
      campaign: {
        id: 'campaign-one',
        name: 'Taylor Client Podcast Outreach',
        instantly_campaign_id: '77777777-7777-4777-8777-777777777777',
        instantly_campaign_status: 1,
      } as never,
      targets: [],
    })
    vi.mocked(prepareWorkspaceCampaignPodcast).mockResolvedValue({
      added: true,
      campaign: { name: 'Taylor Client Podcast Outreach' } as never,
      target: {} as never,
      lead_staged: true,
      will_send: true,
      provider_campaign_status: 1,
    })
    await renderPage()
    fireEvent.click(await screen.findByRole('button', { name: 'Continue to research' }))
    fireEvent.click(screen.getByRole('button', { name: 'Continue with this draft' }))

    // The modal no longer claims nothing sends, because now it does.
    expect(screen.queryByText(/Nothing sends from this page/i)).not.toBeInTheDocument()
    expect(screen.getByText(/is live, so sending this to Client Campaign puts the host into the sequence/i)).toBeInTheDocument()
    expect(screen.getByText(/the opening email goes out on its next send window/i)).toBeInTheDocument()

    const sendToCampaign = screen.getByRole('button', { name: 'Send to Client Campaign (goes live)' })
    await waitFor(() => expect(sendToCampaign).toBeEnabled())
    fireEvent.click(sendToCampaign)

    // A live campaign has no draft state on the other side of the button, so
    // the host is named before anything is sent.
    const confirmButton = await screen.findByRole('button', { name: 'Add and start sending' })
    const confirm = within(confirmButton.closest('[role="dialog"]') as HTMLElement)
    expect(confirm.getByText(/next send window without another approval/i)).toBeInTheDocument()
    expect(confirm.getByText(/To add the lead without sending, pause/i)).toBeInTheDocument()
    expect(prepareWorkspaceCampaignPodcast).not.toHaveBeenCalled()

    fireEvent.click(confirmButton)
    await waitFor(() => expect(prepareWorkspaceCampaignPodcast).toHaveBeenCalled())

    const confirmation = await screen.findByRole('status', { name: 'Pitch added to client campaign' })
    // A send the operator just confirmed reads as done, with what happens next.
    expect(within(confirmation).getByRole('heading', { name: /^Pitch sent: .+ is in the live sequence$/ })).toBeInTheDocument()
    expect(within(confirmation).getByText(/No further approval is needed/)).toBeInTheDocument()
    expect(within(confirmation).getByText('Live — sends automatically')).toBeInTheDocument()
    const next = within(within(confirmation).getByRole('list', { name: 'What happens next' }))
    expect(next.getByText('Next send window')).toBeInTheDocument()
    expect(next.getByText('Day 6, same thread')).toBeInTheDocument()
    expect(next.getByText('Day 13, same thread')).toBeInTheDocument()
    expect(within(confirmation).getByText(/Follow-ups stop as soon as the host replies\. To hold this one back, remove it below, or pause the campaign/)).toBeInTheDocument()
  })

  it('says nothing sends when the campaign is paused', async () => {
    await renderPage()
    fireEvent.click(await screen.findByRole('button', { name: 'Continue to research' }))
    fireEvent.click(screen.getByRole('button', { name: 'Continue with this draft' }))

    expect(screen.getByText(/Nothing sends from this page/i)).toBeInTheDocument()
    expect(screen.getByText(/The campaign is paused, so nothing goes out until you start outreach/i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Send to Client Campaign' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /goes live/i })).not.toBeInTheDocument()
  })

  it('offers an undo straight after adding, and says what removal cannot take back', async () => {
    vi.mocked(getWorkspaceCampaign).mockResolvedValue({
      integration: {} as never,
      can_manage_campaigns: true,
      campaign: {
        id: 'campaign-one',
        name: 'Taylor Client Podcast Outreach',
        instantly_campaign_id: '77777777-7777-4777-8777-777777777777',
        instantly_campaign_status: 1,
      } as never,
      targets: [{
        shortlist_podcast_id: '33333333-3333-4333-8333-333333333333',
        lead_staged_at: '2026-07-27T12:00:00.000Z',
        lead_staged_campaign_status: 1,
        launched_at: null,
      }] as never,
    })
    vi.mocked(prepareWorkspaceCampaignPodcast).mockResolvedValue({
      added: true,
      campaign: { name: 'Taylor Client Podcast Outreach' } as never,
      target: {} as never,
      lead_staged: true,
      will_send: true,
      provider_campaign_status: 1,
    })
    await renderPage()
    fireEvent.click(await screen.findByRole('button', { name: 'Continue to research' }))
    fireEvent.click(screen.getByRole('button', { name: 'Continue with this draft' }))

    // Already in the campaign, so sending again is an update, not a duplicate.
    expect(screen.getByRole('button', { name: /Send to Client Campaign \(goes live\)/ })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Remove from campaign' }))

    // Scoped through the one control unique to the confirmation.
    const keepButton = await screen.findByRole('button', { name: 'Keep in campaign' })
    const confirm = within(keepButton.closest('[role="dialog"]') as HTMLElement)
    expect(confirm.getByText(/may already have reached/i)).toBeInTheDocument()
    expect(confirm.getByText(/cannot recall what has/i)).toBeInTheDocument()
    expect(removeWorkspaceCampaignLead).not.toHaveBeenCalled()

    fireEvent.click(confirm.getByRole('button', { name: 'Remove from campaign' }))
    await waitFor(() => expect(removeWorkspaceCampaignLead).toHaveBeenCalledWith({
      workspaceId,
      clientId,
      shortlistPodcastId: '33333333-3333-4333-8333-333333333333',
    }))
  })

  it('keeps a refused send on screen instead of flashing it past', async () => {
    vi.mocked(prepareWorkspaceCampaignPodcast).mockRejectedValue(
      new Error('This host asked to stop being contacted by this workspace.'),
    )
    await renderPage()
    fireEvent.click(await screen.findByRole('button', { name: 'Continue to research' }))
    fireEvent.click(screen.getByRole('button', { name: 'Continue with this draft' }))
    fireEvent.click(screen.getByRole('button', { name: 'Send to Client Campaign' }))

    const alert = await screen.findByRole('alert')
    expect(within(alert).getByText('This pitch was not sent to Client Campaign')).toBeInTheDocument()
    expect(within(alert).getByText(/asked to stop being contacted/i)).toBeInTheDocument()
    // The draft is still there to fix, and the notice waits rather than fading.
    expect(screen.getByRole('button', { name: 'Send to Client Campaign' })).toBeInTheDocument()

    fireEvent.click(within(alert).getByRole('button', { name: 'Dismiss' }))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  // A refusal that only says no leaves the operator holding a finished draft
  // with nowhere to take it. Each known code carries the move that follows it.
  it('offers the move that resolves a refusal instead of just naming it', async () => {
    const refusal = new Error('This host has already replied. (CAMPAIGN_PITCH_LOCKED)')
    refusal.name = 'CAMPAIGN_PITCH_LOCKED'
    vi.mocked(prepareWorkspaceCampaignPodcast).mockRejectedValue(refusal)
    await renderPage()
    fireEvent.click(await screen.findByRole('button', { name: 'Continue to research' }))
    fireEvent.click(screen.getByRole('button', { name: 'Continue with this draft' }))
    fireEvent.click(screen.getByRole('button', { name: 'Send to Client Campaign' }))

    const alert = await screen.findByRole('alert')
    expect(within(alert).getByText('This pitch can no longer be edited')).toBeInTheDocument()
    expect(within(alert).getByRole('link', { name: /Open the campaign/ })).toHaveAttribute('href', '/app/client-campaigns')
    // The server's own words stay on screen, and the code repeats on its own
    // line where it can be read off without picking it out of a sentence.
    expect(within(alert).getByText('This host has already replied. (CAMPAIGN_PITCH_LOCKED)')).toBeInTheDocument()
    expect(within(alert).getByText('CAMPAIGN_PITCH_LOCKED')).toBeInTheDocument()
  })

  // One campaign is not a choice. A picker offering a single option reads as a
  // setting somebody forgot to finish.
  it('offers no campaign picker when there is only one place to send', async () => {
    await renderPage()
    fireEvent.click(await screen.findByRole('button', { name: 'Continue to research' }))
    fireEvent.click(screen.getByRole('button', { name: 'Continue with this draft' }))

    expect(screen.queryByLabelText('Send to')).not.toBeInTheDocument()
  })

  // A campaign built in Instantly carries its own copy, so it must never be
  // offered as a send target however it is linked.
  it('offers only the campaigns a pitch actually renders in', async () => {
    vi.mocked(getClientInstantlyCampaignLinks).mockResolvedValue({
      connected: true,
      links: [
        { instantly_campaign_id: '88888888-8888-4888-8888-888888888888', campaign_name: 'Second Wave', created_at: null, sendable: true, status: 2 },
        { instantly_campaign_id: '99999999-9999-4999-8999-999999999999', campaign_name: 'Hand Built', created_at: null, sendable: false, status: 2 },
      ],
      provider_campaigns: [],
    })
    await renderPage()
    fireEvent.click(await screen.findByRole('button', { name: 'Continue to research' }))
    fireEvent.click(screen.getByRole('button', { name: 'Continue with this draft' }))

    const picker = await screen.findByLabelText('Send to')
    fireEvent.click(picker)
    expect(await screen.findByRole('option', { name: 'Second Wave' })).toBeInTheDocument()
    expect(screen.queryByRole('option', { name: 'Hand Built' })).not.toBeInTheDocument()
  })

  // A campaign the server knows is gone cannot receive anything, so it must not
  // be offered — the send would only refuse.
  it('does not offer a campaign that Instantly no longer has', async () => {
    vi.mocked(getClientInstantlyCampaignLinks).mockResolvedValue({
      connected: true,
      links: [
        { instantly_campaign_id: '88888888-8888-4888-8888-888888888888', campaign_name: 'Second Wave', created_at: null, sendable: true, status: 2 },
        { instantly_campaign_id: '99999999-9999-4999-8999-999999999999', campaign_name: 'Deleted Wave', created_at: null, sendable: false, status: null, missing_from_provider: true },
      ],
      provider_campaigns: [],
    })
    await renderPage()
    fireEvent.click(await screen.findByRole('button', { name: 'Continue to research' }))
    fireEvent.click(screen.getByRole('button', { name: 'Continue with this draft' }))

    fireEvent.click(await screen.findByLabelText('Send to'))
    expect(await screen.findByRole('option', { name: 'Second Wave' })).toBeInTheDocument()
    expect(screen.queryByRole('option', { name: 'Deleted Wave' })).not.toBeInTheDocument()
  })

  // The confirmation exists because a live campaign emails a real stranger.
  // Reading the client's default campaign's status instead of the chosen one
  // skipped it entirely and promised "nothing goes out" while sending.
  it('warns about the campaign being sent into, not the default one', async () => {
    vi.mocked(getClientInstantlyCampaignLinks).mockResolvedValue({
      connected: true,
      links: [
        { instantly_campaign_id: '88888888-8888-4888-8888-888888888888', campaign_name: 'Live Wave', created_at: null, sendable: true, status: 1 },
      ],
      provider_campaigns: [],
    })
    await renderPage()
    fireEvent.click(await screen.findByRole('button', { name: 'Continue to research' }))
    fireEvent.click(screen.getByRole('button', { name: 'Continue with this draft' }))

    // The default campaign is paused, so the send button is calm until the
    // live one is chosen.
    expect(screen.getByRole('button', { name: /^Send to Client Campaign$/ })).toBeInTheDocument()
    fireEvent.click(await screen.findByLabelText('Send to'))
    fireEvent.click(await screen.findByRole('option', { name: 'Live Wave' }))

    await waitFor(() => expect(
      screen.getByRole('button', { name: /Send to Client Campaign \(goes live\)/ }),
    ).toBeInTheDocument())
  })

  // Reporting a lead that was never created sends somebody to Instantly to
  // look for a host who is not there. Without a contact email the edge function
  // never calls stageCampaignLead at all, and the screen has to say so.
  it('does not claim a lead when none was created', async () => {
    vi.mocked(prepareWorkspaceCampaignPodcast).mockResolvedValue({
      added: true,
      campaign: { name: 'Taylor Client Podcast Outreach' } as never,
      target: {} as never,
      lead_staged: false,
      will_send: false,
      provider_campaign_status: 2,
    })
    await renderPage()
    fireEvent.click(await screen.findByRole('button', { name: 'Continue to research' }))
    fireEvent.click(screen.getByRole('button', { name: 'Continue with this draft' }))
    fireEvent.click(screen.getByRole('button', { name: 'Send to Client Campaign' }))

    const confirmation = await screen.findByRole('status', { name: 'Pitch added to client campaign' })
    expect(within(confirmation).getByRole('heading', { name: /has no lead/ })).toBeInTheDocument()
    expect(within(confirmation).getByText(/No lead was created/)).toBeInTheDocument()
    expect(within(confirmation).queryByText(/as a lead, with the full three-email sequence/)).not.toBeInTheDocument()
    expect(within(confirmation).getByText('Nothing to send — no lead yet')).toBeInTheDocument()
    // The move that finishes it, offered where the shortfall is reported.
    expect(within(confirmation).getByRole('button', { name: 'Add a contact email' })).toBeInTheDocument()
  })

  // The refusals with no guidance are the ones that get escalated, so they are
  // exactly the ones that have to be reportable.
  it('names the code and status of a refusal it has no guidance for', async () => {
    const refusal = Object.assign(
      new Error('The mapped Instantly resource no longer exists (SOME_NEW_REFUSAL)'),
      { status: 409 },
    )
    refusal.name = 'SOME_NEW_REFUSAL'
    vi.mocked(prepareWorkspaceCampaignPodcast).mockRejectedValue(refusal)
    await renderPage()
    fireEvent.click(await screen.findByRole('button', { name: 'Continue to research' }))
    fireEvent.click(screen.getByRole('button', { name: 'Continue with this draft' }))
    fireEvent.click(screen.getByRole('button', { name: 'Send to Client Campaign' }))

    const alert = await screen.findByRole('alert')
    // No invented guidance: the server's sentence carries the meaning.
    expect(within(alert).getByText('This pitch was not sent to Client Campaign')).toBeInTheDocument()
    expect(within(alert).getByText('SOME_NEW_REFUSAL · HTTP 409')).toBeInTheDocument()
    expect(within(alert).getByRole('button', { name: /Copy details/ })).toBeInTheDocument()
  })

  it('copies the code, the status, and what it happened on', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.assign(navigator, { clipboard: { writeText } })
    const refusal = Object.assign(
      new Error('The mapped Instantly resource no longer exists (INSTANTLY_RESOURCE_NOT_FOUND)'),
      { status: 409 },
    )
    refusal.name = 'INSTANTLY_RESOURCE_NOT_FOUND'
    vi.mocked(prepareWorkspaceCampaignPodcast).mockRejectedValue(refusal)
    await renderPage()
    fireEvent.click(await screen.findByRole('button', { name: 'Continue to research' }))
    fireEvent.click(screen.getByRole('button', { name: 'Continue with this draft' }))
    fireEvent.click(screen.getByRole('button', { name: 'Send to Client Campaign' }))

    const alert = await screen.findByRole('alert')
    // A dead campaign mapping is rebuilt on Client Campaigns, not retried here.
    expect(within(alert).getByRole('link', { name: /Open Client Campaigns/ }))
      .toHaveAttribute('href', '/app/client-campaigns')
    fireEvent.click(within(alert).getByRole('button', { name: /Copy details/ }))

    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1))
    const report = writeText.mock.calls[0][0] as string
    expect(report).toContain('code: INSTANTLY_RESOURCE_NOT_FOUND')
    expect(report).toContain('status: 409')
    expect(report).toContain('action: prepare-podcast')
    expect(report).toContain('podcast: Founder Stories')
  })

  it('retries the send itself when the refusal was only a setup race', async () => {
    const racing = new Error('This campaign is already being prepared. (CAMPAIGN_SETUP_IN_PROGRESS)')
    racing.name = 'CAMPAIGN_SETUP_IN_PROGRESS'
    vi.mocked(prepareWorkspaceCampaignPodcast).mockRejectedValueOnce(racing)
    await renderPage()
    fireEvent.click(await screen.findByRole('button', { name: 'Continue to research' }))
    fireEvent.click(screen.getByRole('button', { name: 'Continue with this draft' }))
    fireEvent.click(screen.getByRole('button', { name: 'Send to Client Campaign' }))

    const alert = await screen.findByRole('alert')
    expect(within(alert).getByText('The campaign is still being created')).toBeInTheDocument()
    fireEvent.click(within(alert).getByRole('button', { name: 'Try again' }))

    await waitFor(() => expect(vi.mocked(prepareWorkspaceCampaignPodcast)).toHaveBeenCalledTimes(2))
  })

  // Sending and removing share one alert. A "Try again" wired to the wrong one
  // would email a host the operator was trying to take out of the campaign.
  it('does not send the pitch when retrying a failed removal', async () => {
    const racing = new Error('This campaign is already being prepared. (CAMPAIGN_SETUP_IN_PROGRESS)')
    racing.name = 'CAMPAIGN_SETUP_IN_PROGRESS'
    vi.mocked(removeWorkspaceCampaignLead).mockRejectedValueOnce(racing)
    vi.mocked(prepareWorkspaceCampaignPodcast).mockClear()
    await renderPage()
    fireEvent.click(await screen.findByRole('button', { name: 'Continue to research' }))
    fireEvent.click(screen.getByRole('button', { name: 'Continue with this draft' }))
    fireEvent.click(screen.getByRole('button', { name: 'Send to Client Campaign' }))
    await screen.findByText(/Added to/i)

    fireEvent.click(await screen.findByRole('button', { name: /Remove from campaign/i }))
    // Radix makes the rest of the page inert, so the confirmation's button is
    // the only one bearing this label once the dialog is open.
    await screen.findByRole('button', { name: 'Keep in campaign' })
    fireEvent.click(screen.getAllByRole('button', { name: /Remove from campaign/i }).at(-1))

    const alert = await screen.findByRole('alert')
    fireEvent.click(within(alert).getByRole('button', { name: 'Try again' }))

    await waitFor(() => expect(vi.mocked(removeWorkspaceCampaignLead)).toHaveBeenCalledTimes(2))
    expect(vi.mocked(prepareWorkspaceCampaignPodcast)).toHaveBeenCalledTimes(1)
  })

  it('shows live backend research progress and holds the pitch until every stage finishes', async () => {
    const runningPodcast = podcast({
      research_progress: {
        status: 'running',
        current_stage: 'recent_episodes',
        completed_stages: ['podcast_profile', 'host_profile'],
        started_at: '2026-07-24T12:00:00.000Z',
        // Written just now, because this is a run that IS going. A fixed
        // timestamp ages into staleness and the modal correctly stops calling
        // it live, which is the behaviour the test below it covers.
        updated_at: new Date().toISOString(),
      },
    })
    const completedPodcast = podcast({
      research_progress: {
        status: 'completed',
        current_stage: null,
        completed_stages: ['podcast_profile', 'host_profile', 'recent_episodes', 'guest_patterns', 'guest_fit', 'pitch_angles'],
        started_at: '2026-07-24T12:00:00.000Z',
        updated_at: '2026-07-24T12:02:00.000Z',
      },
      ai_analyzed_at: '2026-07-24T12:02:00.000Z',
    })
    vi.mocked(getClientShortlist)
      .mockResolvedValueOnce({
        client: { id: clientId, name: 'Taylor Client' },
        podcasts: [runningPodcast],
      })
      .mockResolvedValueOnce({
        client: { id: clientId, name: 'Taylor Client' },
        podcasts: [completedPodcast],
      })
    await renderPage()
    fireEvent.click(await screen.findByRole('button', { name: 'Continue to research' }))

    expect(screen.getByText('Reviewing recent episodes · 2 of 6 steps complete')).toBeInTheDocument()
    const researchProgress = within(screen.getByRole('list', { name: 'Podcast research progress' }))
    expect(researchProgress.getAllByText('Done')).toHaveLength(2)
    expect(researchProgress.getByText('In progress')).toBeInTheDocument()
    expect(researchProgress.getAllByText('Waiting')).toHaveLength(4)
    expect(screen.queryByRole('button', { name: 'Research details' })).not.toBeInTheDocument()
    expect(screen.getByText(/research continues while this tab stays open/i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Continue with this draft' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Step 3: Finalize pitch locked until research is complete' })).toBeDisabled()

    await waitFor(() => expect(screen.getByText('Research complete')).toBeInTheDocument(), { timeout: 4_000 })
    expect(screen.getByRole('button', { name: 'Continue with this draft' })).toBeEnabled()
    expect(screen.getByRole('button', { name: 'Go to step 3: Finalize pitch' })).toBeEnabled()
  })

  // A stage whose required client fields are empty stops before any model call
  // and writes 'blocked'. The page used to read that as "Research queued … will
  // begin as soon as the workspace is ready", with nothing to do but wait.
  it('says research is waiting on client info, and fills it in and runs research from the page', async () => {
    vi.mocked(getClientShortlist).mockResolvedValue({
      client: { id: clientId, name: 'Taylor Client' },
      podcasts: [podcast({
        research_progress: {
          status: 'blocked',
          current_stage: null,
          completed_stages: [],
          started_at: '2026-11-04T12:00:00.000Z',
          updated_at: '2026-11-04T12:00:01.000Z',
          message: 'This podcast is missing Client LinkedIn (client_linkedin_url) and Client website (client_website), which the podcast_research stage is set to require. Nothing was generated and no credit was spent.',
          missing_fields: ['client_linkedin_url', 'client_website'],
        },
      })],
    })
    vi.mocked(updateWorkspaceClient).mockResolvedValue({} as never)
    vi.mocked(runClientShortlistResearch).mockImplementation(() => new Promise(() => {}))
    await renderPage()
    fireEvent.click(await screen.findByRole('button', { name: 'Continue to research' }))

    expect(screen.getByText('Research needs client info')).toBeInTheDocument()
    expect(screen.getByText(/profile is missing LinkedIn URL and website, which your research prompts require/)).toBeInTheDocument()
    expect(screen.queryByText(/Research queued/)).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Client bio and positioning')).not.toBeInTheDocument()

    fireEvent.change(await screen.findByLabelText('Client LinkedIn'), { target: { value: 'https://www.linkedin.com/in/taylor' } })
    fireEvent.change(screen.getByLabelText('Client website'), { target: { value: 'https://taylor.example' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save and run research' }))

    await waitFor(() => expect(vi.mocked(runClientShortlistResearch)).toHaveBeenCalled())
    expect(vi.mocked(updateWorkspaceClient)).toHaveBeenCalledWith(workspaceId, clientId, expect.objectContaining({
      linkedin_url: 'https://www.linkedin.com/in/taylor',
      website: 'https://taylor.example',
      name: 'Taylor Client',
    }))
  })

  describe('research blocked on a field the show lacks', () => {
    const openBlocked = async () => {
      vi.mocked(getClientShortlist).mockResolvedValue({
        client: { id: clientId, name: 'Taylor Client' },
        podcasts: [podcast({
          research_progress: {
            status: 'blocked',
            current_stage: null,
            completed_stages: [],
            started_at: '2026-11-04T12:00:00.000Z',
            updated_at: '2026-11-04T12:00:01.000Z',
            message: 'This podcast is missing Podcast URL (podcast_url), which the podcast_research stage is set to require. Nothing was generated and no credit was spent.',
            missing_fields: ['podcast_url'],
          },
        })],
      })
      vi.mocked(runClientShortlistResearch).mockClear()
      vi.mocked(runClientShortlistResearch).mockImplementation(() => new Promise(() => {}))
      await renderPage()
      fireEvent.click(await screen.findByRole('button', { name: 'Continue to research' }))
      expect(screen.getByText('Research needs podcast info')).toBeInTheDocument()
      expect(screen.queryByText(/podcast_research/)).not.toBeInTheDocument()
      expect(screen.queryByText('Waiting on client info')).not.toBeInTheDocument()
    }

    it('turns the requirement off and back on for this client', async () => {
      vi.mocked(getWorkspacePromptRequirements).mockResolvedValue({ podcast_research: ['podcast_url', 'client_bio'] })
      let saved: Record<string, string[]> = {}
      vi.mocked(getClientPromptRequirements).mockImplementation(async () => saved)
      vi.mocked(setClientPromptRequirements).mockImplementation(async (_w, _c, id, required) => { saved = { [id]: required } })
      vi.mocked(resetClientPromptRequirements).mockImplementation(async () => { saved = {} })
      await openBlocked()
      const control = await screen.findByRole('switch', { name: 'Require Podcast URL' })
      expect(control).toBeChecked()
      expect(screen.getAllByRole('switch', { name: /^Require / })).toHaveLength(1)

      fireEvent.click(control)
      await waitFor(() => expect(vi.mocked(setClientPromptRequirements)).toHaveBeenCalledWith(workspaceId, clientId, 'podcast_research', ['client_bio']))
      await waitFor(() => expect(control).toBeEnabled())
      expect(control).not.toBeChecked()

      fireEvent.click(control)
      await waitFor(() => expect(vi.mocked(resetClientPromptRequirements)).toHaveBeenCalledWith(workspaceId, clientId, 'podcast_research'))
      await waitFor(() => expect(control).toBeChecked())
    })

    it('runs without the missing field', async () => {
      await openBlocked()
      fireEvent.click(screen.getByRole('button', { name: 'Run without it' }))
      await waitFor(() => expect(vi.mocked(runClientShortlistResearch)).toHaveBeenCalledWith(
        workspaceId, clientId, podcastRowId, false, expect.any(Function), ['podcast_url'],
      ))
    })

    it('saves a typed URL and runs, and refuses one that is not an address', async () => {
      vi.mocked(updateClientShortlistPodcast).mockClear()
      vi.mocked(updateClientShortlistPodcast).mockResolvedValue({} as never)
      await openBlocked()
      fireEvent.change(screen.getByLabelText('Podcast URL'), { target: { value: 'not an address' } })
      fireEvent.click(screen.getByRole('button', { name: 'Save and run research' }))
      expect(screen.getByRole('alert')).toHaveTextContent('Enter a web address')
      expect(vi.mocked(updateClientShortlistPodcast)).not.toHaveBeenCalled()

      fireEvent.change(screen.getByLabelText('Podcast URL'), { target: { value: 'show.example/ceo' } })
      fireEvent.click(screen.getByRole('button', { name: 'Save and run research' }))
      await waitFor(() => expect(vi.mocked(runClientShortlistResearch)).toHaveBeenCalled())
      expect(vi.mocked(updateClientShortlistPodcast)).toHaveBeenCalledWith(workspaceId, clientId, expect.any(String), { podcast_url: 'https://show.example/ceo' })
    })
  })

  // A run that dies mid-flight — an edge function timeout, or a redeploy killing
  // the invocation — never writes a terminal status, so the record still says
  // "running". One stopped on 2026-07-29 and the modal was still animating its
  // spinner on the 31st, with nothing on the other end and no way to tell.
  it('stops calling a run live once it has gone quiet for too long', async () => {
    vi.mocked(getClientShortlist).mockResolvedValue({
      client: { id: clientId, name: 'Taylor Client' },
      podcasts: [podcast({
        research_progress: {
          status: 'running',
          current_stage: 'guest_fit',
          completed_stages: ['podcast_profile', 'recent_episodes', 'host_profile', 'guest_patterns'],
          started_at: '2026-07-29T12:40:38.115Z',
          updated_at: '2026-07-29T12:42:38.669Z',
        },
      })],
    })
    await renderPage()
    fireEvent.click(await screen.findByRole('button', { name: 'Continue to research' }))

    expect(screen.getByText('Research stopped · 4 of 6 steps complete')).toBeInTheDocument()
    expect(screen.getByText(/this run stopped before it finished/i)).toBeInTheDocument()
    // The invitation that was missing: the backend released this lock long ago,
    // so running it again is available and is the way out.
    expect(screen.queryByText(/research continues while this tab stays open/i)).not.toBeInTheDocument()
    const researchProgress = within(screen.getByRole('list', { name: 'Podcast research progress' }))
    expect(researchProgress.queryByText('In progress')).not.toBeInTheDocument()
    expect(researchProgress.getAllByText('Done')).toHaveLength(4)
  })

  it('loads an older pitch whose single contact_email becomes the recipient', async () => {
    vi.mocked(getWorkspaceCampaign).mockResolvedValue({
      integration: {} as never,
      can_manage_campaigns: true,
      campaign: { id: 'campaign-one', name: 'Taylor Client Podcast Outreach', instantly_campaign_id: '77777777-7777-4777-8777-777777777777' } as never,
      targets: [{ shortlist_podcast_id: podcastRowId, contact_email: 'old@founderstories.fm', host_name: 'Jamie' } as never],
    })
    await renderPage()
    const sendingTo = within(await screen.findByRole('region', { name: 'Sending to' }))
    expect(sendingTo.getByText('old@founderstories.fm')).toBeInTheDocument()
    expect(sendingTo.getByText('Manual')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Continue to research' })).toBeEnabled()
    // Nothing is rewritten just by opening it.
    expect(saveClientShortlistRecipients).not.toHaveBeenCalled()
  })

  it('reopens on the saved recipient and lets one Podscan address be chosen from several', async () => {
    vi.mocked(getClientShortlist).mockResolvedValue({
      client: { id: clientId, name: 'Taylor Client' },
      podcasts: [podcast({
        podcast_email: 'hello@founderstories.fm, booking@founderstories.fm, jamie@founderstories.fm',
        pitch_recipients: [
          { email: 'producer@elsewhere.com', source: 'manual', sources: ['manual'], status: 'unverified', role: 'to', contact_role: 'producer', mx: 'none' },
        ],
        bounced_emails: ['booking@founderstories.fm'],
      })],
    })
    await renderPage()
    const sendingTo = within(await screen.findByRole('region', { name: 'Sending to' }))
    expect(sendingTo.getByText('producer@elsewhere.com')).toBeInTheDocument()
    expect(sendingTo.getByText('Producer')).toBeInTheDocument()
    // The manual card reopens on its saved address and role.
    expect(screen.getByRole('combobox', { name: 'Role for producer@elsewhere.com' })).toHaveTextContent('Producer')
    expect(screen.getByText('Podscan lists 3 addresses. Choose one.')).toBeInTheDocument()
    expect(screen.queryByRole('checkbox', { name: /^Select all/ })).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('radio', { name: 'jamie@founderstories.fm' }))
    // Choosing replaces: one address per pitch.
    expect(sendingTo.getByText('jamie@founderstories.fm')).toBeInTheDocument()
    expect(sendingTo.queryByText('producer@elsewhere.com')).not.toBeInTheDocument()
    expect(screen.getByRole('radio', { name: 'Use an email you found' })).toHaveAttribute('aria-checked', 'false')
    await waitFor(() => expect(saveClientShortlistRecipients).toHaveBeenLastCalledWith(
      workspaceId, clientId, podcastRowId,
      [expect.objectContaining({ email: 'jamie@founderstories.fm', sources: ['podscan'], role: 'to' })],
    ))

    // A bounced inbox can be seen but not sent to.
    fireEvent.click(screen.getByRole('radio', { name: 'booking@founderstories.fm' }))
    expect(sendingTo.getByText('Bounced')).toBeInTheDocument()
    expect(sendingTo.getByText('This address bounced on an earlier send. Choose another one.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Continue to research' })).toBeDisabled()
  })

  it('offers a verified email that arrives after an address was chosen, without replacing it', async () => {
    mockedDetail.mockResolvedValue({ ...detail, ai_keys: { anthropic: true, openai: false } })
    let finishSearch: (value: never) => void = () => undefined
    vi.mocked(runClientShortlistEmailSearch).mockImplementation(() => new Promise((resolve) => { finishSearch = resolve as never }))
    await renderPage()
    fireEvent.click(screen.getByRole('radio', { name: 'Use verified host email' }))
    fireEvent.click(screen.getByRole('button', { name: /^Find verified email/ }))
    expect(screen.getByText('Verified host email: searching…')).toBeInTheDocument()
    // Back to the inbox while the search keeps running.
    fireEvent.click(screen.getByRole('radio', { name: 'Use free podcast inbox' }))
    expect(screen.getByText('Direct email search in progress')).toBeInTheDocument()

    vi.mocked(getClientShortlist).mockResolvedValue({
      client: { id: clientId, name: 'Taylor Client' },
      podcasts: [podcast({
        email_unlock: { status: 'unlocked', current_stage: null, completed_stages: ['identify_contact', 'find_email', 'verify_email'], email: 'jamie@founderstories.fm', host_name: 'Jamie Host' },
      })],
    })
    await act(async () => { finishSearch({ status: 'unlocked', email: 'jamie@founderstories.fm' } as never) })

    // The refetch that carries the result lands after the search settles.
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Verified host email found. Use it instead?', expect.objectContaining({
      description: 'jamie@founderstories.fm',
      action: expect.objectContaining({ label: 'Use it' }),
    })), { timeout: 5_000 })
    const sendingTo = within(screen.getByRole('region', { name: 'Sending to' }))
    // The free inbox the operator had stays chosen until they say otherwise.
    expect(sendingTo.getByText('hello@founderstories.fm')).toBeInTheDocument()
    expect(sendingTo.queryByText('jamie@founderstories.fm')).not.toBeInTheDocument()
  })

  it('sends one email to the one chosen address', async () => {
    vi.mocked(getClientShortlist).mockResolvedValue({
      client: { id: clientId, name: 'Taylor Client' },
      podcasts: [podcast({
        pitch_recipients: [
          { email: 'jamie@founderstories.fm', source: 'manual', sources: ['manual'], status: 'unverified', role: 'to', contact_role: 'host' },
        ],
      })],
    })
    await renderPage()
    fireEvent.click(await screen.findByRole('button', { name: 'Continue to research' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Continue with this draft' }))
    expect(within(screen.getByLabelText('Pitch recipient on the draft')).getByText('jamie@founderstories.fm')).toBeInTheDocument()

    const send = screen.getByRole('button', { name: 'Send to Client Campaign' })
    await waitFor(() => expect(send).toBeEnabled())
    fireEvent.click(send)
    await waitFor(() => expect(prepareWorkspaceCampaignPodcast).toHaveBeenCalledWith(expect.objectContaining({
      contactEmail: 'jamie@founderstories.fm',
    })))
    expect(vi.mocked(prepareWorkspaceCampaignPodcast).mock.calls[0][0]).not.toHaveProperty('ccEmails')
  })

  it('requires a valid manually entered email when no public podcast email is available', async () => {
    vi.mocked(getClientShortlist).mockResolvedValueOnce({
      client: { id: clientId, name: 'Taylor Client' },
      podcasts: [podcast({ podcast_email: null })],
    })
    await renderPage()

    expect(await screen.findByText('No public email found')).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: 'Use free podcast inbox' })).toHaveAttribute('aria-disabled', 'true')
    expect(screen.getByRole('button', { name: 'Continue to research' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Step 2: Research & pitch locked until an email is ready' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Archive podcast' })).toBeInTheDocument()
    expect(screen.getByText('No address selected yet.')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('radio', { name: 'Use an email you found' }))
    const manualEmail = screen.getByLabelText('Email address')
    fireEvent.change(manualEmail, { target: { value: 'producer@example.com' } })
    expect(screen.getByRole('button', { name: 'Continue to research' })).toBeDisabled()
    fireEvent.keyDown(manualEmail, { key: 'Enter' })
    expect(screen.getByRole('button', { name: 'Continue to research' })).toBeEnabled()
    expect(screen.queryByText('Contact record')).not.toBeInTheDocument()
  })

  it('offers the existing archive flow when no email can be supplied', async () => {
    vi.mocked(getClientShortlist).mockResolvedValueOnce({
      client: { id: clientId, name: 'Taylor Client' },
      podcasts: [podcast({ podcast_email: null })],
    })
    await renderPage()

    fireEvent.click(await screen.findByRole('button', { name: 'Archive podcast' }))
    expect(await screen.findByRole('heading', { name: 'Archive this podcast?' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Archive podcast' }))

    await waitFor(() => expect(updateClientShortlistPodcast).toHaveBeenCalledWith(
      workspaceId,
      clientId,
      'podcast-one',
      { visibility: 'archived' },
    ))
    // An archived podcast has no pitch page to stay on.
    expect(await screen.findByText('Client detail page')).toBeInTheDocument()
  })

  it('keeps the pitch design visible when campaign setup is not ready', async () => {
    vi.mocked(getWorkspaceCampaign).mockResolvedValue({
      integration: {} as never,
      can_manage_campaigns: true,
      campaign: null,
      targets: [],
    })
    await renderPage()

    expect(await screen.findByRole('heading', { name: 'Write a pitch for Founder Stories' })).toBeInTheDocument()
    const continueToResearch = screen.getByRole('button', { name: 'Continue to research' })
    await waitFor(() => expect(continueToResearch).toBeEnabled())
    fireEvent.click(continueToResearch)
    fireEvent.click(screen.getByRole('button', { name: 'Continue with this draft' }))
    expect(screen.getByText('You can finalize the pitch now')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Campaign setup' })).toHaveAttribute('href', `/app/client-campaigns/${clientId}`)
    expect(screen.getByRole('button', { name: 'Send to Client Campaign' })).toBeDisabled()
    expect(prepareWorkspaceCampaignPodcast).not.toHaveBeenCalled()
  })
})
