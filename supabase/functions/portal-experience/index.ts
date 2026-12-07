import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'

import { hashPortalSessionToken } from '../_shared/portalSecurity.ts'
import {
  createAdminClient,
  errorResponse,
  HttpError,
  jsonResponse,
  optionsResponse,
  parseJsonObject,
  requireOnlyKeys,
  requirePlatformAdmin,
  requireUuid,
} from '../_shared/workspaceAuth.ts'
import { ensureWorkspaceOriginAllowed } from '../_shared/cors.ts'
import { reservePublicRate } from '../_shared/publicRateLimit.ts'
import { applyClientImage, CLIENT_IMAGE_MAX_BODY_BYTES, parseClientImage } from '../_shared/clientImages.ts'
import { sendAppEmail } from '../_shared/appEmail.ts'

const METHODS = ['POST'] as const

// Every field in this payload is safe to show to the end client. Operator
// notes, research documents, pitch copy, and contact emails must never be
// added here.
const PORTAL_BOOKING_FIELDS = [
  'id',
  'podcast_name',
  'podcast_url',
  'host_name',
  'scheduled_date',
  'recording_date',
  'publish_date',
  'status',
  'episode_url',
  'podcast_image_url',
  'podcast_description',
  'audience_size',
  'itunes_rating',
  'episode_count',
  'created_by_client',
  'shortlist_podcast_id',
].join(',')

// Each add-on request emails the workspace owner, so a portal session must not
// be able to turn it into a mail cannon or an unbounded log.
const ADDON_REQUEST_DAILY_LIMIT = 5
const ADDON_REQUEST_LIFETIME_LIMIT = 200

// Only a picture upload needs more room than this.
const DEFAULT_MAX_BODY_BYTES = 4_096
const PROFILE_IMAGE_DAILY_LIMIT = 30

function clampText(value: unknown, max: number): string | null {
  return typeof value === 'string' && value.trim() ? value.slice(0, max) : null
}

/** An http(s) URL, or null. Anything else (javascript:, data:) is refused. */
function httpUrlOrNull(value: unknown, field: string): string | null {
  const text = clampText(value, 2_000)
  if (!text) return null
  let parsed: URL
  try {
    parsed = new URL(text.trim())
  } catch {
    throw new HttpError(400, 'INVALID_FIELD', `${field} must be an http or https link`)
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new HttpError(400, 'INVALID_FIELD', `${field} must be an http or https link`)
  }
  return parsed.toString()
}

function clampCount(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0
    ? Math.floor(value)
    : 0
}

function stringList(value: unknown, maxItems: number, maxLength: number): string[] {
  if (!Array.isArray(value)) return []
  return value
    .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
    .slice(0, maxItems)
    .map((item) => item.slice(0, maxLength))
}

/*
 * The client's email switches, every kind present. Milestones default on;
 * the weekly digest defaults off. Mirrors clientWantsKind in clientNotify.
 */
const NOTIFICATION_PREFERENCE_KEYS = ['shortlist_ready', 'booking_confirmed', 'episode_published', 'weekly_digest']
function notificationPreferences(value: unknown): Record<string, boolean> {
  const stored = value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {}
  return {
    shortlist_ready: stored.shortlist_ready !== false,
    booking_confirmed: stored.booking_confirmed !== false,
    episode_published: stored.episode_published !== false,
    weekly_digest: stored.weekly_digest === true,
  }
}

// Lookups by id go out in chunks: a few hundred ids in one .in() filter make
// a request URL long enough for the gateway to refuse.
const ID_CHUNK = 100
async function inChunks<T>(ids: string[], load: (chunk: string[]) => Promise<T[]>): Promise<T[]> {
  const unique = [...new Set(ids.filter(Boolean))]
  const chunks: string[][] = []
  for (let offset = 0; offset < unique.length; offset += ID_CHUNK) chunks.push(unique.slice(offset, offset + ID_CHUNK))
  return (await Promise.all(chunks.map(load))).flat()
}

/** Talking angles the shortlist analysis wrote for this client and show. */
function pitchAngles(value: unknown): Array<{ title: string; description: string }> {
  if (!Array.isArray(value)) return []
  return value.flatMap((item) => {
    if (!item || typeof item !== 'object') return []
    const title = clampText((item as Record<string, unknown>).title, 200)
    const description = clampText((item as Record<string, unknown>).description, 600)
    return title ? [{ title, description: description ?? '' }] : []
  }).slice(0, 4)
}

/** The few audience facts worth a line, from Podscan's demographics estimate. */
function audienceProfile(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const record = value as Record<string, unknown>
  const industries = Array.isArray(record.professional_industry)
    ? (record.professional_industry as Array<Record<string, unknown>>)
      .flatMap((entry) => (typeof entry?.industry === 'string' && entry.industry ? [entry.industry.slice(0, 80)] : []))
      .slice(0, 3)
    : []
  const profile = {
    age: clampText(record.age, 40),
    gender_skew: clampText(record.gender_skew, 60),
    top_industries: industries,
    episodes_analyzed: clampCount(record.episodes_analyzed),
  }
  return profile.age || profile.gender_skew || industries.length > 0 ? profile : null
}

/** A rating is shown only with how many ratings it rests on, and where from. */
function appleRating(row: Record<string, unknown> | undefined): Record<string, unknown> | null {
  if (!row) return null
  const value = typeof row.itunes_rating === 'number' ? row.itunes_rating : Number(row.itunes_rating)
  const count = clampCount(row.itunes_rating_count)
  return Number.isFinite(value) && value > 0 && value <= 5 && count > 0
    ? { value: Math.round(value * 10) / 10, count, source: 'Apple Podcasts' }
    : null
}

/*
 * What a host's reply meant, from the status the team set in the Master Inbox
 * (Instantly's vocabulary). Unset means nobody has classified it yet.
 */
function replyOutcome(value: unknown): 'interested' | 'declined' | 'follow_up' | null {
  if (value === 1 || value === 2 || value === 3 || value === 4) return 'interested'
  if (value === -1 || value === -3) return 'declined'
  if (value === 0 || value === -2) return 'follow_up'
  return null
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    // Portal pages are served from tenant custom domains too, and the
    // preflight is the first request that origin ever makes, so it has to
    // warm the allowlist itself or the domain never works.
    await ensureWorkspaceOriginAllowed(createAdminClient(), req)
    return optionsResponse(req, METHODS)
  }

  try {
    if (req.method !== 'POST') {
      throw new HttpError(405, 'METHOD_NOT_ALLOWED', 'Only POST is allowed')
    }

    const body = await parseJsonObject(req, CLIENT_IMAGE_MAX_BODY_BYTES)
    if (
      body.profile_image === undefined
      && new TextEncoder().encode(JSON.stringify(body)).byteLength > DEFAULT_MAX_BODY_BYTES
    ) {
      throw new HttpError(413, 'BODY_TOO_LARGE', 'Request body is too large')
    }
    requireOnlyKeys(body, ['clientId', 'sessionToken', 'addon_request', 'calendar_event', 'delete_event_id', 'notifications_enabled', 'notification_preferences', 'profile_image'])
    const clientId = requireUuid(body.clientId, 'clientId')
    const sessionToken = body.sessionToken === undefined
      ? null
      : requireUuid(body.sessionToken, 'sessionToken')
    const admin = createAdminClient()
    await ensureWorkspaceOriginAllowed(admin, req)

    if (sessionToken) {
      const sessionTokenHash = await hashPortalSessionToken(sessionToken)
      const { data: session, error } = await admin
        .from('client_portal_sessions')
        .select('client_id,user_agent,clients(portal_access_enabled,workspace:workspaces!clients_workspace_id_fkey(status))')
        .eq('session_token', sessionTokenHash)
        .eq('client_id', clientId)
        .gt('expires_at', new Date().toISOString())
        .maybeSingle()

      const client = session?.clients as {
        portal_access_enabled?: boolean
        workspace?: { status?: string } | null
      } | null
      if (
        error
        || !session
        || !client?.portal_access_enabled
        || client.workspace?.status !== 'active'
      ) {
        throw new HttpError(401, 'INVALID_PORTAL_SESSION', 'Your portal session has ended. Sign in again to continue')
      }
      // A team member's portal preview (minted by manage-client-portal-password
      // as 'workspace-preview:<actor>') is a real session, but it is for
      // looking only: it must never change the client's settings or calendar.
      const isPreviewSession = typeof session.user_agent === 'string'
        && session.user_agent.startsWith('workspace-preview:')
      const wantsChange = ['addon_request', 'calendar_event', 'delete_event_id', 'notifications_enabled', 'notification_preferences', 'profile_image']
        .some((key) => body[key] !== undefined)
      if (isPreviewSession && wantsChange) {
        throw new HttpError(403, 'PORTAL_PREVIEW_READ_ONLY', 'This is a preview. Changes are turned off so the client’s portal stays as they left it')
      }
    } else {
      // No portal token means this is the explicit operator impersonation path.
      await requirePlatformAdmin(req)
    }

    if (body.profile_image !== undefined) {
      // The client's own photo or company logo, on their own row only.
      const change = parseClientImage(body.profile_image)
      let allowed = false
      try {
        allowed = await reservePublicRate(admin, [{
          bucket: `portal-image:${clientId}`,
          limit: PROFILE_IMAGE_DAILY_LIMIT,
          windowSeconds: 24 * 60 * 60,
        }])
      } catch {
        throw new HttpError(503, 'IMAGE_SAVE_FAILED', 'That image could not be saved. Try again')
      }
      if (!allowed) {
        throw new HttpError(429, 'IMAGE_RATE_LIMITED', 'You have changed your pictures many times today. Try again tomorrow')
      }
      const images = await applyClientImage(admin, change, clientId)
      return jsonResponse(req, METHODS, 200, { success: true, ...images })
    }

    if (body.notification_preferences !== undefined) {
      // One switch per kind of email. Only known kinds, only true or false,
      // merged into what is stored so one toggle never resets the others.
      const raw = body.notification_preferences
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
        throw new HttpError(400, 'INVALID_FIELD', 'notification_preferences must be an object')
      }
      const changes = raw as Record<string, unknown>
      const keys = Object.keys(changes)
      if (keys.length === 0 || keys.some((key) => !NOTIFICATION_PREFERENCE_KEYS.includes(key) || typeof changes[key] !== 'boolean')) {
        throw new HttpError(400, 'INVALID_FIELD', 'notification_preferences takes known email kinds set to true or false')
      }
      const { data: current, error: readError } = await admin
        .from('clients')
        .select('notification_preferences')
        .eq('id', clientId)
        .maybeSingle()
      if (readError || !current) {
        throw new HttpError(503, 'PREFERENCE_SAVE_FAILED', 'That setting could not be saved. Try again')
      }
      const merged = { ...notificationPreferences(current.notification_preferences), ...changes }
      const { error: prefsError } = await admin
        .from('clients')
        .update({ notification_preferences: merged })
        .eq('id', clientId)
      if (prefsError) {
        throw new HttpError(503, 'PREFERENCE_SAVE_FAILED', 'That setting could not be saved. Try again')
      }
      return jsonResponse(req, METHODS, 200, { success: true, notification_preferences: merged })
    }

    if (body.notifications_enabled !== undefined) {
      // We email these clients now, so they get a switch to stop us.
      if (typeof body.notifications_enabled !== 'boolean') {
        throw new HttpError(400, 'INVALID_FIELD', 'notifications_enabled must be true or false')
      }
      const { error: prefError } = await admin
        .from('clients')
        .update({ notifications_enabled: body.notifications_enabled })
        .eq('id', clientId)
      if (prefError) {
        throw new HttpError(503, 'PREFERENCE_SAVE_FAILED', 'That setting could not be saved — try again')
      }
      return jsonResponse(req, METHODS, 200, { success: true, notifications_enabled: body.notifications_enabled })
    }

    if (body.delete_event_id !== undefined) {
      // Clients can only remove entries they added themselves.
      const eventId = requireUuid(body.delete_event_id, 'delete_event_id')
      const { error: removeError } = await admin
        .from('bookings')
        .delete()
        .eq('id', eventId)
        .eq('client_id', clientId)
        .eq('created_by_client', true)
      if (removeError) {
        throw new HttpError(503, 'EVENT_REMOVE_FAILED', 'That event could not be removed — try again')
      }
      return jsonResponse(req, METHODS, 200, { success: true })
    }

    if (body.calendar_event !== undefined) {
      const raw = body.calendar_event
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
        throw new HttpError(400, 'INVALID_FIELD', 'calendar_event must be an object')
      }
      const event = raw as Record<string, unknown>
      const podcastName = clampText(event.podcast_name, 300)
      if (!podcastName) {
        throw new HttpError(400, 'INVALID_FIELD', 'A podcast name is required')
      }
      const kind = event.kind === 'release' ? 'release' : 'recording'
      const date = clampText(event.date, 10)
      if (!date || !/^\d{4}-\d{2}-\d{2}$/u.test(date) || Number.isNaN(Date.parse(date))) {
        throw new HttpError(400, 'INVALID_FIELD', 'A valid date is required')
      }
      // A self-managed calendar should not become an unbounded write surface.
      const { count } = await admin
        .from('bookings')
        .select('id', { count: 'exact', head: true })
        .eq('client_id', clientId)
        .eq('created_by_client', true)
      if ((count ?? 0) >= 200) {
        throw new HttpError(409, 'EVENT_LIMIT_REACHED', 'You have reached the limit for events you can add')
      }

      const { data: created, error: createError } = await admin
        .from('bookings')
        .insert({
          client_id: clientId,
          podcast_name: podcastName,
          host_name: clampText(event.host_name, 200),
          podcast_url: httpUrlOrNull(event.podcast_url, 'podcast_url'),
          episode_url: kind === 'release' ? httpUrlOrNull(event.episode_url, 'episode_url') : null,
          notes: clampText(event.notes, 2_000),
          // A recording the client arranged is a confirmed booking; an
          // episode they know is going live is a scheduled release.
          status: kind === 'release' ? 'recorded' : 'booked',
          scheduled_date: kind === 'recording' ? date : null,
          recording_date: kind === 'recording' ? date : null,
          publish_date: kind === 'release' ? date : null,
          created_by_client: true,
        })
        .select(PORTAL_BOOKING_FIELDS)
        .maybeSingle()
      if (createError || !created) {
        throw new HttpError(503, 'EVENT_CREATE_FAILED', 'That event could not be added — try again')
      }
      return jsonResponse(req, METHODS, 200, { booking: created })
    }

    if (body.addon_request !== undefined) {
      // The client asked for an add-on (e.g. the clipping service): record it
      // and notify the workspace owner. No payment is involved.
      const raw = body.addon_request
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
        throw new HttpError(400, 'INVALID_FIELD', 'addon_request must be an object')
      }
      const request = raw as Record<string, unknown>
      const packageName = clampText(request.package_name, 100)
      if (!packageName) {
        throw new HttpError(400, 'INVALID_FIELD', 'addon_request.package_name is required')
      }
      const episodeName = clampText(request.episode_name, 300)

      const { data: clientRecord, error: clientLookupError } = await admin
        .from('clients')
        .select('id,name,workspace_id')
        .eq('id', clientId)
        .maybeSingle()
      if (clientLookupError || !clientRecord) {
        throw new HttpError(404, 'CLIENT_NOT_FOUND', 'Client not found')
      }

      // Lifetime ceiling on stored requests, then a per-client daily limit.
      // The limiter fails closed: every accepted request sends an email.
      const { count: priorRequests, error: countError } = await admin
        .from('client_portal_activity_log')
        .select('id', { count: 'exact', head: true })
        .eq('client_id', clientId)
        .eq('action', 'addon_request')
      if (countError) {
        throw new HttpError(503, 'ADDON_REQUEST_FAILED', 'Your request could not be recorded — try again')
      }
      if ((priorRequests ?? 0) >= ADDON_REQUEST_LIFETIME_LIMIT) {
        throw new HttpError(409, 'ADDON_REQUEST_LIMIT_REACHED', 'You have reached the limit for add-on requests. Contact your team directly.')
      }
      // The request is recorded first and the daily slot reserved after.
      // Reserving first consumed a slot for a request whose insert then
      // failed, so a database hiccup used up the client's day. A row whose
      // reservation is refused or errors is removed again, so a refused
      // request leaves nothing behind.
      const { data: logRow, error: logError } = await admin
        .from('client_portal_activity_log')
        .insert({
          client_id: clientId,
          action: 'addon_request',
          metadata: {
            package_name: packageName,
            episode_name: episodeName,
          },
        })
        .select('id')
        .single()
      if (logError || !logRow) {
        throw new HttpError(503, 'ADDON_REQUEST_FAILED', 'Your request could not be recorded — try again')
      }
      const withdrawRequest = async () => {
        const { error: withdrawError } = await admin
          .from('client_portal_activity_log')
          .delete()
          .eq('id', logRow.id)
          .eq('client_id', clientId)
        if (withdrawError) console.error('[Portal Experience] Refused add-on request could not be withdrawn')
      }
      let addonAllowed = false
      try {
        addonAllowed = await reservePublicRate(admin, [{
          bucket: `portal-addon:${clientId}`,
          limit: ADDON_REQUEST_DAILY_LIMIT,
          windowSeconds: 24 * 60 * 60,
        }])
      } catch {
        await withdrawRequest()
        throw new HttpError(503, 'ADDON_REQUEST_FAILED', 'Your request could not be recorded — try again')
      }
      if (!addonAllowed) {
        await withdrawRequest()
        throw new HttpError(429, 'ADDON_REQUEST_RATE_LIMITED', 'You have sent several requests today. Your team has them; try again tomorrow if you need another.')
      }

      // Best-effort owner notification; the recorded request is the source
      // of truth even when email is not configured.
      if (clientRecord.workspace_id) {
        const { data: owner } = await admin
          .from('workspace_memberships')
          .select('email_normalized')
          .eq('workspace_id', clientRecord.workspace_id)
          .eq('role', 'owner')
          .eq('status', 'active')
          .limit(1)
          .maybeSingle()
        if (owner?.email_normalized) {
          await sendAppEmail({
            event: 'portal.addon_request',
            idempotencyKey: `portal-addon:${clientRecord.workspace_id}:${clientId}:${logRow.id}`,
            to: [owner.email_normalized],
            data: {
              client_name: clientRecord.name,
              package_name: packageName,
              episode_name: episodeName || null,
            },
          })
        }
      }
      return jsonResponse(req, METHODS, 200, { success: true })
    }

    // Started now and awaited with the second round: it needs nothing from
    // the first, and every round trip here is time the client waits. A
    // missing function (migration not yet applied) costs the outcomes, not
    // the whole overview.
    const outcomeRowsPromise: Promise<Array<Record<string, unknown>>> = Promise.resolve(
      admin.rpc('portal_target_reply_outcomes_v1', { p_client_id: clientId })
        .then(({ data, error }) => (error ? [] : (data ?? []) as Array<Record<string, unknown>>)),
    )
      // Never left rejecting: if the first round throws, nothing awaits this.
      .catch(() => [])
    const [
      clientResult,
      bookingsResult,
      shortlistResult,
      feedbackResult,
      campaignResult,
      targetsResult,
      pitchProfileResult,
    ] = await Promise.all([
      admin
        .from('clients')
        .select('id,name,photo_url,company_logo_url,bio,media_kit_url,calendar_link,dashboard_slug,dashboard_tagline,notifications_enabled,notification_preferences')
        .eq('id', clientId)
        .maybeSingle(),
      admin
        .from('bookings')
        .select(PORTAL_BOOKING_FIELDS)
        .eq('client_id', clientId)
        /*
         * Nulls first, deliberately: client-created release events carry no
         * scheduled_date, and nulls-last put them at the back of the 500-row
         * window — so past the cap, the client's own additions were the first
         * rows silently dropped. Nulls-first sacrifices the oldest dated
         * bookings instead, which is the right thing to lose.
         */
        .order('scheduled_date', { ascending: false, nullsFirst: true })
        .limit(500),
      admin
        .from('client_dashboard_podcasts')
        /*
         * All rows, visibility included — split in code below. The review
         * counts must see only visible rows, but the booking enrichment must
         * not: archiving a shortlist row after its show was booked is routine
         * cleanup, and filtering here stripped the booking's artwork,
         * audience and rating — quietly shrinking the combined-audience
         * number the dashboard shows the client.
         */
        .select('id,podcast_id,podcast_image_url,podcast_name,podcast_description,audience_size,itunes_rating,episode_count,visibility')
        .eq('client_id', clientId)
        .limit(2_000),
      admin
        .from('client_podcast_feedback')
        .select('podcast_id,status')
        .eq('client_id', clientId)
        .limit(2_000),
      admin
        .from('workspace_client_campaigns')
        .select('status,analytics')
        .eq('client_id', clientId)
        .maybeSingle(),
      admin
        .from('workspace_client_campaign_targets')
        .select('id,shortlist_podcast_id,podcast_name,status,launched_at,lead_staged_at,first_contact_at,last_contact_at,last_activity_at,email_open_count,email_reply_count')
        .eq('client_id', clientId)
        .limit(5_000),
      admin
        .from('workspace_client_pitch_profiles')
        .select('professional_bio,positioning_summary,key_messages,story_angles,talking_points,ideal_audience,approved_at')
        .eq('client_id', clientId)
        .maybeSingle(),
    ])

    if (clientResult.error || !clientResult.data) {
      throw new HttpError(404, 'CLIENT_NOT_FOUND', 'Client not found')
    }
    if (bookingsResult.error) {
      throw new HttpError(500, 'BOOKINGS_LOOKUP_FAILED', 'Bookings could not be loaded')
    }
    // A failed section query must fail the request — returning zeros would
    // show the client a confidently wrong dashboard.
    if (shortlistResult.error || feedbackResult.error || targetsResult.error || campaignResult.error) {
      throw new HttpError(500, 'OVERVIEW_LOOKUP_FAILED', 'Your overview could not be loaded')
    }

    const clientRow = clientResult.data as Record<string, unknown>

    // Review queue: visible shortlist podcasts joined against the client's
    // approve/reject feedback, mirroring what /client/:slug shows them.
    const feedbackByPodcast = new Map<string, string>()
    for (const row of (feedbackResult.data ?? []) as Array<Record<string, unknown>>) {
      if (typeof row.podcast_id === 'string' && typeof row.status === 'string') {
        feedbackByPodcast.set(row.podcast_id, row.status)
      }
    }
    let approvedCount = 0
    let rejectedCount = 0
    let awaitingCount = 0
    const shortlistRows = (shortlistResult.data ?? []) as Array<Record<string, unknown>>
    // Review is about what the client can still act on: visible rows only.
    const visibleRows = shortlistRows.filter((row) => row.visibility === 'visible')
    for (const row of visibleRows) {
      const status = typeof row.podcast_id === 'string' ? feedbackByPodcast.get(row.podcast_id) : undefined
      if (status === 'approved') approvedCount += 1
      else if (status === 'rejected') rejectedCount += 1
      else awaitingCount += 1
    }

    // Outreach summary: high-level journey numbers only — no pitch copy,
    // contact emails, or failure diagnostics.
    let outreach: Record<string, number> | null = null
    if (campaignResult.data) {
      const analytics = (campaignResult.data.analytics ?? {}) as Record<string, unknown>
      const targetRows = (targetsResult.data ?? []) as Array<Record<string, unknown>>
      const countByStatus = (status: string): number =>
        targetRows.filter((row) => row.status === status).length
      outreach = {
        emails_sent: clampCount(analytics.emails_sent_count),
        podcasts_contacted: clampCount(analytics.contacted_count),
        replies: clampCount(analytics.reply_count_unique),
        meetings_booked: clampCount(analytics.total_meeting_booked),
        in_outreach_count: countByStatus('in_outreach'),
        replied_count: countByStatus('replied'),
        completed_count: countByStatus('completed'),
      }
    }

    // Per-podcast outreach activity, client-safe: which shows were messaged
    // and how the conversation is going. Internal failures stay hidden — the
    // workspace resolves those, the client just sees the show as preparing.
    const imageByShortlistId = new Map<string, string>()
    const shortlistById = new Map<string, Record<string, unknown>>()
    // Enrichment reads every row, archived included: a booking keeps its
    // artwork and audience whatever later housekeeping did to the shortlist.
    for (const row of shortlistRows) {
      if (typeof row.id !== 'string') continue
      shortlistById.set(row.id, row)
      if (typeof row.podcast_image_url === 'string' && row.podcast_image_url) {
        imageByShortlistId.set(row.id, row.podcast_image_url.slice(0, 2_000))
      }
    }
    // Artwork, audience and rating live on the shortlist row — booking columns
    // for them are never written, so resolve through the link and fall back.
    const enrichedBookings = ((bookingsResult.data ?? []) as unknown as Array<Record<string, unknown>>).map((booking) => {
      const shortlist = typeof booking.shortlist_podcast_id === 'string'
        ? shortlistById.get(booking.shortlist_podcast_id)
        : null
      if (!shortlist) return booking
      const inherit = (key: string) => booking[key] ?? shortlist[key] ?? null
      return {
        ...booking,
        podcast_image_url: inherit('podcast_image_url'),
        podcast_description: inherit('podcast_description'),
        audience_size: inherit('audience_size'),
        itunes_rating: inherit('itunes_rating'),
        episode_count: inherit('episode_count'),
      }
    })
    // One journey per show: an outreach target whose booking already exists is
    // the same podcast, so the client never sees it as two separate things.
    const bookedShortlistIds = new Set(
      enrichedBookings.flatMap((booking) => (
        typeof booking.shortlist_podcast_id === 'string' ? [booking.shortlist_podcast_id] : []
      )),
    )
    /*
     * Where a show has got to, in the client's terms.
     *
     * A pitch reaches a host two ways: an operator launches outreach
     * (launched_at), or the pitch is added straight into the sending campaign
     * (lead_staged_at) and goes out in that campaign's next send window. The
     * second path never sets launched_at and leaves the status at "ready"
     * until a sync runs, so reading status and launched_at alone showed a
     * pitch that was written and waiting to send as "being written", with no
     * date. "queued" is that state: written, in the campaign, not yet emailed.
     */
    const stringOrNull = (value: unknown): string | null => (typeof value === 'string' && value ? value : null)
    const targetJourney = (row: Record<string, unknown>): { stage: string; sentAt: string | null; queuedAt: string | null } | null => {
      const status = row.status
      if (status === 'failed') return null
      const launchedAt = stringOrNull(row.launched_at)
      const stagedAt = stringOrNull(row.lead_staged_at)
      /*
        * first_contact_at, not last_contact_at: the latter advances with every
        * follow-up, so a client who read "Emailed Nov 9" saw the same show say
        * "Emailed Nov 16" a week later. The fallback is for a row the backfill
        * could not reach; a date that moves beats no date at all.
        */
      const firstContactAt = stringOrNull(row.first_contact_at) ?? stringOrNull(row.last_contact_at)
      const queuedAt = stagedAt ?? launchedAt
      // An explicit launch counts as sent, as it always has. A staged pitch
      // counts once the sending platform reports an email or an open.
      const sentAt = launchedAt ?? firstContactAt
      if (status === 'replied') return { stage: 'replied', sentAt, queuedAt }
      if (status === 'completed') return { stage: 'completed', sentAt, queuedAt }
      const inCampaign = Boolean(queuedAt) || status === 'in_outreach' || status === 'launching'
      if (!inCampaign) return { stage: 'preparing', sentAt: null, queuedAt: null }
      const emailed = Boolean(sentAt) || clampCount(row.email_open_count) > 0
      return emailed
        ? { stage: 'contacted', sentAt, queuedAt }
        : { stage: 'queued', sentAt: null, queuedAt }
    }
    // Furthest along first, newest first within a stage.
    const stageOrder: Record<string, number> = { replied: 0, contacted: 1, queued: 2, completed: 3, preparing: 4 }
    /*
     * Exact stage totals, counted before the list is capped. The page draws
     * its pipeline and its headline numbers from these, so a client with more
     * shows than the list carries still sees totals that add up — and the
     * tiles, the pipeline and the list cannot disagree, because they are one
     * count.
     */
    const outreachPipeline: Record<string, number> = { preparing: 0, queued: 0, contacted: 0, replied: 0, completed: 0 }
    // Hosts a pitch was emailed to, booked shows included: a show that became
    // a booking was still contacted.
    let emailedShows = 0
    /* Reach, from the shortlist row this target came from. A list of a
     * hundred podcast names says nothing about whether the work was any good;
     * the audience and rating were already loaded for these same shows and
     * thrown away. */
    const shortlistIdByTarget = new Map<string, string>()
    const positiveNumber = (value: unknown): number | null =>
      typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null
    const journeys = new Map<Record<string, unknown>, { stage: string; sentAt: string | null; queuedAt: string | null } | null>()
    for (const row of (targetsResult.data ?? []) as Array<Record<string, unknown>>) journeys.set(row, targetJourney(row))
    /*
     * A show counts as emailed on its own send record, which only a sync fills
     * in. The sending platform's total is current, so between syncs it runs
     * ahead. The difference can only be shows still marked scheduled, so that
     * many of them (oldest in the campaign first, which is the order a
     * campaign sends in) move to sent here, on the rows themselves. The page
     * used to make this move in its counts only, so its pipeline said "Pitch
     * sent 161" while the same rows in the list still said "Pitch scheduled".
     * Both sides of the subtraction include shows that later became bookings.
     */
    const platformContacted = campaignResult.data
      ? clampCount(((campaignResult.data.analytics ?? {}) as Record<string, unknown>).contacted_count)
      : 0
    let recordedEmailed = 0
    const scheduled: Array<{ stage: string; sentAt: string | null; queuedAt: string | null }> = []
    for (const journey of journeys.values()) {
      if (!journey) continue
      if (['contacted', 'replied', 'completed'].includes(journey.stage)) recordedEmailed += 1
      else if (journey.stage === 'queued') scheduled.push(journey)
    }
    const toMove = Math.min(scheduled.length, Math.max(0, platformContacted - recordedEmailed))
    scheduled
      .sort((a, b) => String(a.queuedAt ?? '').localeCompare(String(b.queuedAt ?? '')))
      .slice(0, toMove)
      .forEach((journey) => { journey.stage = 'contacted' })
    const outreachTargets = ((targetsResult.data ?? []) as Array<Record<string, unknown>>)
      .flatMap((row) => {
        const journey = journeys.get(row) ?? null
        const shortlist = typeof row.shortlist_podcast_id === 'string'
          ? shortlistById.get(row.shortlist_podcast_id)
          : null
        if (!journey || typeof row.podcast_name !== 'string' || !row.podcast_name) return []
        if (['contacted', 'replied', 'completed'].includes(journey.stage)) emailedShows += 1
        if (typeof row.shortlist_podcast_id === 'string' && bookedShortlistIds.has(row.shortlist_podcast_id)) {
          return []
        }
        outreachPipeline[journey.stage] = (outreachPipeline[journey.stage] ?? 0) + 1
        if (typeof row.id === 'string' && typeof row.shortlist_podcast_id === 'string') {
          shortlistIdByTarget.set(row.id, row.shortlist_podcast_id)
        }
        return [{
          id: typeof row.id === 'string' ? row.id : '',
          podcast_name: row.podcast_name.slice(0, 300),
          podcast_image_url: typeof row.shortlist_podcast_id === 'string'
            ? imageByShortlistId.get(row.shortlist_podcast_id) ?? null
            : null,
          stage: journey.stage,
          audience_size: shortlist ? positiveNumber(shortlist.audience_size) : null,
          itunes_rating: shortlist ? positiveNumber(shortlist.itunes_rating) : null,
          first_message_at: journey.sentAt,
          queued_at: journey.queuedAt,
          last_activity_at: typeof row.last_activity_at === 'string' ? row.last_activity_at : null,
          opens: clampCount(row.email_open_count),
          replies: clampCount(row.email_reply_count),
        }]
      })
      .sort((a, b) => (
        (stageOrder[a.stage] ?? 9) - (stageOrder[b.stage] ?? 9)
        || String(b.first_message_at ?? b.queued_at ?? '').localeCompare(String(a.first_message_at ?? a.queued_at ?? ''))
      ))
      .slice(0, 200)
    // The sending platform's own count is the better figure where it reports
    // one and per-host send times are missing; never show fewer than the
    // per-show record proves.
    if (outreach) outreach.podcasts_contacted = Math.max(outreach.podcasts_contacted, emailedShows)

    /*
     * Why each show fits, a rating a client can weigh, and prep material for
     * placements. Read for the shows in this response only, so a client with
     * two thousand shortlist rows does not pull two thousand analyses. The
     * fit reasons and talking angles are the client-facing analysis the
     * approval page already shows (not the operator-only fit score), and the
     * rating comes with its count from the global catalog or not at all.
     */
    const bookingShortlistIds = enrichedBookings.flatMap((booking) => (
      typeof booking.shortlist_podcast_id === 'string' ? [booking.shortlist_podcast_id] : []
    ))
    const targetShortlistIds = outreachTargets.flatMap((target) => {
      const id = shortlistIdByTarget.get(target.id)
      return id ? [id] : []
    })
    const catalogIds = [...bookingShortlistIds, ...targetShortlistIds].flatMap((id) => {
      const podcastId = shortlistById.get(id)?.podcast_id
      return typeof podcastId === 'string' ? [podcastId] : []
    })
    // One round for every enrichment lookup: none depends on another.
    const [bookingDetails, targetFits, outcomeRows, catalogRows] = await Promise.all([
      inChunks(bookingShortlistIds, async (ids) => {
        const { data, error } = await admin
          .from('client_dashboard_podcasts')
          .select('id,ai_fit_reasons,ai_pitch_angles,ai_clean_description,demographics,publisher_name')
          .eq('client_id', clientId)
          .in('id', ids)
        if (error) throw new HttpError(500, 'OVERVIEW_LOOKUP_FAILED', 'Your overview could not be loaded')
        return (data ?? []) as Array<Record<string, unknown>>
      }),
      inChunks(targetShortlistIds, async (ids) => {
        const { data, error } = await admin
          .from('client_dashboard_podcasts')
          .select('id,ai_fit_reasons')
          .eq('client_id', clientId)
          .in('id', ids)
        if (error) throw new HttpError(500, 'OVERVIEW_LOOKUP_FAILED', 'Your overview could not be loaded')
        return (data ?? []) as Array<Record<string, unknown>>
      }),
      outcomeRowsPromise,
      inChunks(catalogIds, async (ids) => {
        const { data, error } = await admin
          .from('podcasts')
          .select('podscan_id,itunes_rating,itunes_rating_count,host_name')
          .in('podscan_id', ids)
        // The catalog only adds ratings and host names; without it the page
        // still has everything it needs.
        return error ? [] : (data ?? []) as Array<Record<string, unknown>>
      }),
    ])
    const detailByShortlist = new Map(bookingDetails.map((row) => [String(row.id), row]))
    const fitByShortlist = new Map(targetFits.map((row) => [String(row.id), row]))
    const catalogByPodcast = new Map(catalogRows.map((row) => [String(row.podscan_id), row]))
    const outcomeByTarget = new Map(outcomeRows.map((row) => [String(row.target_id), replyOutcome(row.interest_value)]))
    const catalogFor = (shortlistId: string | undefined) => {
      const podcastId = shortlistId ? shortlistById.get(shortlistId)?.podcast_id : null
      return typeof podcastId === 'string' ? catalogByPodcast.get(podcastId) : undefined
    }
    const placements = enrichedBookings.map((booking) => {
      const shortlistId = typeof booking.shortlist_podcast_id === 'string' ? booking.shortlist_podcast_id : undefined
      const detail = shortlistId ? detailByShortlist.get(shortlistId) : undefined
      const catalog = catalogFor(shortlistId)
      return {
        ...booking,
        host_name: booking.host_name ?? clampText(catalog?.host_name, 200),
        publisher_name: clampText(detail?.publisher_name, 200),
        fit_reasons: stringList(detail?.ai_fit_reasons, 3, 400),
        pitch_angles: pitchAngles(detail?.ai_pitch_angles),
        show_summary: clampText(detail?.ai_clean_description, 1_200),
        audience_profile: audienceProfile(detail?.demographics),
        rating: appleRating(catalog),
      }
    })
    const targetsOut = outreachTargets.map((target) => {
      const shortlistId = shortlistIdByTarget.get(target.id)
      return {
        ...target,
        fit_reasons: stringList(shortlistId ? fitByShortlist.get(shortlistId)?.ai_fit_reasons : null, 2, 400),
        rating: appleRating(catalogFor(shortlistId)),
        reply_outcome: outcomeByTarget.get(target.id) ?? null,
      }
    })

    // The guest profile is only shared once the workspace approved it.
    let pitchProfile: Record<string, unknown> | null = null
    if (!pitchProfileResult.error && pitchProfileResult.data?.approved_at) {
      const profile = pitchProfileResult.data as Record<string, unknown>
      pitchProfile = {
        professional_bio: clampText(profile.professional_bio, 4_000),
        positioning_summary: clampText(profile.positioning_summary, 2_000),
        key_messages: stringList(profile.key_messages, 12, 400),
        story_angles: stringList(profile.story_angles, 12, 400),
        talking_points: stringList(profile.talking_points, 12, 400),
        ideal_audience: clampText(profile.ideal_audience, 2_000),
      }
    }

    return jsonResponse(req, METHODS, 200, {
      profile: {
        name: clampText(clientRow.name, 200) ?? 'Client',
        photo_url: clampText(clientRow.photo_url, 2_000),
        company_logo_url: clampText(clientRow.company_logo_url, 2_000),
        bio: clampText(clientRow.bio, 4_000),
        media_kit_url: clampText(clientRow.media_kit_url, 2_000),
        calendar_link: clampText(clientRow.calendar_link, 2_000),
        dashboard_tagline: clampText(clientRow.dashboard_tagline, 400),
        notifications_enabled: clientRow.notifications_enabled !== false,
        notification_preferences: notificationPreferences(clientRow.notification_preferences),
      },
      review: {
        dashboard_slug: clampText(clientRow.dashboard_slug, 200),
        total_visible: visibleRows.length,
        awaiting_count: awaitingCount,
        approved_count: approvedCount,
        rejected_count: rejectedCount,
      },
      outreach,
      outreach_pipeline: outreachPipeline,
      outreach_targets: targetsOut,
      pitch_profile: pitchProfile,
      bookings: placements,
    })
  } catch (error) {
    return errorResponse(req, METHODS, error)
  }
})
