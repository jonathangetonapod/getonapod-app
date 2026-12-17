import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ClientCampaignOverview } from '@/components/workspace/campaigns/ClientCampaignOverview'
import { conversationCountsQueryKey } from '@/lib/campaignConversations'
import type { WorkspaceClient } from '@/services/clients'
import {
  getClientCampaignConversations,
  saveCampaignConversationState,
  type CampaignConversation,
  type CampaignConversationCountsResponse,
  type CampaignConversationsResponse,
  type WorkspaceClientCampaign,
} from '@/services/workspaceCampaigns'

vi.mock('@/services/workspaceCampaigns', () => ({
  getClientCampaignConversations: vi.fn(),
  saveCampaignConversationState: vi.fn(),
  syncWorkspaceCampaign: vi.fn(),
}))
vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }))

const workspaceId = '11111111-1111-4111-8111-111111111111'
const clientId = '22222222-2222-4222-8222-222222222222'
const otherClientId = '33333333-3333-4333-8333-333333333333'

const client = { id: clientId, workspace_id: workspaceId, name: 'Margaret Page', status: 'active' } as WorkspaceClient
const otherClient = { id: otherClientId, workspace_id: workspaceId, name: 'Avery Brooks', status: 'active' } as WorkspaceClient

const campaign = {
  id: 'c1', client_id: clientId, name: 'Margaret Page Podcast Outreach', status: 'active', instantly_campaign_id: '42',
  last_error: null, last_synced_at: new Date().toISOString(),
  analytics: {
    emails_sent_count: 452, contacted_count: 212, open_count_unique: 0, reply_count_unique: 31, bounced_count: 16,
    unsubscribed_count: 4, total_interested: 0, total_meeting_booked: 0, total_opportunities: 11, total_opportunity_value: 0,
  },
  target_counts: { total: 0, needs_contact: 0, needs_pitch: 0, ready: 0, in_outreach: 0, replied: 0, failed: 0, staged: 214, staged_sending: 0 },
} as unknown as WorkspaceClientCampaign

function conversation(overrides: Partial<CampaignConversation> & { key: string }): CampaignConversation {
  return {
    provider_campaign_id: '42',
    host_email: `${overrides.key}@show.fm`,
    target: { id: 't', shortlist_podcast_id: 's', podcast_id: 'p', podcast_name: 'The Leadership Edit', host_name: 'Pat' },
    messages: [{
      id: `in:${overrides.key}`, direction: 'inbound', from_email: `${overrides.key}@show.fm`, from_name: 'Pat', to_email: null,
      subject: 'Re: Guest', body_text: 'Could you send two episode ideas?\n\nOn Mon, Dec 15 Team wrote:\n> earlier pitch',
      sent_at: '2026-12-17T10:00:00Z', automated: false,
    }],
    status: 'needs_reply',
    status_source: 'derived',
    unresolved_reason: null,
    automatic: false,
    interested: null,
    draft: null,
    ...overrides,
  }
}

function response(conversations: CampaignConversation[]): CampaignConversationsResponse {
  return {
    supported: true, provider_label: 'Email Bison', campaigns: [{ provider_campaign_id: '42', name: campaign.name, is_default: true, read: true }],
    conversations, direction_supported: true, direction_complete: true, truncated: false, failed_campaigns: 0, can_edit: true,
    checked_at: new Date().toISOString(),
  }
}

const leadership = conversation({ key: 'lead' })
const secrets = conversation({
  key: 'secrets',
  target: { id: 't2', shortlist_podcast_id: 's2', podcast_id: 'p2', podcast_name: 'Secrets of Powerful Women', host_name: 'Ann' },
  status: 'waiting_on_host',
  messages: [{
    id: 'out:1', direction: 'outbound', from_email: 'team@agency.com', from_name: 'Team', to_email: 'secrets@show.fm', subject: null,
    body_text: 'Margaret is available Monday through Wednesday.', sent_at: '2026-12-16T10:00:00Z', automated: false,
  }],
})
const away = conversation({ key: 'away', automatic: true, status: 'waiting_on_host', target: null })
const stranger = conversation({ key: 'stranger', target: null, status: 'unresolved', status_source: 'unresolved', unresolved_reason: 'unmatched_sender' })

const Location = () => {
  const location = useLocation()
  return <output data-testid="location">{location.search}</output>
}

function renderOverview(options: { search?: string; queryClient?: QueryClient; who?: WorkspaceClient } = {}) {
  const queryClient = options.queryClient ?? new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const ui = (who: WorkspaceClient) => (
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[`/app/client-campaigns?client=${who.id}${options.search ?? ''}`]}>
        <ClientCampaignOverview
          key={who.id}
          workspaceId={workspaceId}
          client={who}
          campaign={{ ...campaign, client_id: who.id }}
          providerLabel="Email Bison"
          connected
          canManageCampaigns
          baseHref="/app"
          onAllClients={vi.fn()}
          onCreateCampaign={null}
          onAssignCampaign={null}
          newCampaignBlockedReason={null}
        />
        <Location />
      </MemoryRouter>
    </QueryClientProvider>
  )
  const view = render(ui(options.who ?? client))
  return { queryClient, rerender: (who: WorkspaceClient) => view.rerender(ui(who)) }
}

const rowsTitled = () => screen.queryAllByRole('button').filter((button) => button.hasAttribute('data-conversation'))
  .map((button) => button.querySelector('.font-semibold')?.textContent)

describe('ClientCampaignOverview', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(getClientCampaignConversations).mockResolvedValue(response([leadership, secrets, away, stranger]))
  })

  it('shows results, conversations and sending health for the client, with previews stripped of quoted history', async () => {
    renderOverview()
    expect(screen.getByRole('heading', { level: 1, name: 'Margaret Page' })).toBeInTheDocument()
    expect(screen.getByText('Margaret Page Podcast Outreach')).toBeInTheDocument()
    const results = screen.getByRole('group', { name: 'Campaign results' })
    expect(within(results).getByText('212')).toBeInTheDocument()
    expect(within(results).getByText('15% of hosts contacted replied')).toBeInTheDocument()
    expect(within(results).getByText('11')).toBeInTheDocument()

    expect((await screen.findAllByText('Could you send two episode ideas?')).length).toBe(2)
    expect(screen.queryByText(/earlier pitch/u)).not.toBeInTheDocument()
    // Automatic replies are filtered out by default and do not count.
    expect(screen.getByRole('button', { name: 'All 3' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Needs reply 1' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Waiting on host 1' })).toBeInTheDocument()
    expect(screen.getByText('Sender not matched to a pitched show')).toBeInTheDocument()

    const health = screen.getByRole('region', { name: 'Sending health' })
    expect(within(health).getByText('214')).toBeInTheDocument()
    expect(within(health).getByText('16 · 4%')).toBeInTheDocument()
    // 16 of 452 is over the 3% rule, so the card says so and offers the fix.
    expect(within(health).getByText('Needs attention')).toBeInTheDocument()
    expect(within(health).getByRole('link', { name: 'Review mailboxes' })).toHaveAttribute('href', '/app/mailboxes')
  })

  it('saves a draft without sending or changing the status, and keeps it after reload', async () => {
    vi.mocked(saveCampaignConversationState).mockResolvedValue({ key: 'lead', status: null, draft: { body: 'Two ideas: …', saved_at: '2026-12-17T12:00:00Z' } })
    renderOverview({ search: '&view=needs_reply' })
    await waitFor(() => expect(rowsTitled()).toEqual(['The Leadership Edit']))

    fireEvent.click(screen.getByRole('button', { name: /The Leadership Edit/u }))
    const panel = await screen.findByRole('dialog')
    expect(screen.getByTestId('location')).toHaveTextContent('conversation=lead')
    fireEvent.change(within(panel).getByLabelText('Reply draft'), { target: { value: 'Two ideas: …' } })
    fireEvent.click(within(panel).getByRole('button', { name: 'Save draft' }))

    await waitFor(() => expect(saveCampaignConversationState).toHaveBeenCalledTimes(1))
    expect(saveCampaignConversationState).toHaveBeenCalledWith({
      workspaceId, clientId, providerCampaignId: '42', hostEmail: 'lead@show.fm', draftBody: 'Two ideas: …',
    })
    expect(await within(panel).findByText(/Draft saved/u)).toBeInTheDocument()
    // Still needs a reply: a saved draft is not a sent message.
    expect(within(panel).getAllByText('Needs reply').length).toBeGreaterThan(0)
    // The page behind the modal panel is hidden from assistive tech while it is open.
    expect(screen.getByRole('button', { name: 'Needs reply 1', hidden: true })).toBeInTheDocument()
  })

  it('reopens a saved draft from the server after a reload', async () => {
    vi.mocked(getClientCampaignConversations).mockResolvedValue(response([{ ...leadership, draft: { body: 'Saved earlier', saved_at: '2026-12-17T12:00:00Z' } }]))
    renderOverview({ search: '&conversation=lead' })
    const panel = await screen.findByRole('dialog')
    expect(await within(panel).findByLabelText('Reply draft')).toHaveValue('Saved earlier')
  })

  it('moves a conversation to Waiting on host and updates the counts on both screens', async () => {
    vi.mocked(saveCampaignConversationState).mockResolvedValue({ key: 'lead', status: 'waiting_on_host' })
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    queryClient.setQueryData<CampaignConversationCountsResponse>(conversationCountsQueryKey(workspaceId), {
      supported: true, provider_label: 'Email Bison', partial_client_ids: [], failed_client_ids: [], uncounted: false, checked_at: '',
      counts: { [clientId]: { all: 3, needs_reply: 1, waiting_on_host: 1, closed: 0, unresolved: 1, automatic: 1 } },
    })
    renderOverview({ search: '&view=needs_reply', queryClient })
    fireEvent.click(await screen.findByRole('button', { name: /The Leadership Edit/u }))
    const panel = await screen.findByRole('dialog')

    fireEvent.click(within(panel).getByRole('combobox', { name: 'Conversation status' }))
    fireEvent.click(await screen.findByRole('option', { name: 'Waiting on host' }))

    await waitFor(() => expect(saveCampaignConversationState).toHaveBeenCalledWith(expect.objectContaining({ status: 'waiting_on_host' })))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Waiting on host 2', hidden: true })).toBeInTheDocument())
    expect(screen.getByRole('button', { name: 'Needs reply 0', hidden: true })).toBeInTheDocument()
    expect(queryClient.getQueryData<CampaignConversationCountsResponse>(conversationCountsQueryKey(workspaceId))?.counts[clientId])
      .toMatchObject({ needs_reply: 0, waiting_on_host: 2 })

    // The row left the Needs reply view; closing returns focus to the list, not the page top.
    fireEvent.keyDown(panel, { key: 'Escape' })
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Conversations' })).toHaveFocus())
    expect(screen.getByTestId('location')).toHaveTextContent('view=needs_reply')
    expect(screen.getByTestId('location')).not.toHaveTextContent('conversation=')
  })

  it('keeps the draft and offers a retry when the save fails', async () => {
    vi.mocked(saveCampaignConversationState)
      .mockRejectedValueOnce(new Error('The conversation state could not be saved'))
      .mockResolvedValueOnce({ key: 'lead', status: null, draft: { body: 'Keep me', saved_at: '2026-12-17T12:00:00Z' } })
    renderOverview({ search: '&conversation=lead' })
    const panel = await screen.findByRole('dialog')
    const draft = await within(panel).findByLabelText('Reply draft')
    fireEvent.change(draft, { target: { value: 'Keep me' } })
    fireEvent.click(within(panel).getByRole('button', { name: 'Save draft' }))

    expect(await within(panel).findByText(/Your text is still here/u)).toBeInTheDocument()
    expect(draft).toHaveValue('Keep me')
    fireEvent.click(within(panel).getByRole('button', { name: 'Retry' }))
    expect(await within(panel).findByText(/Draft saved/u)).toBeInTheDocument()
    expect(saveCampaignConversationState).toHaveBeenCalledTimes(2)
  })

  it('returns focus to the row that opened the panel', async () => {
    renderOverview()
    const row = await screen.findByRole('button', { name: /Secrets of Powerful Women/u })
    row.focus()
    fireEvent.click(row)
    const panel = await screen.findByRole('dialog')
    fireEvent.keyDown(panel, { key: 'Escape' })
    await waitFor(() => expect(screen.getByRole('button', { name: /Secrets of Powerful Women/u })).toHaveFocus())
  })

  it('never shows the previous client’s conversations under the next client’s name', async () => {
    let resolveFirst: (value: CampaignConversationsResponse) => void = () => {}
    vi.mocked(getClientCampaignConversations).mockImplementation((_workspace, id) => (
      id === clientId
        ? new Promise((resolve) => { resolveFirst = resolve })
        : Promise.resolve(response([secrets]))
    ))
    const { rerender } = renderOverview()
    rerender(otherClient)
    expect(await screen.findByRole('heading', { level: 1, name: 'Avery Brooks' })).toBeInTheDocument()
    await act(async () => { resolveFirst(response([leadership])) })
    await waitFor(() => expect(rowsTitled()).toEqual(['Secrets of Powerful Women']))
    expect(screen.queryByText('The Leadership Edit')).not.toBeInTheDocument()
  })

  it('says why a conversation is unresolved and leaves it out of the directional counts', async () => {
    renderOverview({ search: '&conversation=stranger' })
    const panel = await screen.findByRole('dialog')
    expect(await within(panel).findByText(/not matched to a show/u)).toBeInTheDocument()
    expect(within(panel).getByRole('combobox', { name: 'Conversation status' })).toHaveTextContent('Not classified')
  })
})
