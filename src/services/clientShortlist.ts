import type { PitchRecipient } from '@/lib/pitchRecipients'
import { supabase } from '@/lib/supabase'
import { toFunctionError } from '@/lib/functionErrors'
import { decodeFeedText } from '@/lib/feedText'
import type { HostRelationshipManualStage } from '@/services/hostRelationships'

export type ClientShortlistVisibility = 'visible' | 'archived'
export type ClientShortlistFeedbackStatus = 'approved' | 'rejected' | null
export type ClientShortlistResearchStageId = 'podcast_profile' | 'host_profile' | 'recent_episodes' | 'guest_patterns' | 'guest_fit' | 'pitch_angles'
export type ClientShortlistResearchStatus = 'queued' | 'running' | 'completed' | 'failed' | 'blocked'
export type ClientShortlistEmailUnlockStageId = 'identify_contact' | 'find_email' | 'verify_email'
export type ClientShortlistEmailUnlockStatus = 'queued' | 'running' | 'unlocked' | 'not_found' | 'failed'

export interface ClientShortlistResearchProgress {
  status: ClientShortlistResearchStatus
  current_stage: ClientShortlistResearchStageId | null
  completed_stages: ClientShortlistResearchStageId[]
  message?: string | null
  started_at?: string | null
  updated_at?: string | null
  /** Set when status is 'blocked': the stage that stopped, and the field ids it lacked. */
  blocked_stage?: string | null
  missing_fields?: string[] | null
  /** Required podcast fields the operator chose to run without. */
  skipped_fields?: string[] | null
}

export interface ClientShortlistEmailUnlock {
  status: ClientShortlistEmailUnlockStatus
  current_stage: ClientShortlistEmailUnlockStageId | null
  completed_stages: ClientShortlistEmailUnlockStageId[]
  email?: string | null
  host_name?: string | null
  message?: string | null
  started_at?: string | null
  updated_at?: string | null
  unlocked_at?: string | null
  verified_at?: string | null
  linkedin_url?: string | null
  scope?: 'global' | null
  credit_cost?: number | null
  /** Verified more than 90 days ago and not re-checked — send at your own risk. */
  stale?: boolean
  /** The stored address was re-checked on this request and still verifies. */
  revalidated?: boolean
}

export interface ClientShortlistCategory {
  category_id: string
  category_name: string
}

export interface ClientShortlistPodcastInput {
  podcast_id: string
  podscan_podcast_id?: string
  podcast_name: string
  podcast_description?: string | null
  podcast_image_url?: string | null
  podcast_url?: string | null
  publisher_name?: string | null
  itunes_rating?: number | null
  episode_count?: number | null
  audience_size?: number | null
  last_posted_at?: string | null
  podcast_categories?: ClientShortlistCategory[] | null
  language?: string | null
  region?: string | null
  podcast_email?: string | null
  rss_feed?: string | null
  compatibility_score?: number | null
  compatibility_reasoning?: string | null
}

export interface ClientShortlistEpisodePerson {
  name: string
  company: string | null
  role: string | null
}

export interface ClientShortlistEpisode {
  title: string
  description: string | null
  posted_at: string | null
  episode_id?: string | null
  url?: string | null
  audio_url?: string | null
  image_url?: string | null
  duration_seconds?: number | null
  word_count?: number | null
  has_guests?: boolean
  hosts?: ClientShortlistEpisodePerson[]
  guests?: ClientShortlistEpisodePerson[]
  summary?: string | null
  keywords?: string[]
  topics?: string[]
}

/**
 * What this workspace already means to a host. `booked`, `replied`, and
 * `declined` and `in_conversation` change the opening; `suppressed` blocks
 * preparation. Curated context can exist even while the derived state is `none`.
 */
export interface ClientShortlistAgencyRelationship {
  /** Canonical Podscan show identifier used for workspace-wide dedupe. */
  podcast_id: string
  state: 'none' | 'pitched' | 'replied' | 'declined' | 'booked' | 'in_conversation' | 'suppressed'
  touch_count: number
  last_contacted_at: string | null
  last_client_name: string | null
  booked_client_name: string | null
  booked_at: string | null
  booked_episode_url: string | null
  replied_client_name: string | null
  contact_email: string | null
  same_contact_other_show: boolean
  manual_stage: HostRelationshipManualStage | null
  summary: string | null
  cooldown?: ClientShortlistOutreachCooldown | null
}

/**
 * A quiet window this host is still inside, computed server-side so the app and
 * the pitch prompt describe the same policy. Present only while the window is
 * open; a served window is absent rather than zeroed.
 */
export interface ClientShortlistOutreachCooldown {
  window_days: number
  days_since_contact: number
  days_remaining: number
  resumes_on: string
}

export interface ClientShortlistPodcast extends ClientShortlistPodcastInput {
  id: string
  client_id: string
  podcast_description: string | null
  podcast_image_url: string | null
  podcast_url: string | null
  publisher_name: string | null
  itunes_rating: number | null
  episode_count: number | null
  audience_size: number | null
  last_posted_at: string | null
  podcast_categories: ClientShortlistCategory[] | null
  recent_episodes?: ClientShortlistEpisode[] | null
  episodes_fetched_at?: string | null
  host_name?: string | null
  ai_clean_description: string | null
  ai_fit_reasons: string[] | null
  ai_pitch_angles: Array<{ title: string; description: string }> | null
  ai_analyzed_at: string | null
  research_progress?: ClientShortlistResearchProgress | null
  email_unlock?: ClientShortlistEmailUnlock | null
  visibility: ClientShortlistVisibility
  display_order: number
  is_featured: boolean
  featured_order: number | null
  operator_notes: string | null
  archived_at: string | null
  feedback_status: ClientShortlistFeedbackStatus
  feedback_notes: string | null
  feedback_updated_at: string | null
  prior_outreach_at?: string | null
  agency_relationship?: ClientShortlistAgencyRelationship | null
  /**
   * Who the pitch goes to, chosen in Step 1: one To, the rest CC'd. Null on a
   * pitch from before recipients existed — its campaign target's single
   * contact_email is then the To.
   */
  pitch_recipients?: PitchRecipient[] | null
  /** Addresses for this show that a send proved dead, across the platform. */
  bounced_emails?: string[]
  /** 1-10 fit against the client's bio, guest brief and intake. Operator-only. */
  fit_score?: number | null
  fit_reasoning?: string | null
  fit_concerns?: string[] | null
  /** 'estimate' is the keyword fallback, not an AI judgement. */
  fit_source?: ClientShortlistFitSource | null
  fit_scored_at?: string | null
  /** The profile fingerprint the score was made against; null when unknown. */
  fit_profile_hash?: string | null
  created_at: string
  updated_at: string
}

export type ClientShortlistFitSource = 'ai' | 'estimate'

/** The client profile a fit score is judged against, as it stands now. */
export interface ClientShortlistFitProfile {
  hash: string
  /** False when the client has no bio, guest brief or intake to score against. */
  ready: boolean
}

export interface ClientShortlistCatalogPodcast extends ClientShortlistPodcastInput {
  podcast_description: string | null
  podcast_image_url: string | null
  podcast_url: string | null
  publisher_name: string | null
  itunes_rating: number | null
  episode_count: number | null
  audience_size: number | null
  last_posted_at: string | null
  podcast_categories: ClientShortlistCategory[] | null
  language: string | null
  region: string | null
  podcast_email: string | null
  rss_feed: string | null
  already_added: boolean
  existing_visibility: ClientShortlistVisibility | null
}

export interface ClientShortlistResponse {
  client: { id: string; name: string }
  podcasts: ClientShortlistPodcast[]
  /** Absent from older responses; null when the profile could not be read. */
  fit_profile?: ClientShortlistFitProfile | null
}

export interface ClientShortlistAddResult {
  added: number
  skipped: number
  podcast_ids: string[]
}

/** Actions that only read, so their fallback must not claim a save failed. */
const READ_ACTIONS = new Set(['list', 'catalog-search', 'prompt-preview', 'research-inspect', 'autopilot-get'])

async function invokeClientShortlist<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke('workspace-client-shortlist', { body })
  if (error) {
    const fallback = READ_ACTIONS.has(String(body.action))
      ? 'The client podcast list could not be loaded.'
      : 'The client podcast list could not be updated.'
    throw await toFunctionError(error, fallback)
  }
  return data as T
}

/** Feed text arrives entity-encoded; every read of a podcast decodes it the same way. */
function decodeShortlistPodcast<T extends Pick<ClientShortlistPodcast, 'podcast_name' | 'podcast_description'>>(podcast: T): T {
  return {
    ...podcast,
    podcast_name: typeof podcast.podcast_name === 'string' ? decodeFeedText(podcast.podcast_name) : podcast.podcast_name,
    podcast_description: podcast.podcast_description
      ? decodeFeedText(podcast.podcast_description)
      : podcast.podcast_description,
  }
}

/** The real value of every registry field for one podcast, for the editor. */
export interface PromptPreviewField {
  value: string | null
  truncated: boolean
}

export interface PromptPreview {
  fields: Record<string, PromptPreviewField>
  /** Set when the stored transcript is not from the latest episode. */
  transcript_episode_title: string | null
  researched: boolean
}

/**
 * Built server-side by the same function the run uses, so the editor cannot
 * show a value the run would not send. Reads stored data only — no Podscan
 * call, no model call, no credit.
 */
export async function getPromptPreview(
  workspaceId: string,
  clientId: string,
  shortlistPodcastId: string,
): Promise<PromptPreview> {
  const data = await invokeClientShortlist<PromptPreview>({
    action: 'prompt-preview',
    workspace_id: workspaceId,
    client_id: clientId,
    shortlist_podcast_id: shortlistPodcastId,
  })
  return {
    fields: data?.fields ?? {},
    transcript_episode_title: data?.transcript_episode_title ?? null,
    researched: data?.researched === true,
  }
}

export async function getClientShortlist(
  workspaceId: string,
  clientId: string,
): Promise<ClientShortlistResponse> {
  const data = await invokeClientShortlist<ClientShortlistResponse>({
    action: 'list',
    workspace_id: workspaceId,
    client_id: clientId,
  })
  data.podcasts = (data.podcasts || []).map(decodeShortlistPodcast)
  data.fit_profile = data.fit_profile ?? null
  return data
}

/** Shortlist rows one scoring request may carry; the server charges per request. */
export const FIT_SCORE_BATCH_SIZE = 20

export interface ClientShortlistFitScoreResult {
  saved: number
  estimated: number
  refunded: boolean
}

/**
 * Scores up to 20 shortlist rows against the client's bio, guest brief and
 * intake answers, and saves the result on each row. One credit per request
 * on the platform key; free on the workspace's own Anthropic key.
 */
export async function scoreClientShortlistFit(
  workspaceId: string,
  clientId: string,
  shortlistPodcastIds: string[],
): Promise<ClientShortlistFitScoreResult> {
  const { data, error } = await supabase.functions.invoke('score-podcast-compatibility', {
    body: { workspaceId, clientId, shortlistPodcastIds },
  })
  if (error) throw await toFunctionError(error, 'The shortlist could not be scored.')
  return {
    saved: Number(data?.saved) || 0,
    estimated: Number(data?.deterministic_count) || 0,
    refunded: data?.refunded === true,
  }
}

export async function searchClientPodcastCatalog(
  workspaceId: string,
  clientId: string,
  query: string,
): Promise<ClientShortlistCatalogPodcast[]> {
  const data = await invokeClientShortlist<{ podcasts: ClientShortlistCatalogPodcast[] }>({
    action: 'catalog-search',
    workspace_id: workspaceId,
    client_id: clientId,
    query,
  })
  return data.podcasts || []
}

// The exact keys the add endpoint accepts. Catalog search answers with two
// extras — already_added and existing_visibility — and the endpoint rejects any
// key it did not ask for, so passing a search result straight back failed the
// whole batch. TypeScript cannot catch it: the catalog type extends this one,
// and excess-property checking does not apply to values passed in an array.
const SHORTLIST_INPUT_KEYS = [
  'podcast_id',
  'podscan_podcast_id',
  'podcast_name',
  'podcast_description',
  'podcast_image_url',
  'podcast_url',
  'publisher_name',
  'itunes_rating',
  'episode_count',
  'audience_size',
  'last_posted_at',
  'podcast_categories',
  'language',
  'region',
  'podcast_email',
  'rss_feed',
  'compatibility_score',
  'compatibility_reasoning',
] as const

// Link fields the endpoint accepts only as http(s) URLs. Podscan sends some
// as a bare domain ("simplecast.com"); one of those used to fail the whole
// batch, so a bare domain gains https:// and anything else is left out.
const SHORTLIST_URL_KEYS = new Set<string>(['podcast_url', 'podcast_image_url', 'rss_feed'])
const BARE_DOMAIN = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)*\.[a-z]{2,}(?:[/?#]\S*)?$/iu

export function shortlistHttpUrl(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  if (!trimmed) return null
  const candidate = /^https?:\/\//iu.test(trimmed) ? trimmed : BARE_DOMAIN.test(trimmed) ? `https://${trimmed}` : null
  if (!candidate) return null
  try {
    const parsed = new URL(candidate)
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? parsed.toString() : null
  } catch {
    return null
  }
}

function shortlistInput(podcast: ClientShortlistPodcastInput): ClientShortlistPodcastInput {
  const source = podcast as unknown as Record<string, unknown>
  const trimmed: Record<string, unknown> = {}
  for (const key of SHORTLIST_INPUT_KEYS) {
    if (source[key] === undefined) continue
    trimmed[key] = SHORTLIST_URL_KEYS.has(key) && source[key] !== null ? shortlistHttpUrl(source[key]) : source[key]
  }
  return trimmed as unknown as ClientShortlistPodcastInput
}

export async function addClientShortlistPodcasts(
  workspaceId: string,
  clientId: string,
  podcasts: ClientShortlistPodcastInput[],
): Promise<ClientShortlistAddResult> {
  const combined: ClientShortlistAddResult = { added: 0, skipped: 0, podcast_ids: [] }
  for (let offset = 0; offset < podcasts.length; offset += 50) {
    const result = await invokeClientShortlist<ClientShortlistAddResult>({
      action: 'add',
      workspace_id: workspaceId,
      client_id: clientId,
      podcasts: podcasts.slice(offset, offset + 50).map(shortlistInput),
    })
    combined.added += result.added
    combined.skipped += result.skipped
    combined.podcast_ids.push(...result.podcast_ids)
  }
  return combined
}

export async function updateClientShortlistPodcast(
  workspaceId: string,
  clientId: string,
  podcastId: string,
  changes: {
    visibility?: ClientShortlistVisibility
    is_featured?: boolean
    operator_notes?: string | null
    feedback_status?: ClientShortlistFeedbackStatus
    podcast_url?: string
  },
  /**
   * The row as the caller already has it. The update action returns a
   * narrower projection than list (no relationship, email unlock or episodes),
   * so replacing a list row with it wholesale blanked those columns.
   */
  existing?: ClientShortlistPodcast,
): Promise<ClientShortlistPodcast> {
  const data = await invokeClientShortlist<{ podcast: ClientShortlistPodcast }>({
    action: 'update',
    workspace_id: workspaceId,
    client_id: clientId,
    podcast_id: podcastId,
    changes,
  })
  const decoded = decodeShortlistPodcast(data?.podcast ?? ({} as ClientShortlistPodcast))
  return existing ? { ...existing, ...decoded } : decoded
}

/** Shows one bulk decision request may carry. */
export const BULK_FEEDBACK_BATCH_SIZE = 200

/**
 * Approves or passes many shows at once, the way the single update does:
 * the decision is saved and any note the client left is kept.
 */
export async function setClientShortlistFeedbackBulk(
  workspaceId: string,
  clientId: string,
  podcastIds: string[],
  feedbackStatus: ClientShortlistFeedbackStatus,
): Promise<{ updated: number }> {
  const data = await invokeClientShortlist<{ updated: number }>({
    action: 'bulk-feedback',
    workspace_id: workspaceId,
    client_id: clientId,
    podcast_ids: podcastIds,
    feedback_status: feedbackStatus,
  })
  return { updated: Number(data?.updated) || 0 }
}

/** Hides shows from the client and keeps them for dedupe, as a single archive does. */
export async function archiveClientShortlistPodcasts(
  workspaceId: string,
  clientId: string,
  podcastIds: string[],
): Promise<{ archived: number }> {
  const data = await invokeClientShortlist<{ archived: number }>({
    action: 'bulk-archive',
    workspace_id: workspaceId,
    client_id: clientId,
    podcast_ids: podcastIds,
  })
  return { archived: Number(data?.archived) || 0 }
}

export type ShortlistDeleteKeptReason = 'in_campaign' | 'contacted' | 'research_running'

export interface ShortlistDeleteKept {
  podcast_id: string
  podcast_name: string
  reason: ShortlistDeleteKeptReason
}

/**
 * Removes shows for good, with their research and drafts. Shows that reached
 * a sending platform or a host, or are mid-research, are kept and listed.
 */
export async function deleteClientShortlistPodcasts(
  workspaceId: string,
  clientId: string,
  podcastIds: string[],
): Promise<{ deleted: number; kept: ShortlistDeleteKept[] }> {
  const data = await invokeClientShortlist<{ deleted: number; kept: ShortlistDeleteKept[] }>({
    action: 'bulk-delete',
    workspace_id: workspaceId,
    client_id: clientId,
    podcast_ids: podcastIds,
  })
  return { deleted: Number(data?.deleted) || 0, kept: Array.isArray(data?.kept) ? data.kept : [] }
}

export async function reorderClientShortlistFeatured(
  workspaceId: string,
  clientId: string,
  podcastIds: string[],
): Promise<void> {
  await invokeClientShortlist({
    action: 'reorder-featured',
    workspace_id: workspaceId,
    client_id: clientId,
    podcast_ids: podcastIds,
  })
}

/**
 * How many times a run may hand itself on before we stop asking.
 *
 * The run does one or two stages per invocation, so a whole run is two or three
 * calls. The cap is well above that and exists only so a backend that always
 * answered "come back" could not spin here forever.
 */
const RESEARCH_CONTINUE_LIMIT = 8

/**
 * Runs the research, continuing it as many times as the backend asks.
 *
 * An invocation is killed at about two minutes, and five sequential model calls
 * came to roughly that — so the run now stops itself between stages while it
 * still has time to answer, saves what it has, and asks to be called again. To
 * the caller that is still one operation: it resolves when the research is
 * finished, not when the first invocation returns.
 */
export async function runClientShortlistResearch(
  workspaceId: string,
  clientId: string,
  shortlistPodcastId: string,
  relationshipAcknowledged = false,
  onProgress?: (progress: ClientShortlistResearchProgress) => void,
  /** Required podcast fields to run without, for a show that does not have them. */
  skipMissingFields: string[] = [],
): Promise<ClientShortlistResearchProgress> {
  let progress: ClientShortlistResearchProgress | null = null
  // Proves to the backend that this call is the same run continuing, not a
  // second one starting. Without it every continuation is refused by the
  // run's own concurrency lock, because the hand-off it just made left the
  // record saying "running" a second earlier.
  let continueToken: string | null = null

  for (let attempt = 0; attempt < RESEARCH_CONTINUE_LIMIT; attempt += 1) {
    const { data, error } = await supabase.functions.invoke('workspace-client-shortlist', {
      body: {
        action: 'research-run',
        workspace_id: workspaceId,
        client_id: clientId,
        shortlist_podcast_id: shortlistPodcastId,
        ...(relationshipAcknowledged ? { relationship_acknowledged: true } : {}),
        ...(skipMissingFields.length > 0 ? { skip_missing_fields: skipMissingFields } : {}),
        ...(continueToken ? { continue_token: continueToken } : {}),
      },
    })
    if (error) throw await toFunctionError(error, 'The research run could not be started.')
    if (!data?.research_progress || typeof data.research_progress !== 'object') {
      throw new Error('The research response was invalid.')
    }
    progress = data.research_progress as ClientShortlistResearchProgress
    // Reported as it goes, so the steps tick over between invocations rather
    // than sitting still until the last one returns.
    onProgress?.(progress)
    if (data.continue_required !== true) return progress
    continueToken = typeof data.continue_token === 'string' ? data.continue_token : null
  }

  // Out of attempts with the backend still asking for more. Whatever finished
  // is saved, so this reads as an unfinished run rather than a failed one.
  throw new Error('The research run did not finish. Everything completed so far is saved — run it again to continue.')
}

/**
 * Saves Step 1's recipients for one pitch. The server re-derives each
 * address's source and status (a typed address cannot claim to be verified),
 * runs the MX check on addresses found by hand, and returns the list as stored.
 */
export async function saveClientShortlistRecipients(
  workspaceId: string,
  clientId: string,
  shortlistPodcastId: string,
  recipients: PitchRecipient[],
): Promise<PitchRecipient[]> {
  const data = await invokeClientShortlist<{ recipients?: PitchRecipient[] }>({
    action: 'recipients-save',
    workspace_id: workspaceId,
    client_id: clientId,
    shortlist_podcast_id: shortlistPodcastId,
    recipients: recipients.map((recipient) => ({
      email: recipient.email,
      source: recipient.source,
      sources: recipient.sources,
      role: recipient.role,
      ...(recipient.contact_role ? { contact_role: recipient.contact_role } : {}),
    })),
  })
  if (!Array.isArray(data?.recipients)) throw new Error('The recipients response was invalid.')
  return data.recipients
}

export async function runClientShortlistEmailSearch(
  workspaceId: string,
  clientId: string,
  shortlistPodcastId: string,
  relationshipAcknowledged = false,
): Promise<ClientShortlistEmailUnlock> {
  const { data, error } = await supabase.functions.invoke('workspace-client-shortlist', {
    body: {
      action: 'email-search-run',
      workspace_id: workspaceId,
      client_id: clientId,
      shortlist_podcast_id: shortlistPodcastId,
      ...(relationshipAcknowledged ? { relationship_acknowledged: true } : {}),
    },
  })
  if (error) throw await toFunctionError(error, 'The direct email search could not be started.')
  if (!data?.email_unlock || typeof data.email_unlock !== 'object') {
    throw new Error('The email search response was invalid.')
  }
  return data.email_unlock as ClientShortlistEmailUnlock
}

export interface ClientShortlistResearchDocument {
  podcast_research: string | null
  host_info: string | null
  guest_info: string | null
  find_topics: string | null
  episode_transcript_excerpt: string | null
  recent_guest_name: string | null
  episodes_used: Array<{ title: string; had_transcript: boolean }>
  generated_at: string | null
}

export async function getClientShortlistResearchDocument(
  workspaceId: string,
  clientId: string,
  shortlistPodcastId: string,
): Promise<ClientShortlistResearchDocument | null> {
  const data = await invokeClientShortlist<{ document: ClientShortlistResearchDocument | null }>({
    action: 'research-inspect',
    workspace_id: workspaceId,
    client_id: clientId,
    shortlist_podcast_id: shortlistPodcastId,
  })
  return data.document ?? null
}

export interface ClientShortlistEpisodeMetadata {
  episodes: ClientShortlistEpisode[]
  last_posted_at: string | null
  episodes_fetched_at: string | null
  /** A full transcript is saved for the newest episode. False from older function builds. */
  has_transcript?: boolean
  /** Which episode that transcript is from. */
  transcript_episode_title?: string | null
}

/**
 * Guarantees the stored episode capture for a shortlisted show exists,
 * fetching from Podscan only when it is missing or stale. Called by the
 * pitch dialog on open — never by an operator action.
 */
export async function ensureClientShortlistEpisodes(
  workspaceId: string,
  clientId: string,
  podcastId: string,
  relationshipAcknowledged = false,
): Promise<ClientShortlistEpisodeMetadata> {
  const data = await invokeClientShortlist<ClientShortlistEpisodeMetadata>({
    action: 'episodes-ensure',
    workspace_id: workspaceId,
    client_id: clientId,
    podcast_id: podcastId,
    ...(relationshipAcknowledged ? { relationship_acknowledged: true } : {}),
  })
  return {
    episodes: Array.isArray(data.episodes) ? data.episodes : [],
    last_posted_at: data.last_posted_at ?? null,
    episodes_fetched_at: data.episodes_fetched_at ?? null,
    has_transcript: data.has_transcript === true,
    transcript_episode_title: typeof data.transcript_episode_title === 'string' ? data.transcript_episode_title : null,
  }
}

export interface ClientShortlistEpisodeRefresh extends ClientShortlistEpisodeMetadata {
  /** False when the catalogue answered because this show was refreshed recently. */
  fetched: boolean
  /** Credits this workspace spent. Zero when the catalogue answered. */
  charged: number
  has_transcript: boolean
}

/**
 * Asks Podscan again for a show whose episode fields look thin, overriding the
 * monthly capture window.
 *
 * Operator-initiated, unlike ensureClientShortlistEpisodes. What it retrieves
 * lands in the global catalogue, so it is unlocked for every workspace; only
 * the request that actually reached Podscan is charged, which is why a second
 * operator on the same show within the hour pays nothing.
 */
export async function refreshClientShortlistEpisodes(
  workspaceId: string,
  clientId: string,
  podcastId: string,
  relationshipAcknowledged = false,
): Promise<ClientShortlistEpisodeRefresh> {
  const data = await invokeClientShortlist<ClientShortlistEpisodeRefresh>({
    action: 'episodes-refresh',
    workspace_id: workspaceId,
    client_id: clientId,
    podcast_id: podcastId,
    ...(relationshipAcknowledged ? { relationship_acknowledged: true } : {}),
  })
  return {
    fetched: data.fetched === true,
    charged: typeof data.charged === 'number' ? data.charged : 0,
    has_transcript: data.has_transcript === true,
    episodes: Array.isArray(data.episodes) ? data.episodes : [],
    last_posted_at: data.last_posted_at ?? null,
    episodes_fetched_at: data.episodes_fetched_at ?? null,
  }
}

export interface ClientAutopilotSettings {
  enabled: boolean
  max_weekly_adds: number
  min_score: number
  last_run_at: string | null
  last_run_added: number
  next_run_at: string | null
  /** Why the most recent run did not finish; null once a run succeeds. */
  last_run_error?: string | null
  last_run_error_at?: string | null
}

export async function getClientAutopilot(
  workspaceId: string,
  clientId: string,
): Promise<ClientAutopilotSettings | null> {
  const data = await invokeClientShortlist<{ autopilot: ClientAutopilotSettings | null }>({
    action: 'autopilot-get',
    workspace_id: workspaceId,
    client_id: clientId,
  })
  return data.autopilot
}

export async function setClientAutopilot(
  workspaceId: string,
  clientId: string,
  settings: { enabled: boolean; max_weekly_adds?: number; min_score?: number },
): Promise<ClientAutopilotSettings> {
  const data = await invokeClientShortlist<{ autopilot: ClientAutopilotSettings }>({
    action: 'autopilot-set',
    workspace_id: workspaceId,
    client_id: clientId,
    ...settings,
  })
  return data.autopilot
}

export interface ClientShortlistPitch {
  subject: string
  body: string
  follow_up_1_body?: string | null
  follow_up_2_body?: string | null
  /** Unresolved trust-layer flags — style breaches or unsupported claims the
   * revision pass could not fix. Shown to the operator, never hidden. */
  audit_flags?: string[]
  /** Prompt-chain revision that wrote this copy (reply-rate analytics). */
  chain_version?: string | null
  angle_index: number
}

export async function generateClientShortlistPitch(
  workspaceId: string,
  clientId: string,
  shortlistPodcastId: string,
  angleIndex: number,
  relationshipAcknowledged = false,
): Promise<ClientShortlistPitch> {
  const { data, error } = await supabase.functions.invoke('workspace-client-shortlist', {
    body: {
      action: 'pitch-generate',
      workspace_id: workspaceId,
      client_id: clientId,
      shortlist_podcast_id: shortlistPodcastId,
      angle_index: angleIndex,
      ...(relationshipAcknowledged ? { relationship_acknowledged: true } : {}),
    },
  })
  if (error) throw await toFunctionError(error, 'The pitch could not be written.')
  if (!data?.pitch || typeof data.pitch.body !== 'string') {
    throw new Error('The pitch response was invalid.')
  }
  return data.pitch as ClientShortlistPitch
}
