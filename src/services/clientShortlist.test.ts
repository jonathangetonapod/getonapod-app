import { beforeEach, describe, expect, it, vi } from 'vitest'
import { supabase } from '@/lib/supabase'
import {
  addClientShortlistPodcasts,
  shortlistHttpUrl,
  ensureClientShortlistEpisodes,
  generateClientShortlistPitch,
  getClientShortlist,
  getClientShortlistResearchDocument,
  refreshClientShortlistEpisodes,
  reorderClientShortlistFeatured,
  runClientShortlistEmailSearch,
  runClientShortlistResearch,
  saveClientShortlistRecipients,
  scoreClientShortlistFit,
  searchClientPodcastCatalog,
  archiveClientShortlistPodcasts,
  deleteClientShortlistPodcasts,
  setClientShortlistFeedbackBulk,
  updateClientShortlistPodcast,
} from '@/services/clientShortlist'

vi.mock('@/lib/supabase', () => ({
  supabase: { functions: { invoke: vi.fn() } },
}))

const invoke = vi.mocked(supabase.functions.invoke)
const workspaceId = '11111111-1111-4111-8111-111111111111'
const clientId = '22222222-2222-4222-8222-222222222222'

describe('clientShortlist service', () => {
  beforeEach(() => vi.clearAllMocks())

  it('scopes every list and catalog request to the workspace client', async () => {
    invoke
      .mockResolvedValueOnce({ data: { client: { id: clientId, name: 'Client' }, podcasts: [] }, error: null } as never)
      .mockResolvedValueOnce({ data: { podcasts: [] }, error: null } as never)

    await getClientShortlist(workspaceId, clientId)
    await searchClientPodcastCatalog(workspaceId, clientId, 'founder')

    expect(invoke).toHaveBeenNthCalledWith(1, 'workspace-client-shortlist', {
      body: { action: 'list', workspace_id: workspaceId, client_id: clientId },
    })
    expect(invoke).toHaveBeenNthCalledWith(2, 'workspace-client-shortlist', {
      body: { action: 'catalog-search', workspace_id: workspaceId, client_id: clientId, query: 'founder' },
    })
  })

  it('scores shortlist rows through the scoring function and maps the result', async () => {
    invoke.mockResolvedValueOnce({
      data: { scores: [], deterministic_count: 1, refunded: false, saved: 2, profile_hash: 'abc' },
      error: null,
    } as never)
    const rowIds = ['33333333-3333-4333-8333-333333333333', '44444444-4444-4444-8444-444444444444']

    await expect(scoreClientShortlistFit(workspaceId, clientId, rowIds))
      .resolves.toEqual({ saved: 2, estimated: 1, refunded: false })
    expect(invoke).toHaveBeenCalledWith('score-podcast-compatibility', {
      body: { workspaceId, clientId, shortlistPodcastIds: rowIds },
    })
  })

  it('sends one bulk decision for many shows', async () => {
    invoke.mockResolvedValueOnce({ data: { updated: 2, feedback_status: 'rejected' }, error: null } as never)
    await expect(setClientShortlistFeedbackBulk(workspaceId, clientId, ['a', 'b'], 'rejected')).resolves.toEqual({ updated: 2 })
    expect(invoke).toHaveBeenCalledWith('workspace-client-shortlist', {
      body: { action: 'bulk-feedback', workspace_id: workspaceId, client_id: clientId, podcast_ids: ['a', 'b'], feedback_status: 'rejected' },
    })
  })

  it('archives or permanently deletes many shows, and reports the ones a delete kept', async () => {
    invoke
      .mockResolvedValueOnce({ data: { archived: 2 }, error: null } as never)
      .mockResolvedValueOnce({ data: { deleted: 1, kept: [{ podcast_id: 'b', podcast_name: 'B', reason: 'in_campaign' }] }, error: null } as never)
    await expect(archiveClientShortlistPodcasts(workspaceId, clientId, ['a', 'b'])).resolves.toEqual({ archived: 2 })
    expect(invoke).toHaveBeenCalledWith('workspace-client-shortlist', {
      body: { action: 'bulk-archive', workspace_id: workspaceId, client_id: clientId, podcast_ids: ['a', 'b'] },
    })
    await expect(deleteClientShortlistPodcasts(workspaceId, clientId, ['a', 'b'])).resolves.toEqual({
      deleted: 1, kept: [{ podcast_id: 'b', podcast_name: 'B', reason: 'in_campaign' }],
    })
    expect(invoke).toHaveBeenLastCalledWith('workspace-client-shortlist', {
      body: { action: 'bulk-delete', workspace_id: workspaceId, client_id: clientId, podcast_ids: ['a', 'b'] },
    })
  })

  it('reads the current fit profile with the list, and tolerates its absence', async () => {
    invoke
      .mockResolvedValueOnce({ data: { client: { id: clientId, name: 'C' }, podcasts: [], fit_profile: { hash: 'h1', ready: true } }, error: null } as never)
      .mockResolvedValueOnce({ data: { client: { id: clientId, name: 'C' }, podcasts: [] }, error: null } as never)
    expect((await getClientShortlist(workspaceId, clientId)).fit_profile).toEqual({ hash: 'h1', ready: true })
    expect((await getClientShortlist(workspaceId, clientId)).fit_profile).toBeNull()
  })

  // Podscan sends some show links as a bare domain; one used to fail the whole add.
  it('sends link fields as http(s) URLs, or leaves them out', async () => {
    invoke.mockResolvedValueOnce({ data: { added: 1, skipped: 0, podcast_ids: ['podcast-one'] }, error: null } as never)
    await addClientShortlistPodcasts(workspaceId, clientId, [{
      podcast_id: 'podcast-one',
      podcast_name: 'Podcast One',
      podcast_url: 'www.channerconsulting.com/podcast',
      podcast_image_url: 'not a link',
      rss_feed: 'https://feeds.example.com/one.xml',
    }])
    const sent = (invoke.mock.calls[0][1] as { body: { podcasts: Array<Record<string, unknown>> } }).body.podcasts[0]
    expect(sent.podcast_url).toBe('https://www.channerconsulting.com/podcast')
    expect(sent.podcast_image_url).toBeNull()
    expect(sent.rss_feed).toBe('https://feeds.example.com/one.xml')
  })

  it('reads a link as an http(s) URL', () => {
    expect(shortlistHttpUrl('simplecast.com')).toBe('https://simplecast.com/')
    expect(shortlistHttpUrl(' http://show.fm/ep ')).toBe('http://show.fm/ep')
    expect(shortlistHttpUrl('mailto:a@b.com')).toBeNull()
    expect(shortlistHttpUrl('javascript:alert(1)')).toBeNull()
    expect(shortlistHttpUrl('')).toBeNull()
  })

  it('uses narrow add, update, and reorder actions', async () => {
    invoke
      .mockResolvedValueOnce({ data: { added: 1, skipped: 0, podcast_ids: ['podcast-one'] }, error: null } as never)
      .mockResolvedValueOnce({ data: { podcast: { podcast_id: 'podcast-one' } }, error: null } as never)
      .mockResolvedValueOnce({ data: { reordered: 1 }, error: null } as never)

    await addClientShortlistPodcasts(workspaceId, clientId, [{ podcast_id: 'podcast-one', podcast_name: 'Podcast One' }])
    await updateClientShortlistPodcast(workspaceId, clientId, 'podcast-one', { is_featured: true })
    await reorderClientShortlistFeatured(workspaceId, clientId, ['podcast-one'])

    expect(invoke.mock.calls.map((call) => (call[1] as { body: { action: string } }).body.action)).toEqual([
      'add',
      'update',
      'reorder-featured',
    ])
  })

  it('decodes the updated row and keeps the list-only fields the update omits', async () => {
    const existing = {
      id: 'podcast-one',
      podcast_name: 'Founders &amp; Friends',
      podcast_description: 'Old copy',
      is_featured: false,
      host_name: 'Sam',
      prior_outreach_at: '2026-07-01T00:00:00.000Z',
      email_unlock: { status: 'unlocked' },
      agency_relationship: { kind: 'prior' },
      recent_episodes: [{ title: 'Ep 1' }],
    } as never
    invoke.mockResolvedValueOnce({
      data: { podcast: { id: 'podcast-one', podcast_name: 'Founders &amp; Friends', podcast_description: 'New &amp; improved', is_featured: true } },
      error: null,
    } as never)

    const result = await updateClientShortlistPodcast(workspaceId, clientId, 'podcast-one', { is_featured: true }, existing)

    expect(result).toMatchObject({
      is_featured: true,
      podcast_name: 'Founders & Friends',
      podcast_description: 'New & improved',
      host_name: 'Sam',
      prior_outreach_at: '2026-07-01T00:00:00.000Z',
      email_unlock: { status: 'unlocked' },
      agency_relationship: { kind: 'prior' },
      recent_episodes: [{ title: 'Ep 1' }],
    })
  })

  it('still returns the decoded update alone when no prior row is supplied', async () => {
    invoke.mockResolvedValueOnce({
      data: { podcast: { id: 'podcast-one', podcast_name: 'A &amp; B', podcast_description: null, is_featured: true } },
      error: null,
    } as never)

    await expect(updateClientShortlistPodcast(workspaceId, clientId, 'podcast-one', { is_featured: true }))
      .resolves.toEqual({ id: 'podcast-one', podcast_name: 'A & B', podcast_description: null, is_featured: true })
  })

  it('describes a failed read as a load failure, not a save failure', async () => {
    invoke.mockResolvedValueOnce({ data: null, error: new Error('') } as never)
    await expect(getClientShortlist(workspaceId, clientId)).rejects.toThrow(/could not be loaded/)

    invoke.mockResolvedValueOnce({ data: null, error: new Error('') } as never)
    await expect(updateClientShortlistPodcast(workspaceId, clientId, 'podcast-one', { is_featured: true }))
      .rejects.toThrow(/could not be updated/)
  })

  it('starts a research run scoped to one shortlist podcast and returns progress', async () => {
    const progress = {
      status: 'completed',
      current_stage: null,
      completed_stages: ['podcast_profile', 'recent_episodes', 'host_profile', 'guest_patterns', 'guest_fit', 'pitch_angles'],
      started_at: '2026-07-25T00:00:00.000Z',
      updated_at: '2026-07-25T00:02:00.000Z',
    }
    invoke.mockResolvedValueOnce({ data: { research_progress: progress }, error: null } as never)

    const result = await runClientShortlistResearch(workspaceId, clientId, '33333333-3333-4333-8333-333333333333', true)

    expect(invoke).toHaveBeenCalledWith('workspace-client-shortlist', {
      body: {
        action: 'research-run',
        workspace_id: workspaceId,
        client_id: clientId,
        shortlist_podcast_id: '33333333-3333-4333-8333-333333333333',
        relationship_acknowledged: true,
      },
    })
    expect(result).toEqual(progress)
  })

  // An invocation is killed at about two minutes and five sequential model
  // calls came to roughly that, so the run stops itself between stages, saves
  // what it has and asks to be called again. To the caller that is still one
  // operation: it resolves when the research is finished, not when the first
  // invocation returns.
  it('keeps calling while the run asks to be continued', async () => {
    const running = (stage: string) => ({
      status: 'running', current_stage: stage,
      completed_stages: [], started_at: 'x', updated_at: 'y',
    })
    const done = { status: 'completed', current_stage: null, completed_stages: [], started_at: 'x', updated_at: 'z' }
    invoke
      .mockResolvedValueOnce({ data: { research_progress: running('host_profile'), continue_required: true, continue_token: 'tok-1' }, error: null } as never)
      .mockResolvedValueOnce({ data: { research_progress: running('guest_fit'), continue_required: true, continue_token: 'tok-2' }, error: null } as never)
      .mockResolvedValueOnce({ data: { research_progress: done }, error: null } as never)

    const seen: string[] = []
    const result = await runClientShortlistResearch(
      workspaceId, clientId, '33333333-3333-4333-8333-333333333333', false,
      (progress) => seen.push(String(progress.status)),
    )

    expect(invoke).toHaveBeenCalledTimes(3)
    expect(result).toEqual(done)
    // Reported as it goes, so the steps tick over between invocations.
    expect(seen).toEqual(['running', 'running', 'completed'])
    // The token proves each call is the same run continuing. Without it the
    // run's own concurrency lock refuses every continuation as a duplicate,
    // and the run only advances when a human re-runs it after the lock ages
    // out — which is what was happening in production.
    expect(invoke.mock.calls[0][1]?.body).not.toHaveProperty('continue_token')
    expect(invoke.mock.calls[1][1]?.body).toMatchObject({ continue_token: 'tok-1' })
    expect(invoke.mock.calls[2][1]?.body).toMatchObject({ continue_token: 'tok-2' })
  })

  it('names the required fields to run without', async () => {
    invoke.mockResolvedValueOnce({ data: { research_progress: { status: 'completed' } }, error: null } as never)
    await runClientShortlistResearch(workspaceId, clientId, '33333333-3333-4333-8333-333333333333', false, undefined, ['podcast_url'])
    expect(invoke.mock.calls[0][1]?.body).toMatchObject({ skip_missing_fields: ['podcast_url'] })
  })

  it('returns after one call when the run finished in it', async () => {
    invoke.mockResolvedValueOnce({
      data: { research_progress: { status: 'completed', current_stage: null, completed_stages: [], started_at: 'x', updated_at: 'z' } },
      error: null,
    } as never)

    await runClientShortlistResearch(workspaceId, clientId, '33333333-3333-4333-8333-333333333333')

    expect(invoke).toHaveBeenCalledTimes(1)
  })

  // A backend that always answered "come back" must not spin here forever.
  // Everything finished is saved, so this is an unfinished run, not a failed one.
  it('gives up rather than looping when the run never finishes', async () => {
    invoke.mockResolvedValue({
      data: { research_progress: { status: 'running', current_stage: 'guest_fit', completed_stages: [], started_at: 'x', updated_at: 'y' }, continue_required: true },
      error: null,
    } as never)

    await expect(runClientShortlistResearch(workspaceId, clientId, '33333333-3333-4333-8333-333333333333'))
      .rejects.toThrow(/did not finish/i)
    expect(invoke).toHaveBeenCalledTimes(8)
  })

  it('ensures stored episode metadata for one shortlisted show', async () => {
    invoke.mockResolvedValueOnce({
      data: {
        episodes: [{ title: 'Episode one', description: 'About storage tech', posted_at: '2026-07-20T00:00:00.000Z' }],
        last_posted_at: '2026-07-20T00:00:00.000Z',
        episodes_fetched_at: '2026-07-26T00:00:00.000Z',
      },
      error: null,
    } as never)

    const result = await ensureClientShortlistEpisodes(workspaceId, clientId, 'podcast-one', true)

    expect(invoke).toHaveBeenCalledWith('workspace-client-shortlist', {
      body: {
        action: 'episodes-ensure',
        workspace_id: workspaceId,
        client_id: clientId,
        podcast_id: 'podcast-one',
        relationship_acknowledged: true,
      },
    })
    expect(result).toEqual({
      episodes: [{ title: 'Episode one', description: 'About storage tech', posted_at: '2026-07-20T00:00:00.000Z' }],
      last_posted_at: '2026-07-20T00:00:00.000Z',
      episodes_fetched_at: '2026-07-26T00:00:00.000Z',
      has_transcript: false,
      transcript_episode_title: null,
    })
  })

  it('forwards an explicit relationship acknowledgement to contact and pitch actions', async () => {
    invoke
      .mockResolvedValueOnce({
        data: { email_unlock: { status: 'unlocked', current_stage: null, completed_stages: [], email: 'host@example.com' } },
        error: null,
      } as never)
      .mockResolvedValueOnce({
        data: { pitch: { subject: 'Warm follow-on', body: 'Good to be back in touch.', angle_index: 0 } },
        error: null,
      } as never)

    await runClientShortlistEmailSearch(workspaceId, clientId, '33333333-3333-4333-8333-333333333333', true)
    await generateClientShortlistPitch(workspaceId, clientId, '33333333-3333-4333-8333-333333333333', 0, true)

    expect(invoke).toHaveBeenNthCalledWith(1, 'workspace-client-shortlist', {
      body: {
        action: 'email-search-run',
        workspace_id: workspaceId,
        client_id: clientId,
        shortlist_podcast_id: '33333333-3333-4333-8333-333333333333',
        relationship_acknowledged: true,
      },
    })
    expect(invoke).toHaveBeenNthCalledWith(2, 'workspace-client-shortlist', {
      body: {
        action: 'pitch-generate',
        workspace_id: workspaceId,
        client_id: clientId,
        shortlist_podcast_id: '33333333-3333-4333-8333-333333333333',
        angle_index: 0,
        relationship_acknowledged: true,
      },
    })
  })

  it('loads the stored research document for one shortlist podcast', async () => {
    const document = {
      podcast_research: 'Research report',
      host_info: 'Host report',
      guest_info: null,
      find_topics: 'Topic proposal',
      episode_transcript_excerpt: 'Welcome back to the show…',
      recent_guest_name: 'Jamie Rivera',
      episodes_used: [{ title: 'Episode one', had_transcript: true }],
      generated_at: '2026-07-26T00:00:00.000Z',
    }
    invoke.mockResolvedValueOnce({ data: { document }, error: null } as never)

    const result = await getClientShortlistResearchDocument(workspaceId, clientId, '33333333-3333-4333-8333-333333333333')

    expect(invoke).toHaveBeenCalledWith('workspace-client-shortlist', {
      body: {
        action: 'research-inspect',
        workspace_id: workspaceId,
        client_id: clientId,
        shortlist_podcast_id: '33333333-3333-4333-8333-333333333333',
      },
    })
    expect(result).toEqual(document)
  })

  it('chunks large weekly additions and combines dedupe totals', async () => {
    invoke
      .mockResolvedValueOnce({ data: { added: 50, skipped: 0, podcast_ids: Array.from({ length: 50 }, (_, index) => `podcast-${index}`) }, error: null } as never)
      .mockResolvedValueOnce({ data: { added: 0, skipped: 1, podcast_ids: [] }, error: null } as never)
    const podcasts = Array.from({ length: 51 }, (_, index) => ({
      podcast_id: `podcast-${index}`,
      podcast_name: `Podcast ${index}`,
    }))

    const result = await addClientShortlistPodcasts(workspaceId, clientId, podcasts)

    expect(invoke).toHaveBeenCalledTimes(2)
    expect((invoke.mock.calls[0][1] as { body: { podcasts: unknown[] } }).body.podcasts).toHaveLength(50)
    expect((invoke.mock.calls[1][1] as { body: { podcasts: unknown[] } }).body.podcasts).toHaveLength(1)
    expect(result).toMatchObject({ added: 50, skipped: 1 })
  })
})

describe('saveClientShortlistRecipients', () => {
  beforeEach(() => vi.clearAllMocks())

  it('sends only the fields the server may judge, and returns what it stored', async () => {
    const stored = [{ email: 'jane@show.fm', source: 'verified', sources: ['verified'], status: 'verified', role: 'to', contact_role: 'host' }]
    invoke.mockResolvedValueOnce({ data: { recipients: stored }, error: null } as never)

    const result = await saveClientShortlistRecipients(workspaceId, clientId, '33333333-3333-4333-8333-333333333333', [
      // A status and an MX result the browser holds are not sent: the server derives both.
      { email: 'jane@show.fm', source: 'verified', sources: ['verified'], status: 'verified', role: 'to', contact_role: 'host', mx: 'ok' },
    ])

    expect(invoke).toHaveBeenCalledWith('workspace-client-shortlist', {
      body: {
        action: 'recipients-save',
        workspace_id: workspaceId,
        client_id: clientId,
        shortlist_podcast_id: '33333333-3333-4333-8333-333333333333',
        recipients: [
          { email: 'jane@show.fm', source: 'verified', sources: ['verified'], role: 'to', contact_role: 'host' },
        ],
      },
    })
    expect(result).toEqual(stored)
  })

  it('refuses a response without a list rather than wiping the screen', async () => {
    invoke.mockResolvedValueOnce({ data: {}, error: null } as never)
    await expect(saveClientShortlistRecipients(workspaceId, clientId, '33333333-3333-4333-8333-333333333333', []))
      .rejects.toThrow('The recipients response was invalid.')
  })
})

describe('refreshClientShortlistEpisodes', () => {
  beforeEach(() => vi.clearAllMocks())

  it('asks the episodes-refresh action for this podcast', async () => {
    invoke.mockResolvedValue({
      data: {
        fetched: true,
        charged: 1,
        has_transcript: true,
        episodes: [{ title: 'Ep 1' }],
        last_posted_at: '2026-07-01',
        episodes_fetched_at: '2026-07-30T10:00:00Z',
      },
      error: null,
    } as never)

    const result = await refreshClientShortlistEpisodes(workspaceId, clientId, 'pod-abc')

    expect(invoke).toHaveBeenCalledWith('workspace-client-shortlist', {
      body: {
        action: 'episodes-refresh',
        workspace_id: workspaceId,
        client_id: clientId,
        podcast_id: 'pod-abc',
      },
    })
    expect(result.fetched).toBe(true)
    expect(result.charged).toBe(1)
    expect(result.has_transcript).toBe(true)
  })

  // The catalogue answering is the free path; the caller has to be able to
  // tell the operator no credit was spent.
  it('reports a catalogue answer as unfetched and uncharged', async () => {
    invoke.mockResolvedValue({
      data: { fetched: false, charged: 0, episodes: [], last_posted_at: null, episodes_fetched_at: null },
      error: null,
    } as never)

    const result = await refreshClientShortlistEpisodes(workspaceId, clientId, 'pod-abc')
    expect(result.fetched).toBe(false)
    expect(result.charged).toBe(0)
    expect(result.episodes).toEqual([])
  })
})
