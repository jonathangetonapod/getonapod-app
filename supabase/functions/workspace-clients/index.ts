import { textTokenUsage, textAiFetch } from '../_shared/textAi.ts'
import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'

import {
  errorResponse,
  HttpError,
  jsonResponse,
  optionsResponse,
  optionalString,
  parseJsonObject,
  requireEmail,
  requireOnlyKeys,
  requireString,
  requireUuid,
  requireAuthenticatedUser,
  requireWorkspaceFeatureAccess,
  workspaceCredentialIsFresh,
  writeAudit,
} from '../_shared/workspaceAuth.ts'
import { chargeCredits, logOperationCost, refundCredits, retryWindowKey } from '../_shared/billing.ts'
import { resolveTextAiKey, workspaceAiKeyStatus } from '../_shared/workspaceAiKeys.ts'
import { loadWorkspaceAiModels, stepModel, thinkingFields } from '../_shared/workspaceAiModels.ts'
import { applyClientImage, type ClientImageChange, parseClientImage } from '../_shared/clientImages.ts'
import { normalizeEpisodeUrl, notifyBookingConfirmed, notifyEpisodePublished } from '../_shared/clientNotify.ts'
import { workspaceLinkOrigin } from '../_shared/workspaceOrigin.ts'
import { type ClientPortalEnableStatus, enableClientPortalAccess } from '../_shared/clientPortalAccess.ts'
import {
  MAX_SCAN_SAVE_BYTES,
  SCANS_KEPT_PER_CLIENT,
  scanInput,
  type StoredScanInput,
} from '../_shared/finderScans.ts'

const METHODS = ['POST'] as const
// The roles that may switch a client portal on, as in manage-client-portal-password.
const PORTAL_PROVISIONING_ROLES = new Set(['owner', 'platform_admin'])
// Every action but a scan save or a picture upload keeps the shared 16 KB body cap.
const DEFAULT_MAX_BODY_BYTES = 16_384
const RECENT_SCANS_LIMIT = 5
const SCAN_SUMMARY_FIELDS = 'id,workspace_id,client_id,queries,found_count,match_count,credits_used,created_at'
const CLIENT_FIELDS = [
  'name',
  'email',
  'contact_person',
  'linkedin_url',
  'website',
  'status',
  'notes',
] as const
const AI_SDR_PROFILE_FIELDS = [
  'positioning',
  'topics_and_angles',
  'listener_takeaways',
  'proof_points',
  'ideal_opportunities',
  'booking_details',
] as const
const AI_SDR_CORE_FIELDS = [
  'positioning',
  'topics_and_angles',
  'listener_takeaways',
  'booking_details',
] as const
const AI_SDR_PROFILE_MAX_FIELD_LENGTH = 4_000

type AiSdrProfileField = typeof AI_SDR_PROFILE_FIELDS[number]
type AiSdrProfile = Partial<Record<AiSdrProfileField, string>>

function optionalUrl(value: unknown, field: string): string | null {
  const result = optionalString(value, field, 2048)
  if (!result) return null

  let parsed: URL
  try {
    parsed = new URL(result)
  } catch {
    throw new HttpError(400, 'INVALID_FIELD', `${field} must be a valid URL`)
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new HttpError(400, 'INVALID_FIELD', `${field} must be an HTTP or HTTPS URL`)
  }
  return parsed.toString()
}

function requireTimestamp(value: unknown, field: string): string {
  const result = requireString(value, field, { max: 64 })
  if (Number.isNaN(Date.parse(result))) {
    throw new HttpError(400, 'INVALID_FIELD', `${field} must be a valid timestamp`)
  }
  return result
}

function nullableTimestamp(value: unknown, field: string): string | null {
  if (value === null) return null
  return requireTimestamp(value, field)
}

function aiSdrProfile(value: unknown): AiSdrProfile {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new HttpError(400, 'INVALID_AI_SDR_PROFILE', 'ai_sdr_profile must be an object')
  }
  const input = value as Record<string, unknown>
  requireOnlyKeys(input, AI_SDR_PROFILE_FIELDS)
  const normalized: AiSdrProfile = {}
  for (const field of AI_SDR_PROFILE_FIELDS) {
    const fieldValue = optionalString(input[field], `ai_sdr_profile.${field}`, AI_SDR_PROFILE_MAX_FIELD_LENGTH)
    if (fieldValue) normalized[field] = fieldValue
  }
  return normalized
}

/*
 * The sections an operator approved as written. Undefined leaves the saved
 * approvals to the database, which keeps those whose text did not change.
 */
function aiSdrApprovedFields(value: unknown): AiSdrProfileField[] | null {
  if (value === undefined) return null
  if (!Array.isArray(value) || value.length > AI_SDR_PROFILE_FIELDS.length) {
    throw new HttpError(400, 'INVALID_AI_SDR_PROFILE', 'approved_fields must be a list of host brief sections')
  }
  const fields = new Set<AiSdrProfileField>()
  for (const field of value) {
    if (typeof field !== 'string' || !(AI_SDR_PROFILE_FIELDS as readonly string[]).includes(field)) {
      throw new HttpError(400, 'INVALID_AI_SDR_PROFILE', 'approved_fields must be a list of host brief sections')
    }
    fields.add(field as AiSdrProfileField)
  }
  return AI_SDR_PROFILE_FIELDS.filter((field) => fields.has(field))
}

/*
 * The host brief as the client page counts it: the four required sections,
 * each with text and approved by an operator. The list and the pipeline used
 * to count any of six sections with text, so one client read "0 of 6" in one
 * place and "0 of 4 required" in another.
 */
function hostBriefApproval(profile: unknown, approvedFields: unknown) {
  const source = profile && typeof profile === 'object' && !Array.isArray(profile)
    ? profile as Record<string, unknown>
    : {}
  const approved = Array.isArray(approvedFields) ? approvedFields : []
  const approvedRequired = AI_SDR_CORE_FIELDS.filter((field) => (
    approved.includes(field) && typeof source[field] === 'string' && (source[field] as string).trim().length > 0
  )).length
  return {
    approved_required: approvedRequired,
    total_required: AI_SDR_CORE_FIELDS.length,
    ready: approvedRequired === AI_SDR_CORE_FIELDS.length,
  }
}

function aiSdrApprovedFieldList(value: unknown): AiSdrProfileField[] {
  return Array.isArray(value)
    ? AI_SDR_PROFILE_FIELDS.filter((field) => value.includes(field))
    : []
}

function aiSdrReadiness(value: unknown) {
  const source = value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {}
  const completedFields = AI_SDR_PROFILE_FIELDS.filter((field) => (
    typeof source[field] === 'string' && source[field].trim().length > 0
  ))
  const missingFields = AI_SDR_PROFILE_FIELDS.filter((field) => !completedFields.includes(field))
  const missingCoreFields = AI_SDR_CORE_FIELDS.filter((field) => !completedFields.includes(field))
  return {
    ready: missingCoreFields.length === 0,
    completed_fields: completedFields.length,
    total_fields: AI_SDR_PROFILE_FIELDS.length,
    missing_fields: missingFields,
    missing_core_fields: missingCoreFields,
  }
}

const BOOKING_STATUSES = [
  'conversation_started',
  'in_progress',
  'booked',
  'recorded',
  'published',
  'cancelled',
]

const BOOKING_FIELDS = [
  'podcast_name',
  'podcast_url',
  'host_name',
  'status',
  'conversation_date',
  'scheduled_date',
  'recording_date',
  'publish_date',
  'episode_url',
  'notes',
  'prep_sent',
  'shortlist_podcast_id',
  'campaign_target_id',
]

function optionalDate(value: unknown, field: string): string | null {
  const text = optionalString(value, field, 10)
  if (!text) return null
  if (!/^\d{4}-\d{2}-\d{2}$/u.test(text) || Number.isNaN(Date.parse(text))) {
    throw new HttpError(400, 'INVALID_FIELD', `${field} must be a YYYY-MM-DD date`)
  }
  return text
}

function optionalUuid(value: unknown, field: string): string | null {
  const text = optionalString(value, field, 40)
  if (!text) return null
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu.test(text)) {
    throw new HttpError(400, 'INVALID_FIELD', `${field} must be a UUID`)
  }
  return text.toLowerCase()
}

/** An IANA zone name the runtime knows; null clears it. */
function optionalTimeZone(value: unknown): string | null {
  const zone = optionalString(value, 'time_zone', 64)
  if (!zone) return null
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: zone })
  } catch {
    throw new HttpError(400, 'INVALID_FIELD', 'time_zone is not a known time zone')
  }
  return zone
}

function bookingPayload(value: unknown): Record<string, string | boolean | null> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new HttpError(400, 'INVALID_BOOKING', 'booking must be an object')
  }
  const input = value as Record<string, unknown>
  requireOnlyKeys(input, BOOKING_FIELDS)
  const podcastName = optionalString(input.podcast_name, 'podcast_name', 300)
  if (!podcastName) {
    throw new HttpError(400, 'INVALID_FIELD', 'podcast_name is required')
  }
  const status = optionalString(input.status, 'status', 32) ?? 'conversation_started'
  if (!BOOKING_STATUSES.includes(status)) {
    throw new HttpError(400, 'INVALID_FIELD', 'status is not a known placement stage')
  }
  // Emailed to the client, and the email is refused if the link is malformed,
  // so it is caught here where someone can fix it.
  const episodeInput = optionalString(input.episode_url, 'episode_url', 2048)
  const episodeUrl = episodeInput ? normalizeEpisodeUrl(episodeInput) : null
  if (episodeInput && !episodeUrl) {
    throw new HttpError(400, 'INVALID_FIELD', 'The episode link is not a web address. Paste the full link, starting with https://')
  }
  const payload: Record<string, string | boolean | null> = {
    podcast_name: podcastName,
    podcast_url: optionalString(input.podcast_url, 'podcast_url', 2048),
    host_name: optionalString(input.host_name, 'host_name', 200),
    status,
    scheduled_date: optionalDate(input.scheduled_date, 'scheduled_date'),
    recording_date: optionalDate(input.recording_date, 'recording_date'),
    publish_date: optionalDate(input.publish_date, 'publish_date'),
    episode_url: episodeUrl,
    notes: optionalString(input.notes, 'notes', 10_000),
    prep_sent: input.prep_sent === true,
  }
  // Written only when named, so a page loaded before this field existed
  // cannot erase it.
  if (Object.prototype.hasOwnProperty.call(input, 'conversation_date')) {
    payload.conversation_date = optionalDate(input.conversation_date, 'conversation_date')
  }
  // The journey links: which shortlist row and which outreach this placement
  // came from. Composite FKs reject a mismatched client. They are written only
  // when the request names them, so an edit form that never shows them cannot
  // erase the link by leaving them out; an explicit null still clears one.
  if (Object.prototype.hasOwnProperty.call(input, 'shortlist_podcast_id')) {
    payload.shortlist_podcast_id = optionalUuid(input.shortlist_podcast_id, 'shortlist_podcast_id')
  }
  if (Object.prototype.hasOwnProperty.call(input, 'campaign_target_id')) {
    payload.campaign_target_id = optionalUuid(input.campaign_target_id, 'campaign_target_id')
  }
  return payload
}

function normalizedEmail(value: string | null): string {
  return (value ?? '').trim().toLowerCase()
}

function clientWithoutSetter<T extends { password_set_by?: unknown }>(client: T): Omit<T, 'password_set_by'> {
  const { password_set_by: _setter, ...rest } = client
  return rest
}

function clientPayload(value: unknown): Record<string, string | null> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new HttpError(400, 'INVALID_CLIENT', 'client must be an object')
  }
  const input = value as Record<string, unknown>
  requireOnlyKeys(input, CLIENT_FIELDS)

  const status = requireString(input.status, 'status', { max: 20 })
  if (!['active', 'paused', 'churned'].includes(status)) {
    throw new HttpError(400, 'INVALID_FIELD', 'status is invalid')
  }

  const rawEmail = optionalString(input.email, 'email', 254)
  return {
    name: requireString(input.name, 'name', { max: 200 }),
    email: rawEmail ? requireEmail(rawEmail) : null,
    contact_person: optionalString(input.contact_person, 'contact_person', 200),
    linkedin_url: optionalUrl(input.linkedin_url, 'linkedin_url'),
    website: optionalUrl(input.website, 'website'),
    status,
    notes: optionalString(input.notes, 'notes', 10000),
  }
}

function rpcError(error: { message?: string; details?: string | null }): never {
  const message = (error.message ?? '').toLowerCase()
  if (message.includes('workspace client limit reached')) {
    let limit: { client_limit?: number; active_clients?: number } = {}
    try {
      limit = JSON.parse(error.details ?? '{}')
    } catch {
      limit = {}
    }
    throw new HttpError(
      409,
      'CLIENT_LIMIT_REACHED',
      typeof limit.client_limit === 'number' && typeof limit.active_clients === 'number'
        ? `This plan covers ${limit.client_limit} active clients and ${limit.active_clients} are already active. Pause or archive a client, or upgrade, to make another active.`
        : 'This plan’s active client limit is reached. Pause or archive a client, or upgrade, to make another active.',
    )
  }
  if (
    message.includes('active workspace manager')
    || message.includes('active workspace staff')
    || message.includes('active selected workspace')
    || message.includes('active workspace settings access')
    || message.includes('active platform workspace access')
    || message.includes('owner or administrator access')
  ) {
    throw new HttpError(403, 'WORKSPACE_ACCESS_REQUIRED', 'Active workspace access is required')
  }
  // Removing a client is refused while records that must outlive an accident
  // still name it (its client intake is kept on purpose). Said plainly, with
  // the way out, instead of an unexplained server error.
  if (message.includes('violates foreign key constraint') && message.includes('on table "clients"')) {
    throw new HttpError(
      409,
      'CLIENT_HAS_RECORDS',
      message.includes('workspace_onboarding_instances')
        ? 'This client has a client intake on file, so it cannot be removed. Archive the client instead to take it out of your active list.'
        : 'This client has records that depend on it, so it cannot be removed. Archive the client instead to take it out of your active list.',
    )
  }
  if (message.includes('not found')) {
    throw new HttpError(404, 'CLIENT_NOT_FOUND', 'Workspace client not found')
  }
  if (message.includes('dashboard address is not configured')) {
    throw new HttpError(409, 'DASHBOARD_NOT_CONFIGURED', 'Client dashboard address is not configured')
  }
  if (message.includes('client ai sdr profile changed')) {
    throw new HttpError(409, 'AI_SDR_PROFILE_CHANGED', 'This AI SDR profile changed since you opened it. Reload the profile and try again.')
  }
  if (message.includes('client profile changed')) {
    throw new HttpError(409, 'PROFILE_CHANGED', 'This client profile changed since you opened it. Reopen the editor and try again.')
  }
  if (message.includes('invalid')) {
    throw new HttpError(400, 'INVALID_REQUEST', 'Workspace client request is invalid')
  }
  throw new HttpError(500, 'CLIENT_OPERATION_FAILED', 'The workspace client operation failed')
}


/**
 * Which providers the workspace pays for itself. Work on those keys is not
 * charged, and the buttons that quote a price say "Included" instead.
 */
async function aiKeyPresence(admin: Parameters<typeof workspaceAiKeyStatus>[0], workspaceId: string): Promise<{ anthropic: boolean; openai: boolean; openrouter: boolean }> {
  try {
    const status = await workspaceAiKeyStatus(admin, workspaceId)
    return { anthropic: status.anthropic.configured, openai: status.openai.configured, openrouter: status.openrouter.configured }
  } catch {
    return { anthropic: false, openai: false, openrouter: false }
  }
}

async function linkOriginOrNull(admin: Parameters<typeof workspaceLinkOrigin>[0], workspaceId: string): Promise<string | null> {
  try {
    return await workspaceLinkOrigin(admin, workspaceId)
  } catch {
    return null
  }
}

serve(async (req) => {
  if (req.method === 'OPTIONS') return optionsResponse(req, METHODS)

  try {
    if (req.method !== 'POST') {
      throw new HttpError(405, 'METHOD_NOT_ALLOWED', 'Only POST is allowed')
    }

    const body = await parseJsonObject(req, MAX_SCAN_SAVE_BYTES)
    const action = typeof body.action === 'string' ? body.action : ''
    // A saved scan carries up to 100 ranked podcasts, and a picture its bytes
    // (CLIENT_IMAGE_MAX_BODY_BYTES, the same size); nothing else needs room.
    if (
      action !== 'finder-scan-save'
      && action !== 'image-set'
      && new TextEncoder().encode(JSON.stringify(body)).byteLength > DEFAULT_MAX_BODY_BYTES
    ) {
      throw new HttpError(413, 'BODY_TOO_LARGE', 'Request body is too large')
    }
    let bookingInput: Record<string, string | boolean | null> | null = null
    let bookingId: string | null = null
    const authContext = await requireAuthenticatedUser(req)
    if (!workspaceCredentialIsFresh(authContext)) {
      throw new HttpError(401, 'REAUTHENTICATION_REQUIRED', 'Your sign-in is out of date. Sign out and sign in again to continue')
    }
    const { admin, user, tokenIssuedAt } = authContext
    const workspaceId = requireUuid(body.workspace_id, 'workspace_id')
    let clientId: string | null = null
    let payload: Record<string, string | null> = {}
    let profileBio: string | null = null
    let expectedUpdatedAt: string | null = null
    let sdrProfile: AiSdrProfile = {}
    let expectedSdrProfileUpdatedAt: string | null = null
    let sdrApprovedFields: AiSdrProfileField[] | null = null
    let prospectSlug: string | null = null
    let scanToSave: StoredScanInput | null = null
    let scanId: string | null = null
    let imageChange: ClientImageChange | null = null
    let timeZone: string | null = null

    if (action === 'research-get' || action === 'detail-get' || action === 'sdr-context-get') {
      requireOnlyKeys(body, ['action', 'workspace_id', 'client_id'])
      clientId = requireUuid(body.client_id, 'client_id')
    } else if (action === 'profile-update') {
      requireOnlyKeys(body, ['action', 'workspace_id', 'client_id', 'bio', 'expected_updated_at'])
      clientId = requireUuid(body.client_id, 'client_id')
      profileBio = optionalString(body.bio, 'bio', 20_000)
      expectedUpdatedAt = requireTimestamp(body.expected_updated_at, 'expected_updated_at')
    } else if (action === 'sdr-profile-update') {
      requireOnlyKeys(body, ['action', 'workspace_id', 'client_id', 'ai_sdr_profile', 'approved_fields', 'expected_profile_updated_at'])
      clientId = requireUuid(body.client_id, 'client_id')
      sdrProfile = aiSdrProfile(body.ai_sdr_profile)
      sdrApprovedFields = aiSdrApprovedFields(body.approved_fields)
      expectedSdrProfileUpdatedAt = nullableTimestamp(
        body.expected_profile_updated_at,
        'expected_profile_updated_at',
      )
    } else if (action === 'sdr-profile-draft') {
      requireOnlyKeys(body, ['action', 'workspace_id', 'client_id'])
      clientId = requireUuid(body.client_id, 'client_id')
    } else if (action === 'sdr-mode-set') {
      requireOnlyKeys(body, ['action', 'workspace_id', 'client_id', 'mode'])
      clientId = requireUuid(body.client_id, 'client_id')
    } else if (action === 'finder-scan-save') {
      requireOnlyKeys(body, ['action', 'workspace_id', 'client_id', 'scan'])
      clientId = requireUuid(body.client_id, 'client_id')
      scanToSave = scanInput(body.scan)
    } else if (action === 'finder-scan-list') {
      // No client lists the workspace's most recent scans across clients.
      requireOnlyKeys(body, ['action', 'workspace_id', 'client_id'])
      clientId = body.client_id === undefined || body.client_id === null
        ? null
        : requireUuid(body.client_id, 'client_id')
    } else if (action === 'finder-scan-get') {
      requireOnlyKeys(body, ['action', 'workspace_id', 'scan_id'])
      scanId = requireUuid(body.scan_id, 'scan_id')
    } else if (action === 'list') {
      requireOnlyKeys(body, ['action', 'workspace_id'])
    } else if (action === 'create') {
      requireOnlyKeys(body, ['action', 'workspace_id', 'client'])
      payload = clientPayload(body.client)
    } else if (action === 'update') {
      requireOnlyKeys(body, ['action', 'workspace_id', 'client_id', 'client'])
      clientId = requireUuid(body.client_id, 'client_id')
      payload = clientPayload(body.client)
    } else if (action === 'delete') {
      requireOnlyKeys(body, ['action', 'workspace_id', 'client_id'])
      clientId = requireUuid(body.client_id, 'client_id')
    } else if (action === 'dashboard-slug-rotate') {
      requireOnlyKeys(body, ['action', 'workspace_id', 'client_id'])
      clientId = requireUuid(body.client_id, 'client_id')
    } else if (action === 'prospect-link') {
      // null clears the link; a slug attaches an existing prospect page.
      requireOnlyKeys(body, ['action', 'workspace_id', 'client_id', 'prospect_slug'])
      clientId = requireUuid(body.client_id, 'client_id')
      prospectSlug = body.prospect_slug === null || body.prospect_slug === undefined
        ? null
        : requireString(body.prospect_slug, 'prospect_slug', { max: 120 })
    } else if (action === 'image-set') {
      requireOnlyKeys(body, ['action', 'workspace_id', 'client_id', 'profile_image'])
      clientId = requireUuid(body.client_id, 'client_id')
      imageChange = parseClientImage(body.profile_image)
    } else if (action === 'time-zone-set') {
      requireOnlyKeys(body, ['action', 'workspace_id', 'client_id', 'time_zone'])
      clientId = requireUuid(body.client_id, 'client_id')
      timeZone = optionalTimeZone(body.time_zone)
    } else if (action === 'booking-create') {
      requireOnlyKeys(body, ['action', 'workspace_id', 'client_id', 'booking'])
      clientId = requireUuid(body.client_id, 'client_id')
      bookingInput = bookingPayload(body.booking)
    } else if (action === 'booking-update') {
      requireOnlyKeys(body, ['action', 'workspace_id', 'client_id', 'booking_id', 'booking'])
      clientId = requireUuid(body.client_id, 'client_id')
      bookingId = requireUuid(body.booking_id, 'booking_id')
      bookingInput = bookingPayload(body.booking)
    } else if (action === 'booking-delete') {
      requireOnlyKeys(body, ['action', 'workspace_id', 'client_id', 'booking_id'])
      clientId = requireUuid(body.client_id, 'client_id')
      bookingId = requireUuid(body.booking_id, 'booking_id')
    } else {
      throw new HttpError(400, 'INVALID_ACTION', 'Unknown workspace client action')
    }

    if (action === 'image-set') {
      const access = await requireWorkspaceFeatureAccess(authContext, workspaceId)
      if (!['owner', 'admin', 'platform_admin'].includes(access.role)) {
        throw new HttpError(403, 'WORKSPACE_ACCESS_REQUIRED', 'Workspace manager access is required')
      }
      const images = await applyClientImage(admin, imageChange!, clientId!, workspaceId)
      await writeAudit(admin, {
        workspaceId,
        actorUserId: user.id,
        action: imageChange!.image ? 'client.image.set' : 'client.image.removed',
        entityType: 'client',
        entityId: clientId,
        metadata: { kind: imageChange!.kind },
      })
      return jsonResponse(req, METHODS, 200, { success: true, ...images })
    }

    if (action === 'time-zone-set') {
      const access = await requireWorkspaceFeatureAccess(authContext, workspaceId)
      if (!['owner', 'admin', 'platform_admin'].includes(access.role)) {
        throw new HttpError(403, 'WORKSPACE_ACCESS_REQUIRED', 'Workspace manager access is required')
      }
      const { data: saved, error: saveError } = await admin
        .from('clients')
        .update({ time_zone: timeZone })
        .eq('id', clientId!)
        .eq('workspace_id', workspaceId)
        .select('time_zone')
        .maybeSingle()
      if (saveError) throw new HttpError(500, 'CLIENT_OPERATION_FAILED', 'The time zone could not be saved')
      if (!saved) throw new HttpError(404, 'CLIENT_NOT_FOUND', 'Workspace client not found')
      await writeAudit(admin, {
        workspaceId,
        actorUserId: user.id,
        action: 'client.time_zone.set',
        entityType: 'client',
        entityId: clientId,
        metadata: { time_zone: timeZone },
      })
      return jsonResponse(req, METHODS, 200, { success: true, time_zone: saved.time_zone })
    }

    if (action === 'sdr-profile-draft') {
      const access = await requireWorkspaceFeatureAccess(authContext, workspaceId)
      if (!['owner', 'admin', 'platform_admin'].includes(access.role)) {
        throw new HttpError(403, 'WORKSPACE_ACCESS_REQUIRED', 'Workspace manager access is required')
      }
      const { data: client, error: clientError } = await admin
        .from('clients')
        .select('id, name, bio, website, linkedin_url, ai_sdr_profile')
        .eq('id', clientId!)
        .eq('workspace_id', workspaceId)
        .maybeSingle()
      if (clientError || !client) {
        throw new HttpError(404, 'CLIENT_NOT_FOUND', 'Client not found in this workspace')
      }
      if (typeof client.bio !== 'string' || client.bio.trim().length < 40) {
        throw new HttpError(409, 'CLIENT_BIO_REQUIRED', 'Add a client profile bio first — the draft is built from it')
      }
      const anthropicKey = await resolveTextAiKey(admin, workspaceId)
      if (!anthropicKey) {
        throw new HttpError(500, 'SERVER_MISCONFIGURED', 'AI drafting is not configured')
      }
      // The model chosen for profile drafts on Integrations, else shipped.
      const draftModel = stepModel(await loadWorkspaceAiModels(admin, workspaceId), 'profile_drafts')
      const usedByoKey = anthropicKey.source === 'workspace'
      const draftCharge = await chargeCredits(admin, {
        workspaceId,
        operationType: 'pitch_profile',
        referenceKind: 'sdr_profile_draft',
        referenceId: clientId!,
        idempotencyKey: retryWindowKey(['pitch_profile', clientId]),
        clientId,
        actorUserId: authContext.user.id,
        byoKeyUsed: usedByoKey,
      })

      // Evidence: approved shows and completed research for this client.
      const { data: researched } = await admin
        .from('client_dashboard_podcasts')
        .select('podcast_name, ai_fit_reasons, ai_pitch_angles, research_document')
        .eq('client_id', clientId!)
        .not('ai_analyzed_at', 'is', null)
        .order('updated_at', { ascending: false })
        .limit(3)
      const evidence = (researched ?? []).map((row) => ({
        podcast: row.podcast_name,
        fit_reasons: row.ai_fit_reasons,
        pitch_angles: row.ai_pitch_angles,
        research_excerpt: typeof (row.research_document as { podcast_research?: unknown } | null)?.podcast_research === 'string'
          ? String((row.research_document as { podcast_research: string }).podcast_research).slice(0, 2_000)
          : null,
      }))

      // Credits are taken before the model call so an empty balance never
      // gets a free ride; a draft that never arrives gives them back, but
      // only a fresh charge, never an earlier attempt's replayed debit.
      const refundDraft = async () => {
        if (draftCharge.replayed) return
        await refundCredits(admin, {
          workspaceId,
          entryId: draftCharge.entryId,
          reason: 'SDR profile draft failed after the charge',
        })
      }
      const usage = { input: 0, output: 0 }
      // Everything from the request to a usable draft sits inside one refund
      // path: a network failure, an error status, a body that is not JSON, or
      // a draft with no usable field all give a fresh charge back.
      let fields: Record<string, string> = {}
      try {
        const response = await textAiFetch(anthropicKey, {
          method: 'POST',
          body: JSON.stringify({
            model: draftModel,
            // Thinks by default; see THINKS_BY_DEFAULT in _shared/promptModels.ts.
            // The setting follows the model: only Sonnet 5.5 accepts between_tools.
            ...thinkingFields(draftModel),
            max_tokens: 2_500,
            system: 'You draft podcast-guest AI SDR profiles for booking agencies. Write in the voice of the agency describing their client. Return ONLY a JSON object, no markdown.',
            messages: [{
              role: 'user',
              content: `Draft the AI SDR profile fields for this podcast guest. Return ONLY JSON with these string fields (each 2-5 sentences, concrete, no hype): {"positioning": how to introduce them and what makes them credible, "topics_and_angles": the topics and specific angles they speak on best, "listener_takeaways": what an audience concretely gains, "proof_points": specific numbers/results/credentials worth citing, "ideal_opportunities": which shows and audiences are the best fit, "booking_details": practical booking notes (format preferences, availability, tech setup) — write "To be confirmed with the client" for anything unknown rather than inventing it}.\n\nGUEST:\nName: ${client.name}\nBio: ${String(client.bio).slice(0, 4_000)}\nWebsite: ${client.website ?? 'n/a'}\nLinkedIn: ${client.linkedin_url ?? 'n/a'}\n\nEVIDENCE FROM RESEARCHED SHOWS:\n${JSON.stringify(evidence).slice(0, 6_000)}`,
            }],
          }),
          signal: AbortSignal.timeout(45_000),
        })
        let payloadJson: {
          content?: Array<{ type: string; text?: string }>
          usage?: { input_tokens?: number; output_tokens?: number }
        }
        try {
          payloadJson = await response.json()
        } catch (_error) {
          throw new HttpError(503, 'DRAFT_FAILED', 'The profile draft came back malformed. Try again')
        }
        usage.input = payloadJson?.usage?.input_tokens ?? 0
        usage.output = payloadJson?.usage?.output_tokens ?? 0
        const text = (Array.isArray(payloadJson?.content) ? payloadJson.content : [])
          .find((block) => block?.type === 'text')?.text ?? ''
        let draft: Record<string, unknown> = {}
        try {
          const parsed = JSON.parse(String(text).replace(/^```(?:json)?\s*/u, '').replace(/\s*```$/u, ''))
          if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) draft = parsed
        } catch (_error) {
          throw new HttpError(503, 'DRAFT_FAILED', 'The profile draft came back malformed. Try again')
        }
        const extracted: Record<string, string> = {}
        for (const field of AI_SDR_PROFILE_FIELDS) {
          const value = draft[field]
          if (typeof value === 'string' && value.trim()) extracted[field] = value.trim().slice(0, 4_000)
        }
        if (Object.keys(extracted).length === 0) {
          throw new HttpError(503, 'DRAFT_FAILED', 'The profile draft came back empty. Try again')
        }
        fields = extracted
      } catch (error) {
        await refundDraft()
        if (error instanceof HttpError) throw error
        throw new HttpError(503, 'DRAFT_FAILED', 'The profile draft could not be generated. Try again shortly')
      }
      await logOperationCost(admin, {
        workspaceId,
        operationType: 'pitch_profile',
        usage: { ...textTokenUsage(anthropicKey, usage.input, usage.output)},
        usedByoKey,
        clientId,
        referenceKind: 'sdr_profile_draft',
        referenceId: clientId!,
      })
      return jsonResponse(req, METHODS, 200, { success: true, draft: fields, evidence_shows: evidence.length })
    }

    if (action === 'dashboard-slug-rotate') {
      const access = await requireWorkspaceFeatureAccess(authContext, workspaceId)
      if (!['owner', 'admin', 'platform_admin'].includes(access.role)) {
        throw new HttpError(403, 'WORKSPACE_ACCESS_REQUIRED', 'Workspace manager access is required')
      }
      const { data, error } = await admin.rpc('rotate_client_dashboard_slug_v1', {
        p_workspace_id: workspaceId,
        p_client_id: clientId!,
      })
      if (error) {
        throw new HttpError(500, 'DASHBOARD_SLUG_ROTATE_FAILED', 'The dashboard link could not be regenerated')
      }
      const rotated = data as { dashboard_slug?: string } | null
      if (!rotated?.dashboard_slug) {
        throw new HttpError(500, 'DASHBOARD_SLUG_ROTATE_FAILED', 'The dashboard link could not be regenerated')
      }
      await writeAudit(admin, {
        workspaceId,
        actorUserId: user.id,
        action: 'client.dashboard_slug.rotated',
        entityType: 'client',
        entityId: clientId!,
        metadata: {},
      })
      return jsonResponse(req, METHODS, 200, { dashboard_slug: rotated.dashboard_slug })
    }

    if (action === 'prospect-link') {
      const access = await requireWorkspaceFeatureAccess(authContext, workspaceId)
      if (!['owner', 'admin', 'platform_admin'].includes(access.role)) {
        throw new HttpError(403, 'WORKSPACE_ACCESS_REQUIRED', 'Workspace manager access is required')
      }
      // The slug is a public capability URL. Resolving it inside this
      // workspace is what stops one tenant attaching another tenant's
      // prospect page to their own client and reading it thereafter.
      if (prospectSlug) {
        const { data: prospect, error: prospectError } = await admin
          .from('prospect_dashboards')
          .select('slug')
          .eq('workspace_id', workspaceId)
          .eq('slug', prospectSlug)
          .maybeSingle()
        if (prospectError) {
          throw new HttpError(500, 'PROSPECT_LINK_FAILED', 'The prospect page could not be verified')
        }
        if (!prospect) {
          throw new HttpError(404, 'PROSPECT_NOT_FOUND', 'That prospect page does not belong to this workspace')
        }
      }
      const { error: linkError } = await admin
        .from('clients')
        .update({ prospect_dashboard_slug: prospectSlug, updated_at: new Date().toISOString() })
        .eq('id', clientId!)
        .eq('workspace_id', workspaceId)
      if (linkError) {
        throw new HttpError(500, 'PROSPECT_LINK_FAILED', 'The prospect page could not be linked')
      }
      await writeAudit(admin, {
        workspaceId,
        actorUserId: user.id,
        action: prospectSlug ? 'client.prospect_page.linked' : 'client.prospect_page.unlinked',
        entityType: 'client',
        entityId: clientId!,
        metadata: { prospect_slug: prospectSlug },
      })
      return jsonResponse(req, METHODS, 200, { prospect_dashboard_slug: prospectSlug })
    }

    if (action === 'sdr-profile-update') {
      const access = await requireWorkspaceFeatureAccess(authContext, workspaceId)
      if (!['owner', 'admin', 'platform_admin'].includes(access.role)) {
        throw new HttpError(403, 'WORKSPACE_ACCESS_REQUIRED', 'Workspace manager access is required')
      }
      const { data, error } = await admin.rpc('update_workspace_client_ai_sdr_profile_v2', {
        p_workspace_id: workspaceId,
        p_client_id: clientId!,
        p_profile: sdrProfile,
        p_approved_fields: sdrApprovedFields,
        p_expected_profile_updated_at: expectedSdrProfileUpdatedAt,
        p_actor_user_id: user.id,
        p_token_issued_at: tokenIssuedAt,
      })
      if (error) rpcError(error)
      const updated = data as Record<string, unknown>
      return jsonResponse(req, METHODS, 200, {
        client: {
          ...updated,
          ai_sdr_profile_approved_fields: aiSdrApprovedFieldList(updated.ai_sdr_profile_approved_fields),
          ai_sdr_readiness: aiSdrReadiness(updated.ai_sdr_profile),
        },
      })
    }

    if (action === 'profile-update') {
      const access = await requireWorkspaceFeatureAccess(authContext, workspaceId)
      if (!['owner', 'admin', 'platform_admin'].includes(access.role)) {
        throw new HttpError(403, 'WORKSPACE_ACCESS_REQUIRED', 'Workspace manager access is required')
      }
      const { data, error } = await admin.rpc('update_workspace_client_profile_v1', {
        p_workspace_id: workspaceId,
        p_client_id: clientId!,
        p_bio: profileBio,
        p_expected_updated_at: expectedUpdatedAt!,
        p_actor_user_id: user.id,
        p_token_issued_at: tokenIssuedAt,
      })
      if (error) rpcError(error)
      return jsonResponse(req, METHODS, 200, { client: data })
    }

    if (action === 'booking-create' || action === 'booking-update' || action === 'booking-delete') {
      const access = await requireWorkspaceFeatureAccess(authContext, workspaceId)
      if (!['owner', 'admin', 'platform_admin'].includes(access.role)) {
        throw new HttpError(403, 'WORKSPACE_ACCESS_REQUIRED', 'Workspace manager access is required')
      }
      // Tenancy: the booking is only reachable through a client that belongs
      // to this workspace.
      const { data: ownerClient, error: ownerError } = await admin
        .from('clients')
        .select('id')
        .eq('id', clientId!)
        .eq('workspace_id', workspaceId)
        .maybeSingle()
      if (ownerError || !ownerClient) {
        throw new HttpError(404, 'CLIENT_NOT_FOUND', 'Workspace client not found')
      }

      if (action === 'booking-delete') {
        const { data: deletedRows, error: deleteError } = await admin
          .from('bookings')
          .delete()
          .eq('id', bookingId!)
          .eq('client_id', clientId!)
          .select('id')
        if (deleteError) {
          throw new HttpError(500, 'BOOKING_OPERATION_FAILED', 'The placement could not be removed')
        }
        if (!deletedRows || deletedRows.length === 0) {
          throw new HttpError(404, 'BOOKING_NOT_FOUND', 'That placement no longer exists for this client')
        }
        await writeAudit(admin, {
          workspaceId,
          actorUserId: authContext.user.id,
          action: 'client.booking.deleted',
          entityType: 'client',
          entityId: clientId,
          metadata: { booking_id: bookingId },
        })
        return jsonResponse(req, METHODS, 200, { success: true })
      }

      const columns = 'id,client_id,workspace_id,podcast_id,shortlist_podcast_id,campaign_target_id,podcast_name,podcast_url,host_name,conversation_date,scheduled_date,recording_date,publish_date,status,episode_url,prep_sent,notes,created_at,updated_at'
      const now = new Date().toISOString()
      // Read the prior state before writing so the notifier can tell a real
      // transition from a re-save of a row that was already in that stage.
      let previousStatus: string | null = null
      if (action === 'booking-update') {
        const { data: existing, error: existingError } = await admin
          .from('bookings')
          .select('status')
          .eq('id', bookingId!)
          .eq('client_id', clientId!)
          .maybeSingle()
        if (existingError) {
          throw new HttpError(500, 'BOOKING_OPERATION_FAILED', 'The placement could not be loaded')
        }
        if (!existing) {
          throw new HttpError(404, 'BOOKING_NOT_FOUND', 'That placement no longer exists for this client')
        }
        previousStatus = existing.status ?? null
      }
      const { data: booking, error: bookingError } = action === 'booking-create'
        ? await admin
          .from('bookings')
          .insert({ ...bookingInput, client_id: clientId, workspace_id: workspaceId })
          .select(columns)
          .maybeSingle()
        : await admin
          .from('bookings')
          .update({ ...bookingInput, updated_at: now })
          .eq('id', bookingId!)
          .eq('client_id', clientId!)
          .select(columns)
          .maybeSingle()
      if (bookingError) {
        throw new HttpError(500, 'BOOKING_OPERATION_FAILED', 'The placement could not be saved')
      }
      if (!booking) {
        // The row vanished between the read and the write.
        if (action === 'booking-update') {
          throw new HttpError(404, 'BOOKING_NOT_FOUND', 'That placement no longer exists for this client')
        }
        throw new HttpError(500, 'BOOKING_OPERATION_FAILED', 'The placement could not be saved')
      }
      await writeAudit(admin, {
        workspaceId,
        actorUserId: authContext.user.id,
        action: action === 'booking-create' ? 'client.booking.created' : 'client.booking.updated',
        entityType: 'client',
        entityId: clientId,
        metadata: { booking_id: booking.id, status: booking.status },
      })

      // Tell the client when their placement reaches a stage that matters to
      // them. Best-effort by contract: a mail failure never fails the save,
      // and the send log allows one announcement per stage per day. Stepping
      // back from a later stage is a correction, not a new booking.
      if (booking.status !== previousStatus) {
        const steppedBack = previousStatus === 'recorded' || previousStatus === 'published'
        if (booking.status === 'booked' && !steppedBack) {
          await notifyBookingConfirmed(admin, {
            workspaceId,
            clientId: clientId!,
            bookingId: booking.id,
            podcastName: booking.podcast_name,
            hostName: booking.host_name,
            recordingDate: booking.recording_date || booking.scheduled_date,
          }).catch(() => null)
        } else if (booking.status === 'published') {
          await notifyEpisodePublished(admin, {
            workspaceId,
            clientId: clientId!,
            bookingId: booking.id,
            podcastName: booking.podcast_name,
            episodeUrl: booking.episode_url,
          }).catch(() => null)
        }
      }
      return jsonResponse(req, METHODS, 200, { booking })
    }

    if (action === 'sdr-mode-set') {
      const access = await requireWorkspaceFeatureAccess(authContext, workspaceId)
      if (!['owner', 'admin', 'platform_admin'].includes(access.role)) {
        throw new HttpError(403, 'WORKSPACE_ACCESS_REQUIRED', 'Workspace manager access is required')
      }
      const mode = requireString(body.mode, 'mode', { max: 20 })
      // auto_send was removed on 2026-07-26: no email leaves the platform
      // without a person sending it, so the mode cannot be selected anymore.
      if (!['manual', 'auto_draft'].includes(mode)) {
        throw new HttpError(400, 'INVALID_FIELD', 'mode must be manual or auto_draft')
      }
      // Enforced here, not only in the UI: a client in auto_draft with an
      // incomplete profile is one the tick enrolls and the generator then
      // 409s on — every one of its replies skipped with no operator signal.
      if (mode === 'auto_draft') {
        const { data: profileRow } = await admin
          .from('clients')
          .select('ai_sdr_profile')
          .eq('id', clientId!)
          .eq('workspace_id', workspaceId)
          .maybeSingle()
        if (!aiSdrReadiness(profileRow?.ai_sdr_profile).ready) {
          throw new HttpError(
            409,
            'SDR_PROFILE_NOT_READY',
            'Complete the core AI SDR profile fields before enabling automatic drafting',
          )
        }
      }
      const { data: updated, error: modeError } = await admin
        .from('clients')
        .update({ ai_sdr_mode: mode, updated_at: new Date().toISOString() })
        .eq('id', clientId!)
        .eq('workspace_id', workspaceId)
        .select('id, ai_sdr_mode')
        .maybeSingle()
      if (modeError || !updated) {
        throw new HttpError(500, 'CLIENT_OPERATION_FAILED', 'The AI SDR mode could not be saved')
      }
      await writeAudit(admin, {
        workspaceId,
        actorUserId: authContext.user.id,
        action: 'client.ai_sdr_mode.set',
        entityType: 'client',
        entityId: clientId,
        metadata: { mode },
      })
      return jsonResponse(req, METHODS, 200, { ai_sdr_mode: updated.ai_sdr_mode })
    }

    if (action === 'sdr-context-get') {
      await requireWorkspaceFeatureAccess(authContext, workspaceId)
      const { data: client, error: clientError } = await admin
        .from('clients')
        .select('id,workspace_id,name,status,bio,calendar_link,ai_sdr_profile,ai_sdr_profile_updated_at,ai_sdr_mode')
        .eq('id', clientId!)
        .eq('workspace_id', workspaceId)
        .maybeSingle()

      if (clientError) {
        throw new HttpError(500, 'CLIENT_OPERATION_FAILED', 'The client AI SDR context could not be loaded')
      }
      if (!client || client.workspace_id !== workspaceId) {
        throw new HttpError(404, 'CLIENT_NOT_FOUND', 'Workspace client not found')
      }

      const readiness = aiSdrReadiness(client.ai_sdr_profile)
      return jsonResponse(req, METHODS, 200, {
        context: {
          client_id: client.id,
          workspace_id: client.workspace_id,
          client_name: client.name,
          client_status: client.status,
          approved_guest_profile: client.bio,
          calendar_link: client.calendar_link,
          ai_sdr_profile: client.ai_sdr_profile || {},
          ai_sdr_profile_updated_at: client.ai_sdr_profile_updated_at,
          // A legacy auto_send row reads as auto_draft: drafting still runs
          // for it, but nothing sends and the mode can no longer be chosen.
          ai_sdr_mode: client.ai_sdr_mode === 'auto_send'
            ? 'auto_draft'
            : typeof client.ai_sdr_mode === 'string' ? client.ai_sdr_mode : 'manual',
          readiness,
          safe_to_draft: client.status === 'active' && readiness.ready,
          delivery_authorized: false,
        },
      })
    }

    if (action === 'detail-get') {
      const access = await requireWorkspaceFeatureAccess(authContext, workspaceId)
      const { data: client, error: clientError } = await admin
        .from('clients')
        .select('id,workspace_id,name,email,contact_person,linkedin_url,website,calendar_link,time_zone,status,notes,bio,photo_url,company_logo_url,media_kit_url,prospect_dashboard_slug,dashboard_slug,dashboard_tagline,dashboard_enabled,dashboard_view_count,dashboard_last_viewed_at,portal_access_enabled,portal_last_login_at,portal_invitation_sent_at,password_set_at,password_set_by,ai_sdr_profile,ai_sdr_profile_approved_fields,ai_sdr_profile_updated_at,ai_sdr_mode,created_at,updated_at')
        .eq('id', clientId!)
        .eq('workspace_id', workspaceId)
        .maybeSingle()

      if (clientError) {
        throw new HttpError(500, 'CLIENT_OPERATION_FAILED', 'The workspace client could not be loaded')
      }
      if (!client || client.workspace_id !== workspaceId) {
        throw new HttpError(404, 'CLIENT_NOT_FOUND', 'Workspace client not found')
      }

      const [bookingsResult, onboardingResult, dashboardPodcastsResult, dashboardFeedbackResult, outreachResult] = await Promise.all([
        admin
          .from('bookings')
          .select('id,client_id,workspace_id,podcast_id,shortlist_podcast_id,campaign_target_id,podcast_name,podcast_url,host_name,conversation_date,scheduled_date,recording_date,publish_date,status,episode_url,prep_sent,notes,created_at,updated_at')
          .eq('client_id', clientId!)
          .order('scheduled_date', { ascending: false, nullsFirst: false })
          .order('created_at', { ascending: false })
          .limit(500),
        admin
          .from('workspace_onboarding_instances')
          .select('id,workspace_id,client_id,recipient_name,recipient_email,status,invited_at,started_at,submitted_at,approved_at,updated_at,archived_at')
          .eq('workspace_id', workspaceId)
          .eq('client_id', clientId!)
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle(),
        admin
          .from('client_dashboard_podcasts')
          .select('client_id,podcast_id,ai_analyzed_at,visibility,updated_at')
          .eq('client_id', clientId!)
          .order('updated_at', { ascending: false })
          .limit(1_000),
        admin
          .from('client_podcast_feedback')
          .select('client_id,podcast_id,status,updated_at')
          .eq('client_id', clientId!)
          .order('updated_at', { ascending: false })
          .limit(1_000),
        admin
          .from('outreach_messages')
          .select('client_id,podcast_id,podcast_name,status,sent_at,created_at')
          .eq('client_id', clientId!)
          .order('created_at', { ascending: false })
          .limit(5_000),
      ])

      if (bookingsResult.error) {
        throw new HttpError(500, 'CLIENT_OPERATION_FAILED', 'The client podcast activity could not be loaded')
      }
      if (onboardingResult.error) {
        throw new HttpError(500, 'CLIENT_OPERATION_FAILED', 'The client onboarding status could not be loaded')
      }
      if (dashboardPodcastsResult.error || dashboardFeedbackResult.error) {
        throw new HttpError(500, 'CLIENT_OPERATION_FAILED', 'The client dashboard summary could not be loaded')
      }
      if (outreachResult.error) {
        throw new HttpError(500, 'CLIENT_OPERATION_FAILED', 'The client outreach activity could not be loaded')
      }
      if ((bookingsResult.data || []).some((booking) => booking.client_id !== clientId)) {
        throw new HttpError(500, 'CLIENT_SCOPE_MISMATCH', 'The client podcast activity could not be loaded')
      }
      if (onboardingResult.data && (
        onboardingResult.data.workspace_id !== workspaceId
        || onboardingResult.data.client_id !== clientId
      )) {
        throw new HttpError(500, 'CLIENT_SCOPE_MISMATCH', 'The client onboarding status could not be loaded')
      }
      if (
        (dashboardPodcastsResult.data || []).some((podcast) => podcast.client_id !== clientId)
        || (dashboardFeedbackResult.data || []).some((feedback) => feedback.client_id !== clientId)
      ) {
        throw new HttpError(500, 'CLIENT_SCOPE_MISMATCH', 'The client dashboard summary could not be loaded')
      }
      if ((outreachResult.data || []).some((message) => message.client_id !== clientId)) {
        throw new HttpError(500, 'CLIENT_SCOPE_MISMATCH', 'The client outreach activity could not be loaded')
      }

      const allDashboardPodcasts = dashboardPodcastsResult.data || []
      const dashboardPodcasts = allDashboardPodcasts
        .filter((podcast) => podcast.visibility === 'visible')
      const dashboardPodcastIds = new Set(dashboardPodcasts.map((podcast) => podcast.podcast_id))
      const dashboardFeedbackByPodcast = new Map<string, { status: string | null; updated_at: string | null }>()
      for (const feedback of dashboardFeedbackResult.data || []) {
        if (
          dashboardPodcastIds.has(feedback.podcast_id)
          && !dashboardFeedbackByPodcast.has(feedback.podcast_id)
        ) {
          dashboardFeedbackByPodcast.set(feedback.podcast_id, feedback)
        }
      }
      const dashboardFeedback = Array.from(dashboardFeedbackByPodcast.values())
      const approvedCount = dashboardFeedback.filter((feedback) => feedback.status === 'approved').length
      const rejectedCount = dashboardFeedback.filter((feedback) => feedback.status === 'rejected').length
      const reviewedCount = approvedCount + rejectedCount
      const latestTimestamp = (values: Array<string | null | undefined>): string | null => (
        values.filter((value): value is string => Boolean(value)).sort().at(-1) || null
      )
      const outreachMessages = outreachResult.data || []
      const sentOutreach = outreachMessages.filter((message) => message.status === 'sent')
      const contactedPodcastKeys = new Set(sentOutreach.map((message) => {
        const podcastId = typeof message.podcast_id === 'string' ? message.podcast_id.trim() : ''
        const podcastName = typeof message.podcast_name === 'string'
          ? message.podcast_name.trim().toLowerCase()
          : ''
        return podcastId ? `id:${podcastId}` : podcastName ? `name:${podcastName}` : ''
      }).filter(Boolean))
      // Whether the linked prospect page would actually open. A slug can stay
      // on the client after its page is deactivated or unpublished, and the
      // Sharing tab used to offer that dead link as if it were live.
      let prospectPageLive: boolean | null = null
      if (typeof client.prospect_dashboard_slug === 'string' && client.prospect_dashboard_slug) {
        const { data: prospectPage, error: prospectPageError } = await admin
          .from('prospect_dashboards')
          .select('is_active,content_ready,published_at')
          .eq('workspace_id', workspaceId)
          .eq('slug', client.prospect_dashboard_slug)
          .maybeSingle()
        if (!prospectPageError) {
          prospectPageLive = Boolean(prospectPage?.is_active && prospectPage.content_ready === true && prospectPage.published_at)
        }
      }
      return jsonResponse(req, METHODS, 200, {
        prospect_page_live: prospectPageLive,
        workspace: {
          id: access.workspace.id,
          name: access.workspace.name,
          slug: access.workspace.slug,
          status: access.workspace.status,
          is_default: access.workspace.is_default,
          logo_path: access.workspace.logo_path,
          logo_updated_at: access.workspace.logo_updated_at,
        },
        viewer_role: access.role,
        can_manage: ['owner', 'admin', 'platform_admin'].includes(access.role),
        ai_keys: await aiKeyPresence(admin, workspaceId),
        // The origin the client's share links are built on: the agency's
        // serving primary domain when it has one, otherwise the platform. The
        // same source the onboarding and portal emails use, so a link copied
        // here matches the one the client was emailed. Null only when the
        // platform origin itself is unconfigured; the page then falls back.
        public_base_url: await linkOriginOrNull(admin, workspaceId),
        client: {
          ...clientWithoutSetter(client),
          // Who chose the current password, without naming staff: the client
          // through a setup link or reset, or someone at the agency.
          password_set_source: client.password_set_at
            ? (client.password_set_by === 'self_service_reset' ? 'client' : 'agency')
            : null,
          // A legacy auto_send row reads as auto_draft here exactly as in
          // sdr-context-get: drafting still runs for it, and the raw value
          // rendered as "no mode selected" while the tick was enrolling it.
          ai_sdr_mode: client.ai_sdr_mode === 'auto_send'
            ? 'auto_draft'
            : typeof client.ai_sdr_mode === 'string' ? client.ai_sdr_mode : 'manual',
          ai_sdr_profile_approved_fields: aiSdrApprovedFieldList(client.ai_sdr_profile_approved_fields),
          ai_sdr_readiness: aiSdrReadiness(client.ai_sdr_profile),
        },
        dashboard: {
          configured: Boolean(client.dashboard_slug),
          enabled: Boolean(client.dashboard_slug),
          tagline: client.dashboard_tagline || null,
          view_count: Math.max(0, client.dashboard_view_count || 0),
          last_viewed_at: client.dashboard_last_viewed_at || null,
          podcast_count: dashboardPodcasts.length,
          reviewed_count: reviewedCount,
          approved_count: approvedCount,
          rejected_count: rejectedCount,
          to_review_count: Math.max(0, dashboardPodcasts.length - reviewedCount),
          analyzed_count: dashboardPodcasts.filter((podcast) => Boolean(podcast.ai_analyzed_at)).length,
          last_synced_at: latestTimestamp(allDashboardPodcasts.map((podcast) => podcast.updated_at)),
          last_feedback_at: latestTimestamp(dashboardFeedback.map((feedback) => feedback.updated_at)),
        },
        outreach: {
          initial_emails_sent: sentOutreach.length,
          podcasts_contacted: contactedPodcastKeys.size,
          pending_review_count: outreachMessages.filter((message) => message.status === 'pending_review').length,
          approved_count: outreachMessages.filter((message) => message.status === 'approved').length,
          failed_count: outreachMessages.filter((message) => message.status === 'failed').length,
          last_sent_at: latestTimestamp(sentOutreach.map((message) => message.sent_at || message.created_at)),
        },
        bookings: bookingsResult.data || [],
        onboarding: access.role === 'member' ? null : onboardingResult.data || null,
      })
    }

    if (action === 'research-get') {
      const access = await requireWorkspaceFeatureAccess(authContext, workspaceId)
      // Read without the status filter so the two failures can be told apart.
      // Filtering in the query made a paused client indistinguishable from one
      // that does not exist, and "Active workspace client not found" gave the
      // operator nothing to act on.
      const { data: client, error: clientError } = await admin
        .from('clients')
        .select('id,workspace_id,name,email,website,status,bio,photo_url,updated_at')
        .eq('id', clientId!)
        .eq('workspace_id', workspaceId)
        .maybeSingle()

      if (clientError) {
        throw new HttpError(500, 'CLIENT_OPERATION_FAILED', 'The workspace client could not be loaded')
      }
      if (!client || client.workspace_id !== workspaceId) {
        throw new HttpError(404, 'CLIENT_NOT_FOUND', 'This client is not in this workspace')
      }
      if (client.status !== 'active') {
        throw new HttpError(
          409,
          'CLIENT_NOT_ACTIVE',
          `Research is only available for active clients. ${client.name} is ${client.status}.`,
        )
      }

      const historyTables = [
        'client_dashboard_podcasts',
        'client_podcast_feedback',
        'podcast_outreach_actions',
        'bookings',
      ] as const
      const historyResults = await Promise.all(historyTables.map(async (table) => {
        const podcastIds: string[] = []
        const pageSize = 1_000
        const maximumRows = 5_000
        for (let offset = 0; offset < maximumRows; offset += pageSize) {
          const { data, error } = await admin
            .from(table)
            .select('podcast_id')
            .eq('client_id', clientId!)
            .not('podcast_id', 'is', null)
            .order('created_at', { ascending: false })
            .order('id', { ascending: false })
            .range(offset, offset + pageSize - 1)
          if (error) {
            throw new HttpError(500, 'CLIENT_OPERATION_FAILED', 'The client podcast history could not be loaded')
          }
          podcastIds.push(...(data || [])
            .map((row) => typeof row.podcast_id === 'string' ? row.podcast_id.trim() : '')
            .filter(Boolean))
          if ((data || []).length < pageSize) break
        }
        return podcastIds
      }))

      const existingPodcastIds = Array.from(new Set(
        historyResults.flat(),
      ))

      return jsonResponse(req, METHODS, 200, {
        ai_keys: await aiKeyPresence(admin, workspaceId),
        workspace: {
          id: access.workspace.id,
          name: access.workspace.name,
          slug: access.workspace.slug,
          status: access.workspace.status,
          is_default: access.workspace.is_default,
          logo_path: access.workspace.logo_path,
          logo_updated_at: access.workspace.logo_updated_at,
        },
        client: {
          id: client.id,
          workspace_id: client.workspace_id,
          name: client.name,
          email: client.email,
          website: client.website,
          status: client.status,
          bio: client.bio,
          photo_url: client.photo_url,
          updated_at: client.updated_at,
        },
        existing_podcast_ids: existingPodcastIds,
      })
    }

    if (action === 'finder-scan-save') {
      await requireWorkspaceFeatureAccess(authContext, workspaceId)
      const { data: client, error: clientError } = await admin
        .from('clients')
        .select('id,workspace_id,name')
        .eq('id', clientId!)
        .eq('workspace_id', workspaceId)
        .maybeSingle()
      if (clientError) {
        throw new HttpError(500, 'CLIENT_OPERATION_FAILED', 'The workspace client could not be loaded')
      }
      if (!client || client.workspace_id !== workspaceId) {
        throw new HttpError(404, 'CLIENT_NOT_FOUND', 'This client is not in this workspace')
      }
      const scan = scanToSave!
      const { data: saved, error: saveError } = await admin
        .from('workspace_finder_scans')
        .insert({
          workspace_id: workspaceId,
          client_id: clientId,
          queries: scan.queries,
          filters: scan.filters,
          found_count: scan.found_count,
          match_count: scan.results.length,
          credits_used: scan.credits_used,
          results: scan.results,
          created_by: user.id,
        })
        .select(SCAN_SUMMARY_FIELDS)
        .single()
      if (saveError || !saved) {
        throw new HttpError(500, 'SCAN_SAVE_FAILED', 'The scan could not be saved')
      }
      // Bounded per client. A failed prune leaves extra rows, not a lost scan,
      // so it does not fail the save.
      const { data: stale } = await admin
        .from('workspace_finder_scans')
        .select('id')
        .eq('workspace_id', workspaceId)
        .eq('client_id', clientId!)
        .order('created_at', { ascending: false })
        .range(SCANS_KEPT_PER_CLIENT, SCANS_KEPT_PER_CLIENT + 100)
      const staleIds = (stale || []).map((row) => row.id)
      if (staleIds.length > 0) {
        await admin.from('workspace_finder_scans').delete().eq('workspace_id', workspaceId).in('id', staleIds)
      }
      return jsonResponse(req, METHODS, 201, { scan: { ...saved, client_name: client.name } })
    }

    if (action === 'finder-scan-list') {
      await requireWorkspaceFeatureAccess(authContext, workspaceId)
      let query = admin
        .from('workspace_finder_scans')
        .select(SCAN_SUMMARY_FIELDS)
        .eq('workspace_id', workspaceId)
      if (clientId) query = query.eq('client_id', clientId)
      const { data: scans, error: scansError } = await query
        .order('created_at', { ascending: false })
        .limit(RECENT_SCANS_LIMIT)
      if (scansError) {
        throw new HttpError(500, 'SCAN_LIST_FAILED', 'Recent scans could not be loaded')
      }
      const clientIds = Array.from(new Set((scans || []).map((scan) => scan.client_id)))
      const { data: clients, error: clientsError } = clientIds.length > 0
        ? await admin.from('clients').select('id,name').eq('workspace_id', workspaceId).in('id', clientIds)
        : { data: [], error: null }
      if (clientsError) {
        throw new HttpError(500, 'SCAN_LIST_FAILED', 'Recent scans could not be loaded')
      }
      const names = new Map((clients || []).map((client) => [client.id, client.name]))
      return jsonResponse(req, METHODS, 200, {
        scans: (scans || []).map((scan) => ({ ...scan, client_name: names.get(scan.client_id) ?? null })),
      })
    }

    if (action === 'finder-scan-get') {
      await requireWorkspaceFeatureAccess(authContext, workspaceId)
      const { data: scan, error: scanError } = await admin
        .from('workspace_finder_scans')
        .select(`${SCAN_SUMMARY_FIELDS},filters,results`)
        .eq('id', scanId!)
        .eq('workspace_id', workspaceId)
        .maybeSingle()
      if (scanError) {
        throw new HttpError(500, 'SCAN_LOOKUP_FAILED', 'The scan could not be loaded')
      }
      if (!scan || scan.workspace_id !== workspaceId) {
        throw new HttpError(404, 'SCAN_NOT_FOUND', 'This scan is not in this workspace')
      }
      const { data: client } = await admin
        .from('clients')
        .select('name')
        .eq('id', scan.client_id)
        .eq('workspace_id', workspaceId)
        .maybeSingle()
      return jsonResponse(req, METHODS, 200, { scan: { ...scan, client_name: client?.name ?? null } })
    }

    if (action === 'list') {
      // Settings and the setup checklist need this read during payment recovery.
      // Operational mutations below still require the subscription entitlement.
      await requireWorkspaceFeatureAccess(authContext, workspaceId, { billingRecovery: true })
      const { data: clients, error: clientsError } = await admin
        .from('clients')
        .select('id,workspace_id,name,email,contact_person,linkedin_url,website,status,notes,ai_sdr_profile,ai_sdr_profile_approved_fields,ai_sdr_profile_updated_at,created_at,updated_at')
        .eq('workspace_id', workspaceId)
        .order('name', { ascending: true })
        .order('id', { ascending: true })

      if (clientsError) {
        throw new HttpError(500, 'CLIENT_OPERATION_FAILED', 'The workspace clients could not be loaded')
      }
      if ((clients || []).some((client) => client.workspace_id !== workspaceId)) {
        throw new HttpError(500, 'CLIENT_SCOPE_MISMATCH', 'The workspace clients could not be loaded')
      }
      return jsonResponse(req, METHODS, 200, {
        clients: (clients || []).map((client) => {
          const readiness = aiSdrReadiness(client.ai_sdr_profile)
          const brief = hostBriefApproval(client.ai_sdr_profile, client.ai_sdr_profile_approved_fields)
          const { ai_sdr_profile: _profile, ai_sdr_profile_approved_fields: _approved, ...summary } = client
          return {
            ...summary,
            ai_sdr_profile_ready: readiness.ready,
            ai_sdr_profile_completed_fields: readiness.completed_fields,
            ai_sdr_profile_total_fields: readiness.total_fields,
            host_brief: brief,
          }
        }),
      })
    }

    // The RPC validates actor/tenant ownership, but subscription entitlement
    // belongs to this boundary. The remaining actions are create/update/delete.
    const writeAccess = await requireWorkspaceFeatureAccess(authContext, workspaceId)
    // An email change wipes the portal (the credential lifecycle trigger), so
    // an update has to know whether the email moved to provision it again.
    let previousEmail: string | null = null
    if (action === 'update') {
      const { data: before } = await admin
        .from('clients')
        .select('email')
        .eq('id', clientId!)
        .eq('workspace_id', workspaceId)
        .maybeSingle()
      previousEmail = typeof before?.email === 'string' ? before.email : null
    }
    const { data, error } = await admin.rpc('workspace_client_operation_v2', {
      p_action: action,
      p_workspace_id: workspaceId,
      p_client_id: clientId,
      p_payload: payload,
      p_actor_user_id: user.id,
      p_token_issued_at: tokenIssuedAt,
    })

    if (error) rpcError(error)

    // Every client with an email gets a portal from the start: on create, and
    // again after an edit that changed the email (which switched it off). It
    // carries no password, so it admits nobody until a setup link is used.
    // The client is already saved, so a refusal is reported, never thrown.
    let portal: { status: ClientPortalEnableStatus } | undefined
    const saved = data as { id?: string; email?: string | null } | null
    const emailChanged = action === 'update'
      && normalizedEmail(previousEmail) !== normalizedEmail(saved?.email ?? null)
    if (
      (action === 'create' || emailChanged)
      && typeof saved?.id === 'string'
      && normalizedEmail(saved.email ?? null)
    ) {
      // Portal access is the owner's call (manage-client-portal-password
      // allows owner and platform_admin only). An admin who could switch it on
      // by setting an email could point a client at an address they hold and
      // take the portal over through a reset, so theirs stays off.
      const status: ClientPortalEnableStatus = PORTAL_PROVISIONING_ROLES.has(writeAccess.role)
        ? await enableClientPortalAccess(admin, workspaceId, saved.id)
        : 'owner_required'
      portal = { status }
      if (status === 'enabled') {
        await writeAudit(admin, {
          workspaceId,
          actorUserId: user.id,
          action: 'client.portal_access.enabled',
          entityType: 'client',
          entityId: saved.id,
          metadata: { trigger: action === 'create' ? 'client_created' : 'email_changed' },
        })
      }
    }

    return jsonResponse(req, METHODS, action === 'create' ? 201 : 200, {
      success: true,
      client: portal && (portal.status === 'enabled' || portal.status === 'already_enabled')
        ? { ...(data as Record<string, unknown>), portal_access_enabled: true }
        : data,
      ...(portal ? { portal } : {}),
    })
  } catch (error) {
    return errorResponse(req, METHODS, error)
  }
})
