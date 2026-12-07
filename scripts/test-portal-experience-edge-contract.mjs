import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const edge = readFileSync('supabase/functions/portal-experience/index.ts', 'utf8')
const config = readFileSync('supabase/config.toml', 'utf8')
const manifest = readFileSync('docs/invite-only-edge-manifest.json', 'utf8')
const app = readFileSync('src/App.tsx', 'utf8')
const portalLayout = readFileSync('src/components/portal/PortalLayout.tsx', 'utf8')
const portalService = readFileSync('src/services/clientPortal.ts', 'utf8')

// Auth: a valid client-scoped portal session, or the explicit
// platform-admin impersonation path — never workspace auth.
// The portal is served from tenant custom domains, so the preflight warms the
// origin allowlist before answering with the shared CORS handling.
assert.match(edge, /if \(req\.method === 'OPTIONS'\) \{[\s\S]{0,400}?ensureWorkspaceOriginAllowed\(createAdminClient\(\), req\)[\s\S]{0,100}?return optionsResponse\(req, METHODS\)/u)
assert.match(edge, /ensureWorkspaceOriginAllowed\(admin, req\)/u)
assert.match(edge, /requireOnlyKeys\(body, \['clientId', 'sessionToken', 'addon_request', 'calendar_event', 'delete_event_id', 'notifications_enabled', 'notification_preferences', 'profile_image'\]\)/u)
// Pictures: read-only previews cannot change them, writes are rate limited and
// land on the authenticated client, and only an upload may exceed the 4 KB cap.
assert.match(edge, /wantsChange = \[[^\]]*'profile_image'\]/u)
assert.match(edge, /portal-image:\$\{clientId\}[\s\S]{0,700}?applyClientImage\(admin, change, clientId\)/u)
assert.match(edge, /body\.profile_image === undefined[\s\S]{0,120}?DEFAULT_MAX_BODY_BYTES[\s\S]{0,60}?BODY_TOO_LARGE/u)
// Add-on requests are recorded before any notification is attempted, and the
// notification failure never fails the request.
assert.match(edge, /from\('client_portal_activity_log'\)[\s\S]*?action: 'addon_request'/u)
assert.match(edge, /hashPortalSessionToken\(sessionToken\)/u)
assert.match(edge, /\.from\('client_portal_sessions'\)[\s\S]*?\.eq\('session_token', sessionTokenHash\)[\s\S]*?\.eq\('client_id', clientId\)[\s\S]*?\.gt\('expires_at', new Date\(\)\.toISOString\(\)\)/u)
assert.match(edge, /client\?\.portal_access_enabled[\s\S]*?workspace\?\.status !== 'active'[\s\S]*?INVALID_PORTAL_SESSION/u)
assert.match(edge, /await requirePlatformAdmin\(req\)/u)

// Every table read is scoped to the authenticated client.
const clientScopedReads = edge.match(/\.eq\('client_id', clientId\)/gu) ?? []
assert.ok(clientScopedReads.length >= 6, 'all portal reads must be scoped to the client')

// Client-safe payload: no operator-only or outreach-sensitive fields.
for (const forbidden of [
  'operator_notes',
  'research_document',
  'contact_email',
  'pitch_body',
  'pitch_subject',
  'api_key',
  'last_error',
]) {
  assert.ok(!edge.includes(forbidden), `portal-experience must never select ${forbidden}`)
}

// The guest profile is only exposed once the workspace approved it.
assert.match(edge, /pitchProfileResult\.data\?\.approved_at/u)

// Review counts only consider shortlist podcasts visible to the client — but
// the filter moved into code, because the same rows also enrich bookings, and
// filtering the query stripped artwork and audience from any booking whose
// shortlist row was later archived.
assert.match(edge, /const visibleRows = shortlistRows\.filter\(\(row\) => row\.visibility === 'visible'\)/u)
assert.match(edge, /for \(const row of shortlistRows\) \{/u)
// Client-created events carry no scheduled_date; nulls-first keeps them inside
// the 500-row window instead of making them the first rows silently dropped.
assert.match(edge, /nullsFirst: true/u)

// Outreach activity: internal failures never reach the client, and only
// aggregate engagement counts are exposed — never message content.
assert.match(edge, /if \(status === 'failed'\) return null/u)
assert.match(edge, /select\('id,shortlist_podcast_id,podcast_name,status,launched_at,lead_staged_at,first_contact_at,last_contact_at,last_activity_at,email_open_count,email_reply_count'\)/u)
// A pitch added straight into the sending campaign never sets launched_at, so
// the stage must read lead_staged_at too: written and waiting to send is
// "queued", and only an email the platform reports makes it "contacted".
assert.match(edge, /const queuedAt = stagedAt \?\? launchedAt/u)
assert.match(edge, /: \{ stage: 'queued', sentAt: null, queuedAt \}/u)
// Stage totals are counted before the list is capped, and returned, so the
// page's numbers stay exact past two hundred shows.
assert.match(edge, /outreachPipeline\[journey\.stage\] = [\s\S]{0,2500}?\.slice\(0, 200\)/u)
assert.match(edge, /outreach_pipeline: outreachPipeline,/u)
// The client's "emailed" date comes from the first send, which never moves —
// last_contact_at advances with every follow-up and made the date creep.
assert.match(edge, /const firstContactAt = stringOrNull\(row\.first_contact_at\)/u)
assert.match(edge, /const sentAt = launchedAt \?\? firstContactAt/u)
// Reach rides along from the shortlist row that is already loaded.
assert.match(edge, /audience_size: shortlist \? positiveNumber\(shortlist\.audience_size\) : null/u)

// Release plumbing.
assert.match(config, /\[functions\.portal-experience\]\nverify_jwt = false/u)
assert.ok(manifest.includes('"portal-experience"'), 'portal-experience must be in the release manifest')

// The milestone emails are answerable: the client can switch them off, and
// the switch is a boolean scoped to their own row.
assert.match(edge, /notifications_enabled must be true or false/u)
assert.match(
  edge,
  /\.from\('clients'\)\s*\n\s*\.update\(\{ notifications_enabled: body\.notifications_enabled \}\)\s*\n\s*\.eq\('id', clientId\)/u,
)


// Client-added calendar events: creation is flagged, removal is restricted to
// the client's own entries, and the write surface is bounded.
assert.match(edge, /created_by_client: true/u)
assert.match(edge, /delete_event_id[\s\S]*?\.eq\('client_id', clientId\)[\s\S]*?\.eq\('created_by_client', true\)/u)
assert.match(edge, /EVENT_LIMIT_REACHED/u)

// The portal is what a client sees of the agency they already pay. Selling
// them clip packages inside it put the agency's own client in a shop, under
// the agency's brand, on the agency's domain — so the surface is gone rather
// than merely unlinked, and the route redirects because links to it are
// already out in emails.
assert.doesNotMatch(portalLayout, /\/portal\/addons/u, 'the portal nav must not offer add-ons')
assert.doesNotMatch(portalLayout, /Add-ons/u)
assert.doesNotMatch(portalService, /requestPortalAddon/u, 'the portal must not be able to request an upsell')
assert.match(app, /path="\/portal\/addons"[\s\S]{0,400}Navigate to="\/portal\/dashboard"/u)

// Add-on requests email the workspace owner, so they are rate limited per
// client (failing closed) and capped over the client's lifetime. The daily
// slot is reserved only after the request is recorded, and a refused or
// failed reservation withdraws the row, so a failed insert never uses a slot.
const addonBranch = edge.slice(edge.indexOf('if (body.addon_request !== undefined)'))
assert.match(edge, /const ADDON_REQUEST_DAILY_LIMIT = 5/u)
assert.match(edge, /import \{ reservePublicRate \} from '\.\.\/_shared\/publicRateLimit\.ts'/u)
assert.match(addonBranch, /ADDON_REQUEST_LIFETIME_LIMIT[\s\S]*?from\('client_portal_activity_log'\)\s*\.insert[\s\S]*?if \(logError \|\| !logRow\)[\s\S]*?reservePublicRate\(admin, \[\{\s*bucket: `portal-addon:\$\{clientId\}`[\s\S]*?ADDON_REQUEST_RATE_LIMITED/u)
assert.match(addonBranch, /catch \{\s*await withdrawRequest\(\)\s*throw new HttpError\(503, 'ADDON_REQUEST_FAILED'/u)
assert.match(addonBranch, /if \(!addonAllowed\) \{\s*await withdrawRequest\(\)\s*throw new HttpError\(429, 'ADDON_REQUEST_RATE_LIMITED'/u)

// Client-entered links are http(s) only, checked at write time.
assert.match(edge, /parsed\.protocol !== 'http:' && parsed\.protocol !== 'https:'/u)
assert.match(edge, /episode_url: kind === 'release' \? httpUrlOrNull\(event\.episode_url, 'episode_url'\) : null/u)
assert.match(edge, /podcast_url: httpUrlOrNull\(event\.podcast_url, 'podcast_url'\)/u)

// A team member's portal preview is a real session, but read-only: every
// change the function accepts is refused for it, before any write runs.
const previewGuard = edge.slice(edge.indexOf('const isPreviewSession'), edge.indexOf("if (body.notifications_enabled !== undefined)"))
assert.match(previewGuard, /session\.user_agent\.startsWith\('workspace-preview:'\)/u)
for (const key of ['addon_request', 'calendar_event', 'delete_event_id', 'notifications_enabled']) {
  assert.match(previewGuard, new RegExp(`'${key}'`, 'u'), `preview sessions must not be able to send ${key}`)
}
assert.match(previewGuard, /throw new HttpError\(403, 'PORTAL_PREVIEW_READ_ONLY'/u)


// Show cards and prep kit: only the client-facing analysis, never the
// operator's fit score or reasoning.
for (const operatorOnly of ['fit_score', 'fit_reasoning', 'fit_concerns']) {
  assert.ok(!edge.includes(operatorOnly), `portal-experience must never read ${operatorOnly}`)
}
assert.match(edge, /\.select\('id,ai_fit_reasons,ai_pitch_angles,ai_clean_description,demographics,publisher_name'\)\s*\.eq\('client_id', clientId\)/u)
assert.match(edge, /\.select\('id,ai_fit_reasons'\)\s*\.eq\('client_id', clientId\)/u)
// A rating travels only with its count and source.
assert.match(edge, /count > 0\s*\?\s*\{ value: [^}]*count, source: 'Apple Podcasts' \}\s*:\s*null/u)
// Reply outcomes come through the address-free SQL function, and a missing
// function costs the outcomes, not the overview.
assert.match(edge, /admin\.rpc\('portal_target_reply_outcomes_v1', \{ p_client_id: clientId \}\)\s*\.then\(\(\{ data, error \}\) => \(error \? \[\]/u)
// Started before the first round, so it must never be left rejecting.
assert.match(edge, /const outcomeRowsPromise[\s\S]{0,400}?\.catch\(\(\) => \[\]\)/u)
const migration = readFileSync('supabase/migrations/20261206000400_portal_reply_outcomes.sql', 'utf8')
assert.match(migration, /RETURNS TABLE \(target_id UUID, interest_value INTEGER\)/u)
assert.match(migration, /WHERE target\.client_id = p_client_id/u)
// Interest is per workspace and address; an address shared with another
// client's target must never surface that client's outcome.
assert.match(migration, /AND NOT EXISTS \([\s\S]*?other\.workspace_id = target\.workspace_id[\s\S]*?other\.normalized_contact_email = target\.normalized_contact_email[\s\S]*?other\.client_id <> target\.client_id/u)
assert.match(migration, /REVOKE ALL ON FUNCTION public\.portal_target_reply_outcomes_v1\(UUID\) FROM PUBLIC, anon, authenticated;/u)

// Email preferences: preview sessions cannot change them, only known kinds
// are accepted, and a change merges into what is stored.
assert.match(edge, /const wantsChange = \[[^\]]*'notification_preferences', 'profile_image'\]/u)
assert.match(edge, /NOTIFICATION_PREFERENCE_KEYS\.includes\(key\) \|\| typeof changes\[key\] !== 'boolean'/u)
assert.match(edge, /const merged = \{ \.\.\.notificationPreferences\(current\.notification_preferences\), \.\.\.changes \}/u)
const notify = readFileSync('supabase/functions/_shared/clientNotify.ts', 'utf8')
assert.match(notify, /if \(!clientWantsKind\(client\.notification_preferences, kind\)\) return null/u)
for (const kind of ['shortlist_ready', 'booking_confirmed', 'episode_published']) {
  assert.ok(notify.includes(`resolveRecipient(admin, input.workspaceId, input.clientId, '${kind}')`), `${kind} must honour its preference`)
}

console.log('Portal Experience Edge contract checks passed')
