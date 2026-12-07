import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const edge = readFileSync('supabase/functions/workspace-clients/index.ts', 'utf8')
// Billing recovery can still read the client list for settings/checklists,
// while the service-role mutation RPC must be preceded by entitlement checks.
assert.match(edge, /if \(action === 'list'\) \{[\s\S]{0,300}?await requireWorkspaceFeatureAccess\(authContext, workspaceId, \{ billingRecovery: true \}\)/u)
// The entitlement check precedes the write; only the pre-update email read
// (which decides whether an edit re-provisions the portal) sits between them.
assert.match(edge, /await requireWorkspaceFeatureAccess\(authContext, workspaceId\)\s+(?:\/\/[^\n]*\s+)*let previousEmail: string \| null = null\s+if \(action === 'update'\) \{\s+const \{ data: before \} = await admin\s+\.from\('clients'\)\s+\.select\('email'\)\s+\.eq\('id', clientId!\)\s+\.eq\('workspace_id', workspaceId\)\s+\.maybeSingle\(\)\s+previousEmail = [^\n]*\n\s+\}\s+const \{ data, error \} = await admin\.rpc\('workspace_client_operation_v2'/u)
// A client with an email gets a passwordless portal on create, and again when
// an edit changes the email; a refusal is reported, never thrown.
assert.match(edge, /\(action === 'create' \|\| emailChanged\)[\s\S]*?enableClientPortalAccess\(admin, workspaceId, saved\.id\)/u)
assert.match(edge, /\.\.\.\(portal \? \{ portal \} : \{\}\)/u)
// Only roles that may manage portal access provision one; an admin who sets
// an email must not be able to switch a portal on and reset their way in.
assert.match(edge, /const PORTAL_PROVISIONING_ROLES = new Set\(\['owner', 'platform_admin'\]\)/u)
assert.match(edge, /PORTAL_PROVISIONING_ROLES\.has\(writeAccess\.role\)\s+\? await enableClientPortalAccess\(admin, workspaceId, saved\.id\)\s+: 'owner_required'/u)
const portalAccessShared = readFileSync('supabase/functions/_shared/clientPortalAccess.ts', 'utf8')
assert.match(portalAccessShared, /\.update\(\{ portal_access_enabled: true \}\)/u)
assert.doesNotMatch(portalAccessShared, /client_portal_credentials|password_verifier|hashPortalPassword/u)
assert.match(portalAccessShared, /code === '23505'\) return 'email_in_use'/u)
// Re-enabling never revives a setup or reset link issued for an earlier email.
assert.match(portalAccessShared, /from\('client_portal_reset_tokens'\)\s+\.delete\(\)\s+\.eq\('client_id', clientId\)[\s\S]*?\.update\(\{ portal_access_enabled: true \}\)/u)
// Staff identity behind a password stays server-side.
assert.match(edge, /password_set_source: client\.password_set_at/u)
assert.match(edge, /\.\.\.clientWithoutSetter\(client\)/u)
const exportEdge = readFileSync('supabase/functions/export-to-google-sheets/index.ts', 'utf8')
const shortlistEdge = readFileSync('supabase/functions/workspace-client-shortlist/index.ts', 'utf8')
const researchBatchAuth = readFileSync('supabase/functions/_shared/researchBatchAuth.ts', 'utf8')
const publicDashboardEdge = readFileSync('supabase/functions/public-client-dashboard/index.ts', 'utf8')
const portalBrandingShared = readFileSync('supabase/functions/_shared/portalBranding.ts', 'utf8')
const clientPodcastsEdge = readFileSync('supabase/functions/get-client-podcasts/index.ts', 'utf8')
const portalPasswordEdge = readFileSync('supabase/functions/manage-client-portal-password/index.ts', 'utf8')
// Setup links, invitations and previews switch a portal on without planting a
// placeholder password (which made the page report a password nobody chose).
assert.doesNotMatch(portalPasswordEdge, /const placeholder|placeholderHash/u)
assert.match(portalPasswordEdge, /if \(action === 'enable'\) \{\s+(?:\/\/[^\n]*\s+)*requireOnlyKeys\(body, \['action', 'workspace_id', 'client_id'\]\)/u)
const config = readFileSync('supabase/config.toml', 'utf8')
const migration = readFileSync(
  'supabase/migrations/20260722000100_subagency_workspace_foundation.sql',
  'utf8',
)
const forwardMigration = readFileSync(
  'supabase/migrations/20260722000200_platform_owner_workspace_management.sql',
  'utf8',
)
const shortlistMigration = readFileSync(
  'supabase/migrations/20260723000400_client_shortlist_editor.sql',
  'utf8',
)
const ownerPasswordMigration = readFileSync(
  'supabase/migrations/20260723000500_workspace_owner_password_management.sql',
  'utf8',
)
const portalPasswordRepairMigration = readFileSync(
  'supabase/migrations/20260723000600_fix_client_portal_password_management.sql',
  'utf8',
)
const clientBrandingMigration = readFileSync(
  'supabase/migrations/20260723000700_workspace_client_branding.sql',
  'utf8',
)
const dashboardAlwaysLiveMigration = readFileSync(
  'supabase/migrations/20260724000200_client_dashboards_always_live.sql',
  'utf8',
)
const clientProfileEditingMigration = readFileSync(
  'supabase/migrations/20260724000400_workspace_client_profile_editing.sql',
  'utf8',
)
const clientAiSdrProfileMigration = readFileSync(
  'supabase/migrations/20260725000200_client_ai_sdr_profiles.sql',
  'utf8',
)
const clientBriefApprovalsMigration = readFileSync(
  'supabase/migrations/20261028000100_client_brief_approvals_and_name_cleanup.sql',
  'utf8',
)

function shortlistActionSource(action) {
  const marker = `    if (action === '${action}') {`
  const start = shortlistEdge.indexOf(marker)
  assert.notEqual(start, -1, `Missing shortlist action: ${action}`)
  const next = shortlistEdge.indexOf("\n    if (action === '", start + marker.length)
  return shortlistEdge.slice(start, next === -1 ? undefined : next)
}

assert.match(edge, /if \(req\.method === 'OPTIONS'\) return optionsResponse\(req, METHODS\)/u)
assert.match(edge, /return errorResponse\(req, METHODS, error\)/u)
assert.match(edge, /const authContext = await requireAuthenticatedUser\(req\)/u)
assert.match(edge, /if \(!workspaceCredentialIsFresh\(authContext\)\)/u)
assert.match(edge, /const workspaceId = requireUuid\(body\.workspace_id, 'workspace_id'\)/u)
assert.match(edge, /if \(action === 'research-get' \|\| action === 'detail-get' \|\| action === 'sdr-context-get'\)[\s\S]*?clientId = requireUuid\(body\.client_id, 'client_id'\)/u)
assert.match(edge, /action === 'profile-update'[\s\S]*?requireOnlyKeys\(body, \['action', 'workspace_id', 'client_id', 'bio', 'expected_updated_at'\]\)[\s\S]*?optionalString\(body\.bio, 'bio', 20_000\)/u)
assert.match(edge, /action === 'sdr-profile-update'[\s\S]*?requireOnlyKeys\(body, \['action', 'workspace_id', 'client_id', 'ai_sdr_profile', 'approved_fields', 'expected_profile_updated_at'\]\)[\s\S]*?aiSdrProfile\(body\.ai_sdr_profile\)[\s\S]*?aiSdrApprovedFields\(body\.approved_fields\)/u)
assert.match(edge, /if \(action === 'profile-update'\)[\s\S]*?await requireWorkspaceFeatureAccess\(authContext, workspaceId\)[\s\S]*?\['owner', 'admin', 'platform_admin'\]\.includes\(access\.role\)[\s\S]*?admin\.rpc\('update_workspace_client_profile_v1'/u)
assert.match(edge, /if \(action === 'sdr-profile-update'\)[\s\S]*?await requireWorkspaceFeatureAccess\(authContext, workspaceId\)[\s\S]*?\['owner', 'admin', 'platform_admin'\]\.includes\(access\.role\)[\s\S]*?admin\.rpc\('update_workspace_client_ai_sdr_profile_v2'[\s\S]*?p_approved_fields: sdrApprovedFields/u)
assert.match(edge, /if \(action === 'sdr-context-get'\)[\s\S]*?await requireWorkspaceFeatureAccess\(authContext, workspaceId\)[\s\S]*?\.eq\('id', clientId!\)[\s\S]*?\.eq\('workspace_id', workspaceId\)[\s\S]*?safe_to_draft: client\.status === 'active' && readiness\.ready,[\s\S]*?delivery_authorized: false/u)
assert.match(edge, /if \(action === 'detail-get'\)[\s\S]*?await requireWorkspaceFeatureAccess\(authContext, workspaceId\)/u)
assert.match(edge, /if \(action === 'dashboard-slug-rotate'\)[\s\S]*?await requireWorkspaceFeatureAccess\(authContext, workspaceId\)[\s\S]*?\['owner', 'admin', 'platform_admin'\]\.includes\(access\.role\)[\s\S]*?admin\.rpc\('rotate_client_dashboard_slug_v1'[\s\S]*?writeAudit\(admin/u)
assert.match(edge, /\.from\('clients'\)[\s\S]*?\.eq\('id', clientId!\)[\s\S]*?\.eq\('workspace_id', workspaceId\)/u)
assert.match(edge, /\.from\('bookings'\)[\s\S]*?\.eq\('client_id', clientId!\)[\s\S]*?\.limit\(500\)/u)
assert.match(edge, /\.from\('workspace_onboarding_instances'\)[\s\S]*?\.eq\('workspace_id', workspaceId\)[\s\S]*?\.eq\('client_id', clientId!\)/u)
assert.match(edge, /\.from\('client_dashboard_podcasts'\)[\s\S]*?\.eq\('client_id', clientId!\)[\s\S]*?\.limit\(1_000\)/u)
assert.match(edge, /\.from\('client_podcast_feedback'\)[\s\S]*?\.eq\('client_id', clientId!\)[\s\S]*?\.limit\(1_000\)/u)
assert.match(edge, /\.from\('outreach_messages'\)[\s\S]*?\.eq\('client_id', clientId!\)[\s\S]*?\.limit\(5_000\)/u)
assert.match(edge, /viewer_role: access\.role,[\s\S]*?can_manage: \['owner', 'admin', 'platform_admin'\]\.includes\(access\.role\),[\s\S]*?dashboard: \{[\s\S]*?podcast_count: dashboardPodcasts\.length,[\s\S]*?reviewed_count: reviewedCount,[\s\S]*?outreach: \{[\s\S]*?initial_emails_sent: sentOutreach\.length,[\s\S]*?podcasts_contacted: contactedPodcastKeys\.size,[\s\S]*?bookings: bookingsResult\.data \|\| \[\],[\s\S]*?onboarding: access\.role === 'member' \? null : onboardingResult\.data \|\| null/u)
assert.doesNotMatch(edge, /portal_password/u)
assert.match(edge, /const historyTables = \[[\s\S]*?'client_dashboard_podcasts',[\s\S]*?'client_podcast_feedback',[\s\S]*?'podcast_outreach_actions',[\s\S]*?'bookings'/u)
assert.match(edge, /\.range\(offset, offset \+ pageSize - 1\)/u)
assert.match(edge, /existing_podcast_ids: existingPodcastIds/u)
assert.doesNotMatch(edge, /dashboard-visibility-update|set_workspace_client_dashboard_visibility_v1/u)
assert.match(edge, /admin\.rpc\('workspace_client_operation_v2', \{[\s\S]*?p_action: action,[\s\S]*?p_workspace_id: workspaceId,[\s\S]*?p_client_id: clientId,[\s\S]*?p_payload: payload,[\s\S]*?p_actor_user_id: user\.id,[\s\S]*?p_token_issued_at: tokenIssuedAt/u)
assert.match(edge, /message\.includes\('active workspace staff'\)/u)
assert.match(edge, /message\.includes\('active selected workspace'\)/u)
assert.doesNotMatch(edge, /PREVIEW_READ_ONLY|preview is read-only/u)
assert.match(config, /\[functions\.workspace-clients\]\s+verify_jwt = true/u)
assert.doesNotMatch(edge, /\.select\([^\n]*google_sheet_url/u)

// Ordinary requests still require a user session. The worker alternative must
// authenticate its secret and bind the context to one live, leased job/action.
assert.match(shortlistEdge, /const authContext = await researchBatchAuth\(req, body\) \?\? await requireAuthenticatedUser\(req\)/u)
assert.match(researchBatchAuth, /const jobId = req\.headers\.get\('x-research-job'\)\s+if \(!jobId\) return null/u)
assert.match(researchBatchAuth, /const secret = Deno\.env\.get\('RESEARCH_TICK_SECRET'\)\s+if \(!secret \|\| !\(await secretsMatch\(req\.headers\.get\('x-research-secret'\) \?\? '', secret\)\)\) throw new HttpError\(401,/u)
assert.match(researchBatchAuth, /\.from\('client_research_jobs'\)\.select\('\*'\)\.eq\('id',\s*jobId\)\.eq\('status',\s*'running'\)\.eq\('lease', req\.headers\.get\('x-research-lease'\)\)\.single\(\)/u)
assert.match(researchBatchAuth, /if \(error \|\| !job \|\| Date\.now\(\)-Date\.parse\(job\.leased_at\)>600000[\s\S]*?throw new HttpError\(403,'INVALID_JOB'/u)
for (const field of ['workspace_id', 'client_id', 'shortlist_podcast_id']) {
  assert.ok(researchBatchAuth.includes(`body.${field} !== job.${field}`), `batch must bind ${field}`)
}
assert.match(researchBatchAuth, /body\.action !== \(job\.phase === 'research' \? 'research-run' : 'pitch-generate'\) \|\| body\.relationship_acknowledged === true/u)
assert.match(researchBatchAuth, /\(body\.continue_token \?\? null\) !== job\.continue_token/u)
assert.match(researchBatchAuth, /admin\.auth\.admin\.getUserById\(job\.actor_id\)[\s\S]*?if \(userError \|\| !data\.user\) throw new HttpError\(403,/u)
assert.match(researchBatchAuth, /tokenIssuedAt:job\.actor_issued_at, tokenAppMetadata:job\.actor_metadata/u)
// A pitch-only batch starts in the pitch phase, tied to the research it writes from,
// and never queues a show that already has campaign copy or a current draft.
assert.match(shortlistEdge, /requireOnlyKeys\(body,\['action','workspace_id','client_id','shortlist_podcast_ids','mode','rewrite'\]\)/u)
assert.match(shortlistEdge, /\.\.\.\(pitchOnly \? \{kind:'pitch',phase:'pitch',research_run_started_at:researchRun\} : \{\}\)/u)
assert.match(shortlistEdge, /if \(progress\?\.status !== 'completed'\) reason = 'Research is not complete/u)
assert.match(shortlistEdge, /else if \(pitchedIds\.has\(row\.id\)\) reason = 'A pitch is already written for this show'/u)
// A pitch-only job whose research was re-run while it waited is skipped, not written against the wrong run.
assert.match(shortlistEdge, /if \(batchJob\?\.kind === 'pitch'\) \{[\s\S]{0,500}?saveBatch\(\{status:'skipped',message:'Research changed after this pitch was queued; queue it again'\}\)/u)
// The polled list carries no emails or saved model outputs; one draft is read on demand, scoped to the workspace and client.
assert.match(shortlistEdge, /if \(body\.slim === true\) \{[\s\S]{0,400}?pitch_steps,pitch_subject:pitch->>subject/u)
assert.match(shortlistEdge, /action === 'research-batch-draft'[\s\S]{0,300}?\.eq\('id',requireUuid\(body\.job_id,'job_id'\)\)\.eq\('workspace_id',workspaceId\)\.eq\('client_id',clientId\)/u)
// The whole selection's relationships are read once, and judged by the rule a single show uses.
assert.match(shortlistEdge, /const refusal = relationshipRefusal\(relationship, acknowledged\)\s+if \(refusal\) throw refusal/u)
assert.match(shortlistEdge, /if \(!reason\) reason = relationshipRefusal\(relationships\.get\(row\.podcast_id\), false\)\?\.message \?\? null/u)
// Rewrite is a pitch-only option: it replaces a batch draft, never campaign copy, and never queues a show with no draft.
assert.match(shortlistEdge, /if \(body\.rewrite !== undefined && \(body\.rewrite !== true \|\| !pitchOnly\)\) throw new HttpError\(400,'INVALID_BATCH'/u)
assert.match(shortlistEdge, /else if \(rewrite && !draftRuns\.has\(row\.id\)\) reason = 'No draft to rewrite/u)
assert.ok(shortlistEdge.indexOf("reason = 'A pitch is already written for this show'") < shortlistEdge.indexOf("reason = 'No draft to rewrite"), 'campaign copy is checked before a rewrite is allowed')
// Follow-up layout is checked in code, so a rewritten prompt cannot ship one-block follow-ups unflagged.
assert.match(shortlistEdge, /flags\.push\(\.\.\.followUpFormatFlags\('follow_up_1', sequence\.follow_up_1 \?\? ''\), \.\.\.followUpFormatFlags\('follow_up_2', sequence\.follow_up_2 \?\? ''\)\)/u)
// Who to greet is the writer's decision: it is given the evidence, the audit leaves the greeting to it
// (except a greeting to a known guest), and a revision that blanks the chosen name has it put back.
assert.match(shortlistEdge, /const greetingEvidence = greetingEvidenceBlock\(\{\s+hostName: operatorHostName \?\? \(typeof pitchCatalogRow\?\.host_name === 'string' \? pitchCatalogRow\.host_name : null\),\s+operatorEntered: operatorHostName !== null,/u)
assert.match(shortlistEdge, /recipientsPromptBlock\(pitchRecipients\),\s+greetingEvidence,/u)
assert.match(shortlistEdge, /The greeting line is the writer's decision, made from the <greeting> section/u)
assert.match(shortlistEdge, /email_1: keepWriterGreeting\(writtenSequence\.email_1, sequence\.email_1\),/u)
assert.doesNotMatch(shortlistEdge, /restoreHostGreeting|resolveGreetingName\(/u)
// An audit answer that will not parse is already checkpointed; it must not fail the job on every retry.
assert.match(shortlistEdge, /if \(auditRaw !== null\) try \{/u)
assert.match(shortlistEdge, /!rewrite && draftRuns\.has\(row\.id\) && \(!researchRun \|\| draftRuns\.get\(row\.id\) === researchRun\)\) reason = /u)
assert.match(shortlistEdge, /if \(!workspaceCredentialIsFresh\(authContext\)\)/u)
assert.match(shortlistEdge, /const access = await requireWorkspaceFeatureAccess\(authContext, workspaceId\)[\s\S]*?requireManager\(access\)/u)
assert.match(shortlistEdge, /\.from\('clients'\)[\s\S]*?\.eq\('id', clientId\)[\s\S]*?\.eq\('workspace_id', workspaceId\)/u)
assert.match(shortlistEdge, /if \(action === 'list'\)[\s\S]*?if \(action === 'catalog-search'\)[\s\S]*?if \(action === 'add'\)[\s\S]*?if \(action === 'update'\)[\s\S]*?if \(action === 'reorder-featured'\)/u)
assert.match(shortlistEdge, /archived_at = visibility === 'archived'[\s\S]*?archived_by = visibility === 'archived'/u)

// Keyword-only searches must not require an OpenAI account. Only semantic
// searches resolve a tenant key; there is no platform-key fallback.
const catalogSearchAction = shortlistActionSource('catalog-search')
assert.match(catalogSearchAction, /const wantsEmbedding = query\.length >= 3 && isSemanticSearchEnabled\(\)/u)
assert.match(catalogSearchAction, /const searchEmbedding = wantsEmbedding\s+\? await generatePodcastSearchEmbedding\(query, await resolveAiKey\(authContext\.admin, workspaceId, 'openai'\)\)\s+: null/u)
assert.match(catalogSearchAction, /p_query_embedding: queryEmbedding/u)

// Every pitch-preparation path checks the canonical podcast relationship
// before a credit charge or external provider call. Prior history requires an
// explicit acknowledgement; do-not-contact remains non-overridable.
const episodesEnsureAction = shortlistActionSource('episodes-ensure')
const researchRunAction = shortlistActionSource('research-run')
const emailSearchAction = shortlistActionSource('email-search-run')
const pitchGenerateAction = shortlistActionSource('pitch-generate')
assert.match(shortlistEdge, /async function preflightPodcastRelationship[\s\S]*?PODCAST_SUPPRESSED[\s\S]*?RELATIONSHIP_REVIEW_REQUIRED/u)
for (const actionSource of [episodesEnsureAction, researchRunAction, emailSearchAction, pitchGenerateAction]) {
  assert.match(actionSource, /preflightPodcastRelationship\([\s\S]*?body\.relationship_acknowledged === true/u)
}
assert.ok(episodesEnsureAction.indexOf('preflightPodcastRelationship(') < episodesEnsureAction.indexOf('ensureEpisodesCaptured('))
assert.ok(researchRunAction.indexOf('preflightPodcastRelationship(') < researchRunAction.indexOf('chargeCredits('))
assert.ok(researchRunAction.indexOf('preflightPodcastRelationship(') < researchRunAction.indexOf('ensureEpisodesCaptured('))
assert.ok(emailSearchAction.indexOf('preflightPodcastRelationship(') < emailSearchAction.indexOf('resolveTextAiKey('))
assert.ok(emailSearchAction.indexOf('preflightPodcastRelationship(') < emailSearchAction.indexOf('findBlitzEmail('))
assert.ok(pitchGenerateAction.indexOf('preflightPodcastRelationship(') < pitchGenerateAction.indexOf('chargeCredits('))
assert.ok(pitchGenerateAction.indexOf('preflightPodcastRelationship(') < pitchGenerateAction.indexOf('runResearchPrompt('))
assert.match(pitchGenerateAction, /ACTIVE CONVERSATION[\s\S]*?RESEARCH_PROMPT_DEFAULTS\.write_email\.content[\s\S]*?ACTIVE CONVERSATION[\s\S]*?PODCAST_RELATIONSHIP_BLOCKED/u)

// Research pipeline executor: relationship preflight and charge before
// provider calls, stale-lock 409, progress written before the prompt chain,
// results persisted with metering.
assert.match(shortlistEdge, /if \(action === 'research-run'\)[\s\S]*?requireOnlyKeys\(body, \['action', 'workspace_id', 'client_id', 'shortlist_podcast_id', 'relationship_acknowledged'\]\)/u)
assert.match(shortlistEdge, /RESEARCH_ALREADY_RUNNING/u)
assert.match(shortlistEdge, /RESEARCH_STALE_LOCK_MS = 3 \* 60 \* 1000/u)
// completed_stages seeded from the interrupted attempt rather than emptied: a
// run the platform killed partway is continued, and the steps already ticked
// off on screen must stay ticked instead of reappearing as work still to do.
assert.match(shortlistEdge, /const anthropicKey = await resolveTextAiKey\(authContext\.admin, workspaceId\)[\s\S]*?writeProgress\(\{\s*\n\s*status: 'running',\s*\n\s*current_stage: 'podcast_profile',\s*\n\s*completed_stages: resumedStages,\s*\n\s*\}\)[\s\S]*?ensureEpisodesCaptured\(/u)
// The charge sits between the required-field gate and the first model call.
//
// It used to come first, before the episode capture. It cannot any more:
// whether this podcast HAS the field a stage requires is only knowable once
// the capture has been read, so the gate needs the capture and the charge
// needs the gate. The cost of that ordering is one cached Podscan capture for
// a podcast that then blocks; the benefit is never billing an Anthropic run
// for a podcast that could never have produced one.
assert.match(
  shortlistEdge,
  /await gateStage\('podcast_research'\)\s*\n\s*await chargeCredits\(authContext\.admin, \{[\s\S]*?operationType: 'research_run'[\s\S]*?byoKeyUsed,[\s\S]*?\}\)[\s\S]*?const researchReport = savedReport \?\? await runStage\('podcast_research'/u,
)
assert.match(shortlistEdge, /from\('workspace_research_prompts'\)[\s\S]*?RESEARCH_PROMPT_DEFAULTS\[promptId\]\.content/u)
assert.match(shortlistEdge, /ai_clean_description: cleanDescription,[\s\S]*?ai_analyzed_at: completedAt,[\s\S]*?research_document:[\s\S]*?research_progress:[\s\S]*?status: 'completed'/u)
assert.match(shortlistEdge, /await logOperationCost\(authContext\.admin, \{[\s\S]*?operationType: 'research_run'[\s\S]*?podscanCalls: 1/u)

// Contact discovery uses the workspace-selected Claude/OpenAI key and platform Blitz, without app credits.
assert.match(emailSearchAction, /resolveTextAiKey\(authContext\.admin, workspaceId\)/u)
assert.match(emailSearchAction, /CLAUDE_KEY_REQUIRED/u)
assert.match(emailSearchAction, /resolveAiKey\(authContext\.admin, workspaceId, 'blitz'\)/u)
assert.doesNotMatch(emailSearchAction, /Deno\.env\.get\('BLITZ_API_KEY'\)/u)
assert.match(emailSearchAction, /EMAIL_SEARCH_ALREADY_RUNNING/u)
assert.match(emailSearchAction, /discoverHostLinkedin\(/u)
assert.match(emailSearchAction, /findBlitzEmail\(blitzKey, profile\)/u)
assert.match(emailSearchAction, /p_provider: 'blitz', p_provider_reference: profile/u)
assert.match(emailSearchAction, /claim.eq\('email_unlock_progress', JSON.stringify\(previous\)\)/u)
assert.doesNotMatch(emailSearchAction, /chargeCredits\(|instantlyRequest|buildEmailCandidates/u)
assert.match(emailSearchAction, /credit_cost: 0/u)
assert.ok(emailSearchAction.indexOf('CLAUDE_KEY_REQUIRED') < emailSearchAction.indexOf('const startedAt'))

const waterfallMigration = readFileSync('supabase/migrations/20260726000600_email_waterfall.sql', 'utf8')
assert.match(waterfallMigration, /ADD COLUMN IF NOT EXISTS email_unlock_progress JSONB/u)
assert.match(waterfallMigration, /\('email_unlock_verify', 1, now\(\)\)/u)

// Autopilot: settings actions are manager-scoped via the shared action gate,
// and the tick function is secret-gated, claims one client optimistically,
// respects min_score/max_weekly_adds, and never duplicates shortlist rows.
assert.match(shortlistEdge, /if \(action === 'autopilot-get'\)[\s\S]*?from\('client_autopilot_settings'\)/u)
assert.match(shortlistEdge, /if \(action === 'autopilot-set'\)[\s\S]*?maxWeeklyAdds < 1 \|\| maxWeeklyAdds > 15/u)

// Research inspector: read-only, scoped to one shortlist podcast, and pitch
// generation maps the stored transcript excerpt and recent guest name.
assert.match(shortlistEdge, /if \(action === 'research-inspect'\)[\s\S]*?requireOnlyKeys\(body, \['action', 'workspace_id', 'client_id', 'shortlist_podcast_id'\]\)/u)
assert.match(shortlistEdge, /episode_transcript_excerpt: captured\?\.transcript \? captured\.transcript\.slice\(0, 2_000\) : null/u)
assert.match(shortlistEdge, /recent_guest_name: recentGuestName,/u)
assert.match(shortlistEdge, /episode_transcript: typeof researchDocument\.episode_transcript_excerpt === 'string'/u)
const autopilotEdge = readFileSync('supabase/functions/client-autopilot-tick/index.ts', 'utf8')
// Constant-time: a plain !== leaks the secret byte by byte through timing.
assert.match(autopilotEdge, /secretsMatch\(presentedSecret, secret\)/u)
assert.doesNotMatch(autopilotEdge, /!== secret/u)
assert.match(autopilotEdge, /\.eq\('next_run_at', due\.next_run_at\)/u)
assert.match(autopilotEdge, /entry\.score >= due\.min_score/u)
assert.match(autopilotEdge, /\.slice\(0, due\.max_weekly_adds\)/u)
assert.match(autopilotEdge, /onConflict: 'client_id,podcast_id', ignoreDuplicates: true/u)
assert.match(autopilotEdge, /merge_global_podcast_catalog_batch_v1/u)
// A malformed episode link is refused on save: the email would be lost.
assert.match(readFileSync('supabase/functions/workspace-clients/index.ts', 'utf8'), /if \(episodeInput && !episodeUrl\) \{\s+throw new HttpError\(400, 'INVALID_FIELD'/u)
// Shows autopilot adds are announced to the client, best-effort.
assert.match(autopilotEdge, /if \(added > 0\) \{\s+await notifyShortlistReady\(admin, \{[\s\S]*?\}\)\.catch\(\(\) => null\)/u)
// Saving settings reschedules only when autopilot is switched on; any other
// save keeps the existing schedule instead of buying a fresh run.
assert.match(shortlistEdge, /const startsNow = body\.enabled && \(!existingSettings \|\| existingSettings\.enabled !== true\)/u)
assert.match(shortlistEdge, /\.\.\.\(startsNow \? \{ next_run_at: new Date\(\)\.toISOString\(\), last_run_error: null \} : \{\}\)/u)
// A failed run records why and retries soon instead of losing the week, and a
// failed catalog merge is a failure rather than silence (20261011000300).
assert.match(autopilotEdge, /const \{ error: mergeError \} = await admin\.rpc\('merge_global_podcast_catalog_batch_v1'/u)
assert.match(autopilotEdge, /if \(mergeError\) throw new CatalogMergeError/u)
assert.match(autopilotEdge, /await recordFailure\(classifyFailure\(error\)\)/u)
assert.match(autopilotEdge, /error\.code === 'INSUFFICIENT_CREDITS'[\s\S]*?retryMs: ACTION_RETRY_MS/u)
assert.match(autopilotEdge, /error\.code === 'BILLING_UNAVAILABLE'[\s\S]*?retryMs: TRANSIENT_RETRY_MS/u)
assert.match(autopilotEdge, /error instanceof AnthropicError[\s\S]*?retryMs: TRANSIENT_RETRY_MS/u)
assert.match(autopilotEdge, /if \(!anthropicKey\) \{\s+await recordFailure\(/u)
assert.match(autopilotEdge, /last_run_error: failure\.message/u)
const reviewFixMigration = readFileSync('supabase/migrations/20261011000300_review_fixes_refunds_autopilot_primary_domain.sql', 'utf8')
assert.match(reviewFixMigration, /ALTER TABLE public\.client_autopilot_settings\s+ADD COLUMN IF NOT EXISTS last_run_error TEXT;/u)
const autopilotMigration = readFileSync('supabase/migrations/20260726000700_client_autopilot.sql', 'utf8')
assert.match(autopilotMigration, /REFERENCES public\.clients\(workspace_id, id\) ON DELETE CASCADE/u)
assert.match(autopilotMigration, /ENABLE ROW LEVEL SECURITY/u)
assert.match(autopilotMigration, /cron\.schedule\(/u)
// 20261008000100: autopilot settings, the allowance gate and the legacy
// public buckets are no longer reachable from browser roles.
const grantHardening = readFileSync('supabase/migrations/20261008000100_tighten_grants_and_portal_auth.sql', 'utf8')
assert.match(grantHardening, /REVOKE ALL PRIVILEGES ON TABLE public\.client_autopilot_settings FROM PUBLIC, anon, authenticated;/u)
assert.match(grantHardening, /GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public\.client_autopilot_settings TO service_role;/u)
assert.match(grantHardening, /REVOKE ALL ON FUNCTION public\.workspace_allowance_is_payable\(UUID\) FROM PUBLIC, anon, authenticated;/u)
assert.match(grantHardening, /DROP POLICY IF EXISTS "Public read access to client assets" ON storage\.objects;/u)
assert.match(grantHardening, /DROP POLICY IF EXISTS "Public read access for prospect images" ON storage\.objects;/u)
assert.match(grantHardening, /DROP POLICY IF EXISTS "Authenticated users can upload prospect images" ON storage\.objects;/u)
assert.match(grantHardening, /DROP POLICY IF EXISTS "Authenticated users can delete prospect images" ON storage\.objects;/u)
assert.doesNotMatch(grantHardening, /FOR SELECT\s+TO (public|anon)/u)
assert.match(shortlistEdge, /authContext\.admin\s*\.from\('client_autopilot_settings'\)/u)
assert.doesNotMatch(readFileSync('src/services/clientShortlist.ts', 'utf8'), /from\('client_autopilot_settings'\)/u)

// Deno prompt defaults must stay in sync with the canonical docs JSON.
const denoDefaults = readFileSync('supabase/functions/_shared/researchPromptDefaults.ts', 'utf8')
// Booking writes: manager-gated, tenancy-checked through the owning client,
// and the status set matches the placement lifecycle.
const clientsEdge = readFileSync('supabase/functions/workspace-clients/index.ts', 'utf8')
assert.match(clientsEdge, /const BOOKING_STATUSES = \[[\s\S]*?'conversation_started'[\s\S]*?'published'[\s\S]*?\]/u)
assert.match(clientsEdge, /action === 'booking-create' \|\| action === 'booking-update' \|\| action === 'booking-delete'[\s\S]*?WORKSPACE_ACCESS_REQUIRED/u)
assert.match(clientsEdge, /booking-create[\s\S]*?\.from\('clients'\)[\s\S]*?\.eq\('workspace_id', workspaceId\)/u)
assert.match(clientsEdge, /\.from\('bookings'\)[\s\S]*?\.eq\('client_id', clientId!\)/u)
assert.match(clientsEdge, /client\.booking\.(?:created|updated|deleted)/u)

const canonicalPrompts = JSON.parse(readFileSync('docs/pitch-research-prompts.json', 'utf8'))
for (const [promptId, prompt] of Object.entries(canonicalPrompts.prompts)) {
  assert.ok(denoDefaults.includes(`id: '${promptId}'`), `Deno defaults missing prompt ${promptId}`)
  assert.ok(
    denoDefaults.includes(JSON.stringify(prompt.content)),
    `Deno defaults content out of sync for prompt ${promptId}`,
  )
  // The system field was never checked here, and this mirror is the one the
  // run actually executes. find_topics carries its hardest requirement — that
  // the answer ends with the machine-readable angles block — in `system` and
  // nowhere else, so a hand edit to that string passed the whole gate while
  // silently demoting every run to the cheaper fallback angles.
  assert.ok(
    denoDefaults.includes(JSON.stringify(prompt.system)),
    `Deno defaults system prompt out of sync for prompt ${promptId}`,
  )
}
assert.doesNotMatch(shortlistEdge, /\.from\('client_dashboard_podcasts'\)\.delete\(/u)
assert.match(shortlistEdge, /podscan_email/u)
assert.match(shortlistEdge, /rpc\('reorder_client_shortlist_featured_v1'/u)
assert.match(config, /\[functions\.workspace-client-shortlist\]\s+verify_jwt = true/u)

assert.match(portalPasswordEdge, /const tenantScoped = Object\.hasOwn\(body, 'workspace_id'\)/u)
assert.match(portalPasswordEdge, /const authContext = await requireAuthenticatedUser\(req\)/u)
assert.match(portalPasswordEdge, /if \(!workspaceCredentialIsFresh\(authContext\)\)/u)
assert.match(portalPasswordEdge, /await requireWorkspaceFeatureAccess\(authContext, workspaceId\)/u)
assert.match(portalPasswordEdge, /PASSWORD_MANAGER_ROLES\.has\(access\.role\)/u)
assert.match(portalPasswordEdge, /p_client_id: clientId,[\s\S]*?p_workspace_id: workspaceId,[\s\S]*?p_password_hash: passwordHash,[\s\S]*?p_actor_user_id: user\.id,[\s\S]*?p_token_issued_at: tokenIssuedAt/u)
assert.doesNotMatch(portalPasswordEdge, /password:\s*(?:password|body\.password)[,}]/u)
assert.match(config, /\[functions\.manage-client-portal-password\]\s+verify_jwt = true/u)
assert.match(ownerPasswordMigration, /CREATE OR REPLACE FUNCTION public\.manage_client_portal_password\([\s\S]*?p_workspace_id UUID[\s\S]*?p_token_issued_at BIGINT/u)
assert.match(ownerPasswordMigration, /actor_role NOT IN \('owner', 'platform_admin'\)/u)
assert.match(ownerPasswordMigration, /client\.workspace_id = p_workspace_id/u)
assert.match(ownerPasswordMigration, /password_verifier = EXCLUDED\.password_verifier/u)
assert.match(ownerPasswordMigration, /portal_password = NULL/u)
assert.doesNotMatch(ownerPasswordMigration, /portal_password\s*=\s*p_/u)
assert.match(portalPasswordRepairMigration, /IF workspace_is_default THEN/u)
assert.match(portalPasswordRepairMigration, /membership\.role = 'owner'/u)
assert.match(portalPasswordRepairMigration, /workspace_staff_actor_role_v1\([\s\S]*?p_workspace_id,[\s\S]*?p_actor_user_id,[\s\S]*?p_token_issued_at,[\s\S]*?true/u)
assert.ok(
  portalPasswordRepairMigration.includes(
    '[A-Za-z0-9+/]{22}==\\$[A-Za-z0-9+/]{43}=',
  ),
)
assert.doesNotMatch(portalPasswordRepairMigration, /\{(?:32|[0-9]+),256\}/u)
assert.match(portalPasswordRepairMigration, /NOTIFY pgrst, 'reload schema'/u)

assert.match(shortlistMigration, /ADD COLUMN IF NOT EXISTS visibility TEXT NOT NULL DEFAULT 'visible'/u)
assert.match(shortlistMigration, /CHECK \(visibility IN \('visible', 'hidden', 'archived'\)\)/u)
assert.match(shortlistMigration, /CREATE OR REPLACE FUNCTION public\.reorder_client_shortlist_featured_v1/u)
assert.match(shortlistMigration, /SECURITY DEFINER[\s\S]*?SET search_path = public, pg_temp/u)
assert.match(shortlistMigration, /REVOKE ALL ON FUNCTION public\.reorder_client_shortlist_featured_v1\(UUID, TEXT\[\]\)[\s\S]*?FROM PUBLIC, anon, authenticated/u)
assert.match(shortlistMigration, /GRANT EXECUTE ON FUNCTION public\.reorder_client_shortlist_featured_v1\(UUID, TEXT\[\]\)[\s\S]*?TO service_role/u)

assert.match(clientPodcastsEdge, /DATABASE PATH - querying the curated client list/u)
assert.match(clientPodcastsEdge, /\.eq\('visibility', 'visible'\)[\s\S]*?\.order\('is_featured'/u)
assert.doesNotMatch(clientPodcastsEdge, /select\('id,name,bio,google_sheet_url/u)
assert.doesNotMatch(clientPodcastsEdge, /\.from\('client_dashboard_podcasts'\)[\s\S]*?\.delete\(\)/u)
assert.match(publicDashboardEdge, /\.eq\('visibility', 'visible'\)/u)
assert.match(publicDashboardEdge, /workspace:workspaces!clients_workspace_id_fkey\(id,name,status,logo_path,logo_updated_at\)/u)
assert.match(publicDashboardEdge, /import \{ loadWorkspacePresentation \} from '\.\.\/_shared\/portalBranding\.ts'/u)
assert.match(portalBrandingShared, /\.select\('client_brand_name,client_brand_primary_color,client_brand_accent_color'\)/u)
assert.match(portalBrandingShared, /brandSchemaUnavailable\(canonicalBrandError\)/u)
assert.match(portalBrandingShared, /\.from\('workspace_audit_log'\)[\s\S]*?\.eq\('action', 'workspace\.branding\.client_identity_updated'\)/u)
assert.match(portalBrandingShared, /name: presentedWorkspaceName\(metadata\?\.client_brand_name \?\? workspace\.name\)/u)
assert.match(portalBrandingShared, /primary_color: presentedWorkspaceColor[\s\S]*?accent_color: presentedWorkspaceColor/u)
assert.match(publicDashboardEdge, /if \(action === 'metadata'\)[\s\S]*?dashboard_tagline: dashboard\.dashboard_tagline,[\s\S]*?workspace: dashboard\.workspace,[\s\S]*?if \(action === 'get'\)[\s\S]*?record_public_client_dashboard_view/u)
// A view is recorded once per caller per dashboard per hour, not per request.
assert.match(publicDashboardEdge, /if \(action === 'get'\)[\s\S]*?shouldRecordPublicView\(admin, req, 'client', dashboard\.id\)[\s\S]*?record_public_client_dashboard_view/u)
// Public feedback writes are throttled before the upsert and the approval nudge.
assert.match(publicDashboardEdge, /if \(action === 'feedback_upsert'\)[\s\S]*?enforcePublicFeedbackRate\(admin, req, 'client', dashboard\.id\)[\s\S]*?\.from\('client_podcast_feedback'\)[\s\S]*?notifyWorkspaceOfApprovals/u)
assert.match(clientBrandingMigration, /client_brand_name TEXT/u)
assert.match(clientBrandingMigration, /client_brand_primary_color TEXT/u)
assert.match(clientBrandingMigration, /client_brand_accent_color TEXT/u)
assert.match(clientBrandingMigration, /WITH latest_compatibility_brand AS[\s\S]*?workspace\.branding\.client_identity_updated[\s\S]*?workspace\.client_brand_name IS NULL/u)
assert.match(dashboardAlwaysLiveMigration, /UPDATE public\.clients[\s\S]*?SET dashboard_enabled = true[\s\S]*?dashboard_slug IS NOT NULL/u)
assert.match(dashboardAlwaysLiveMigration, /UPDATE public\.client_dashboard_podcasts[\s\S]*?visibility = 'archived'[\s\S]*?WHERE visibility = 'hidden'/u)
assert.match(dashboardAlwaysLiveMigration, /CHECK \(visibility IN \('visible', 'archived'\)\)/u)
assert.match(dashboardAlwaysLiveMigration, /CHECK \(dashboard_slug IS NULL OR dashboard_enabled\)/u)
assert.match(dashboardAlwaysLiveMigration, /DROP FUNCTION IF EXISTS public\.set_workspace_client_dashboard_visibility_v1/u)
assert.match(clientProfileEditingMigration, /CREATE OR REPLACE FUNCTION public\.update_workspace_client_profile_v1\([\s\S]*?p_workspace_id UUID[\s\S]*?p_client_id UUID[\s\S]*?p_expected_updated_at TIMESTAMPTZ[\s\S]*?SECURITY DEFINER[\s\S]*?SET search_path = ''/u)
assert.match(clientProfileEditingMigration, /workspace_staff_actor_role_v1\([\s\S]*?true[\s\S]*?actor_role NOT IN \('owner', 'admin', 'platform_admin'\)/u)
assert.match(clientProfileEditingMigration, /client\.id = p_client_id[\s\S]*?client\.workspace_id = p_workspace_id[\s\S]*?current_updated_at IS DISTINCT FROM p_expected_updated_at/u)
assert.match(clientProfileEditingMigration, /'workspace\.client\.profile_updated'[\s\S]*?'previous_character_count'[\s\S]*?'character_count'[\s\S]*?'cleared'/u)
assert.match(clientProfileEditingMigration, /REVOKE ALL ON FUNCTION public\.update_workspace_client_profile_v1\([\s\S]*?FROM PUBLIC, anon, authenticated, service_role;[\s\S]*?GRANT EXECUTE[\s\S]*?TO service_role;/u)
assert.match(clientAiSdrProfileMigration, /ADD COLUMN IF NOT EXISTS ai_sdr_profile JSONB NOT NULL DEFAULT '\{\}'::JSONB/u)
assert.match(clientAiSdrProfileMigration, /CREATE OR REPLACE FUNCTION public\.update_workspace_client_ai_sdr_profile_v1\([\s\S]*?p_expected_profile_updated_at TIMESTAMPTZ[\s\S]*?SECURITY DEFINER[\s\S]*?SET search_path = ''/u)
assert.match(clientAiSdrProfileMigration, /p_profile - ARRAY\[[\s\S]*?'positioning'[\s\S]*?'booking_details'[\s\S]*?\]::TEXT\[\] <> '\{\}'::JSONB/u)
assert.doesNotMatch(clientAiSdrProfileMigration, /char_length\(p_profile::TEXT\)/u, 'valid per-field maxima must not be rejected because of JSON key overhead')
assert.match(clientAiSdrProfileMigration, /current_profile_updated_at IS DISTINCT FROM p_expected_profile_updated_at[\s\S]*?client\.ai_sdr_profile_updated_at IS NOT DISTINCT FROM p_expected_profile_updated_at/u)
assert.match(clientAiSdrProfileMigration, /'workspace\.client\.ai_sdr_profile_updated'[\s\S]*?'completed_fields'[\s\S]*?'ready'[\s\S]*?'cleared'/u)
assert.match(clientAiSdrProfileMigration, /REVOKE ALL ON FUNCTION public\.update_workspace_client_ai_sdr_profile_v1\([\s\S]*?FROM PUBLIC, anon, authenticated, service_role;[\s\S]*?GRANT EXECUTE[\s\S]*?TO service_role;/u)
// Section approvals: existing text starts approved, a changed section loses
// its approval unless the same save approves it, and only managers write.
assert.match(clientBriefApprovalsMigration, /ADD COLUMN IF NOT EXISTS ai_sdr_profile_approved_fields TEXT\[\] NOT NULL DEFAULT/u)
assert.match(clientBriefApprovalsMigration, /CHECK \(ai_sdr_profile_approved_fields <@ ARRAY\[/u)
assert.match(clientBriefApprovalsMigration, /CREATE OR REPLACE FUNCTION public\.update_workspace_client_ai_sdr_profile_v2\([\s\S]*?p_approved_fields TEXT\[\][\s\S]*?SECURITY DEFINER[\s\S]*?SET search_path = ''/u)
assert.match(clientBriefApprovalsMigration, /workspace_staff_actor_role_v1\([\s\S]*?true[\s\S]*?actor_role NOT IN \('owner', 'admin', 'platform_admin'\)/u)
assert.match(clientBriefApprovalsMigration, /COALESCE\(p_approved_fields, ARRAY\([\s\S]*?IS NOT DISTINCT FROM \(normalized_profile ->> field\)/u)
assert.match(clientBriefApprovalsMigration, /current_profile_updated_at IS DISTINCT FROM p_expected_profile_updated_at[\s\S]*?client\.ai_sdr_profile_updated_at IS NOT DISTINCT FROM p_expected_profile_updated_at/u)
assert.match(clientBriefApprovalsMigration, /REVOKE ALL ON FUNCTION public\.update_workspace_client_ai_sdr_profile_v2\([\s\S]*?FROM PUBLIC, anon, authenticated, service_role;[\s\S]*?GRANT EXECUTE[\s\S]*?TO service_role;/u)
assert.match(clientBriefApprovalsMigration, /CREATE TRIGGER clients_clean_name[\s\S]*?BEFORE INSERT OR UPDATE OF name ON public\.clients/u)
assert.match(clientBriefApprovalsMigration, /UPDATE public\.clients\s+SET name = public\.clean_client_name_v1\(name\)/u)
assert.match(edge, /ai_sdr_profile,ai_sdr_profile_approved_fields,ai_sdr_profile_updated_at/u)

assert.doesNotMatch(shortlistEdge, /'hidden'/u)
assert.doesNotMatch(publicDashboardEdge, /dashboard_enabled/u)
assert.doesNotMatch(clientPodcastsEdge, /dashboard_enabled/u)

assert.match(exportEdge, /await requireWorkspaceFeatureAccess\(userContext, workspaceId\)/u)
// Authenticated before the body is read, and the body is size-capped.
assert.ok(
  exportEdge.indexOf('await requireAuthenticatedUser(req)') < exportEdge.indexOf('await parseJsonObject(req, MAX_BODY_BYTES)'),
  'export-to-google-sheets must authenticate before reading the body',
)
assert.doesNotMatch(exportEdge, /await req\.json\(\)/u)
assert.match(exportEdge, /fields=sheets\.properties/u)
assert.match(exportEdge, /const quotedFirstSheetName = `'/u)
assert.match(exportEdge, /const existingIdsRange = encodeURIComponent\(`\$\{quotedFirstSheetName\}!E2:E`\)/u)
assert.match(exportEdge, /partitionPodcastExports\(podcasts, existingPodcastIds\)/u)
assert.match(exportEdge, /const rows = newPodcasts\.map/u)
assert.match(exportEdge, /from\('client_dashboard_podcasts'\)[\s\S]*?onConflict: 'client_id,podcast_id'/u)
assert.match(exportEdge, /duplicatesSkipped: podcasts\.length - newPodcasts\.length/u)

assert.match(migration, /CREATE OR REPLACE FUNCTION public\.workspace_client_operation_v2\([\s\S]*?p_token_issued_at BIGINT[\s\S]*?\)\s+RETURNS JSONB/u)
assert.match(migration, /CREATE OR REPLACE FUNCTION public\.workspace_client_operation\([\s\S]*?actor_is_authorized := public\.is_platform_admin_identity\([\s\S]*?p_actor_user_id,[\s\S]*?actor_email[\s\S]*?\);[\s\S]*?workspace\.id = p_workspace_id[\s\S]*?NOT workspace\.is_default/u)
assert.match(migration, /IF public\.is_platform_admin_identity\(p_actor_user_id, actor_email\) THEN[\s\S]*?actor_role := public\.workspace_staff_actor_role_v1\([\s\S]*?p_token_issued_at,[\s\S]*?true[\s\S]*?\);[\s\S]*?ELSE/u)
assert.doesNotMatch(migration, /platform administrator preview is read-only/u)
assert.match(migration, /ELSE[\s\S]*?membership\.workspace_id = p_workspace_id[\s\S]*?membership\.user_id = p_actor_user_id[\s\S]*?p_token_issued_at >= membership\.workspace_access_not_before_epoch[\s\S]*?p_token_issued_at >= workspace\.access_not_before_epoch/u)
assert.match(migration, /IF normalized_action <> 'list' AND actor_role = 'member' THEN[\s\S]*?active workspace manager access is required/u)
assert.match(migration, /'workspace\.client\.(?:created|updated|deleted)'[\s\S]*?'client'[\s\S]*?p_actor_user_id/u)
assert.match(migration, /REVOKE ALL ON FUNCTION public\.workspace_client_operation_v2\([\s\S]*?TEXT, UUID, UUID, JSONB, UUID, BIGINT[\s\S]*?\) FROM PUBLIC, anon, authenticated;/u)
assert.match(migration, /GRANT EXECUTE ON FUNCTION public\.workspace_client_operation_v2\([\s\S]*?TEXT, UUID, UUID, JSONB, UUID, BIGINT[\s\S]*?\) TO service_role;/u)
assert.match(forwardMigration, /CREATE OR REPLACE FUNCTION public\.workspace_client_operation\([\s\S]*?actor_is_authorized := public\.is_platform_admin_identity/u)
assert.match(forwardMigration, /CREATE OR REPLACE FUNCTION public\.workspace_client_operation_v2\([\s\S]*?IF public\.is_platform_admin_identity\(p_actor_user_id, actor_email\) THEN[\s\S]*?p_token_issued_at,[\s\S]*?true/u)
assert.doesNotMatch(forwardMigration, /platform administrator preview is read-only/u)

process.stdout.write('Workspace Client Edge contract checks passed\n')

// Linking a prospect page: the slug is a public capability URL, so it is
// resolved inside the workspace before it is written. Without that, one tenant
// could attach another tenant's prospect page and read it from their own
// client record thereafter.
assert.match(
  clientsEdge,
  /action === 'prospect-link'[\s\S]*?from\('prospect_dashboards'\)[\s\S]*?\.eq\('workspace_id', workspaceId\)[\s\S]*?\.eq\('slug', prospectSlug\)/u,
)
assert.match(clientsEdge, /PROSPECT_NOT_FOUND[\s\S]*?does not belong to this workspace/u)
// The write is workspace-scoped too, and clearing the link is supported.
assert.match(
  clientsEdge,
  /update\(\{ prospect_dashboard_slug: prospectSlug, updated_at: new Date\(\)\.toISOString\(\) \}\)\s*\.eq\('id', clientId!\)\s*\.eq\('workspace_id', workspaceId\)/u,
)
assert.match(clientsEdge, /action: prospectSlug \? 'client\.prospect_page\.linked' : 'client\.prospect_page\.unlinked'/u)

// Active clients are unlimited (20261026000100). The cap that 20261011000800
// enforced inside workspace_client_operation_v2 is gone, and nothing may put
// it back in the edge function either.
const unlimitedClientsMigration = readFileSync('supabase/migrations/20261026000100_unlimited_active_clients.sql', 'utf8')
assert.ok(
  !/workspace_client_allowance_v1/u.test(clientsEdge),
  'the edge function must not check a client allowance; active clients are unlimited',
)
assert.match(unlimitedClientsMigration, /CREATE OR REPLACE FUNCTION public\.workspace_client_operation_v2\(/u)
assert.ok(
  !/included_active_clients|workspace client limit reached|FOR NO KEY UPDATE/u.test(
    unlimitedClientsMigration.slice(unlimitedClientsMigration.indexOf('CREATE OR REPLACE FUNCTION')),
  ),
  'workspace_client_operation_v2 must not count or cap active clients',
)
assert.match(unlimitedClientsMigration, /RETURN public\.workspace_client_operation\(/u)
assert.match(unlimitedClientsMigration, /REVOKE ALL ON FUNCTION public\.workspace_client_operation_v2\([\s\S]*?FROM PUBLIC, anon, authenticated;/u)
assert.match(unlimitedClientsMigration, /GRANT EXECUTE ON FUNCTION public\.workspace_client_operation_v2\([\s\S]*?TO service_role;/u)

// The default platform workspace manages its own clients (20261020000100).
// Listing always admitted it; every mutation went through the staff gate,
// which raises 'private workspace not found' for it, so delete came back 404.
// It now resolves through the settings gate, tenants keep the staff path, and
// the plan cap skips the default workspace, which has no plan.
const defaultClientMigration = readFileSync('supabase/migrations/20261020000100_default_workspace_client_parity.sql', 'utf8')
assert.match(
  defaultClientMigration,
  /IF COALESCE\(workspace_is_default, false\) THEN\s*actor_role := public\.workspace_settings_actor_role_v1\([\s\S]*?ELSIF public\.is_platform_admin_identity\(p_actor_user_id, actor_email\) THEN\s*actor_role := public\.workspace_staff_actor_role_v1\(/u,
)
assert.match(defaultClientMigration, /IF normalized_action IN \('create', 'update'\) AND NOT COALESCE\(workspace_is_default, false\) THEN/u)
assert.match(defaultClientMigration, /IF normalized_action <> 'list' AND actor_role = 'member' THEN/u)
assert.match(defaultClientMigration, /'public\.workspace_client_operation\(text,uuid,uuid,jsonb,uuid\)'::REGPROCEDURE[\s\S]*?IF restriction_count <> 1 THEN[\s\S]*?EXECUTE replace\(function_definition, restriction_marker, 'AND TRUE'\);/u)
assert.match(defaultClientMigration, /REVOKE ALL ON FUNCTION public\.workspace_client_operation_v2\([\s\S]*?FROM PUBLIC, anon, authenticated;[\s\S]*?TO service_role;/u)
assert.match(clientsEdge, /message\.includes\('owner or administrator access'\)[\s\S]*?WORKSPACE_ACCESS_REQUIRED/u)

// The default workspace also edits its clients' source profile and host
// brief (20261105000100). Both RPCs authorized through the staff gate, which
// refuses the default workspace with 'private workspace not found', surfaced
// as 404 CLIENT_NOT_FOUND. Each is rewritten from its live definition to call
// the settings gate instead, which admits the default workspace and hands
// tenant workspaces to the very staff-gate call being replaced. The rewrite
// fails unless it finds exactly one such call per function.
const defaultBriefMigration = readFileSync('supabase/migrations/20261105000100_default_workspace_client_brief_parity.sql', 'utf8')
assert.match(defaultBriefMigration, /'public\.update_workspace_client_profile_v1\(uuid,uuid,text,timestamptz,uuid,bigint\)'::REGPROCEDURE/u)
assert.match(defaultBriefMigration, /'public\.update_workspace_client_ai_sdr_profile_v2\(uuid,uuid,jsonb,text\[\],timestamptz,uuid,bigint\)'::REGPROCEDURE/u)
assert.match(defaultBriefMigration, /staff_gate_call CONSTANT TEXT :=\s*'public\\\.workspace_staff_actor_role_v1\\\(\\s\*p_workspace_id,\\s\*p_actor_user_id,\\s\*p_token_issued_at,\\s\*true\\s\*\\\)'/u)
assert.match(defaultBriefMigration, /settings_gate_call CONSTANT TEXT :=\s*'public\.workspace_settings_actor_role_v1\(p_workspace_id, p_actor_user_id, p_token_issued_at\)'/u)
assert.match(defaultBriefMigration, /IF staff_gate_count <> 1 THEN[\s\S]*?EXECUTE regexp_replace\(function_definition, staff_gate_call, settings_gate_call\);/u)
// The settings gate must keep handing tenant workspaces to the staff gate
// with platform management allowed, or the rewrite would loosen tenants.
const defaultSettingsMigration = readFileSync('supabase/migrations/20260728002100_default_workspace_settings.sql', 'utf8')
assert.match(defaultSettingsMigration, /IF NOT workspace_is_default THEN\s*RETURN public\.workspace_staff_actor_role_v1\(\s*p_workspace_id,\s*p_actor_user_id,\s*p_token_issued_at,\s*true\s*\);/u)

// Booking edits only write the journey links when the request names them, so
// a form that never shows them cannot erase them.
assert.match(clientsEdge, /hasOwnProperty\.call\(input, 'shortlist_podcast_id'\)/u)
assert.match(clientsEdge, /hasOwnProperty\.call\(input, 'campaign_target_id'\)/u)
// Editing or removing a placement that no longer exists is a 404, not a 500
// or a silent success.
assert.match(clientsEdge, /action === 'booking-delete'[\s\S]*?\.select\('id'\)[\s\S]*?BOOKING_NOT_FOUND/u)
assert.match(clientsEdge, /if \(action === 'booking-update'\) \{[\s\S]*?BOOKING_NOT_FOUND/u)
// The AI draft's whole response handling sits inside the refund path, and an
// empty draft is a failure that gives the credits back.
const draftAction = clientsEdge.slice(
  clientsEdge.indexOf("if (action === 'sdr-profile-draft') {\n      const access"),
  clientsEdge.indexOf("if (action === 'dashboard-slug-rotate') {\n      const access"),
)
assert.match(draftAction, /try \{\s*const response = await textAiFetch\(anthropicKey,[\s\S]*?await response\.json\(\)[\s\S]*?came back empty[\s\S]*?\} catch \(error\) \{\s*await refundDraft\(\)/u)

// Feed markup is decoded in one place, the prompt-variable registry, and the
// pitch stage does not get its own decoder. It had one: a sequential replacer
// that turned "&amp;lt;" into "<" by re-reading its own output and left <p>
// tags standing. Because the pitch stage overrode podcast_name and
// podcast_description after spreading buildPodcastVariables, that weaker
// decoder was what actually reached the opener quoting the show name back to
// the host.
assert.ok(
  !/function decodeHtmlEntities/u.test(shortlistEdge),
  'the shortlist function must not define a local HTML decoder; use decodeFeedText from _shared/promptVariables.ts',
)
assert.match(shortlistEdge, /import \{[\s\S]*?decodeFeedText,[\s\S]*?\} from '\.\.\/_shared\/promptVariables\.ts'/u)
// The pitch stage's own overrides of feed-sourced fields go through the
// registry, so they decode exactly as the research stage's did.
assert.match(pitchGenerateAction, /podcast_name: formatPromptValue\(\s*'podcast_name',/u)
assert.match(pitchGenerateAction, /podcast_description: formatPromptValue\(\s*'podcast_description',/u)
assert.match(pitchGenerateAction, /episode_title: formatPromptValue\(\s*'episode_title',/u)
// Written through the registry so the extractor stage's own
// {{host_name_extractor_response}} carries the same value. The field picker
// offers that name to the pitch prompts, and filling only the legacy
// {{host_name}} left a prompt using the canonical one resolving to
// "Not available" — the pitch opening "Hey Not available,".
assert.ok(
  pitchGenerateAction.includes('...stageOutputVariables({')
  && pitchGenerateAction.includes('host_name_extractor: formatPromptValue(')
  && pitchGenerateAction.includes("'host_name',"),
  'the pitch path must fill the extractor stage response, not only the legacy host_name',
)

console.log('Workspace Client Edge feed-decoding checks passed')

// A deliberate Podscan re-read for a show whose episode fields are empty.
// It is the only metered action in the prompt editor, so its guarantees are
// pinned here rather than left to review.
const episodesRefreshAction = shortlistActionSource('episodes-refresh')
// Manager only, and never for a suppressed or already-live relationship: the
// gate has to come before anything that spends.
assert.match(episodesRefreshAction, /requireManager\(access\)/u)
assert.match(episodesRefreshAction, /await preflightPodcastRelationship\(/u)
// The podcast must belong to this client before its id reaches the provider.
assert.match(episodesRefreshAction, /\.eq\('client_id', clientId\)[\s\S]*?\.eq\('podcast_id', podcastId\)/u)
// Charged after the read and only when Podscan actually answered. A provider
// outage returns fetched=false and must cost the workspace nothing.
const refreshCharge = episodesRefreshAction.match(/if \(fetched\) \{[\s\S]*?\n      \}/u)
assert.ok(refreshCharge, 'the refresh must charge inside a fetched check')
assert.match(refreshCharge[0], /chargeCredits\(/u)
assert.match(refreshCharge[0], /operationType: 'podscan_lookup'/u)
assert.ok(
  episodesRefreshAction.indexOf('refreshEpisodesCapture') < episodesRefreshAction.indexOf('chargeCredits'),
  'the provider read must happen before the charge, so a failed read is free',
)
// The catalogue is global: an unaffordable charge never claws back data every
// workspace can now see.
assert.match(episodesRefreshAction, /INSUFFICIENT_CREDITS[\s\S]*?console\.warn/u)
assert.match(episodesRefreshAction, /action: 'client\.podcast\.episodes_refreshed'/u)
// The caller has to be able to say whether a credit was spent.
assert.match(episodesRefreshAction, /return jsonResponse\(req, METHODS, 200, \{[\s\S]*?fetched,[\s\S]*?charged,/u)

console.log('Workspace Client Edge episode-refresh checks passed')

// The claim audit judges the sequence against the evidence block, so the block
// has to say which episode the transcript came from. Unlabelled, it sat under
// "Latest episode: X" and a quote lifted from an older episode read as
// supported — the evidence had asserted the pairing the auditor was checking.
const pitchGenerateSource = shortlistActionSource('pitch-generate')
assert.match(pitchGenerateSource, /The transcript below is from: \$\{present\(variables\.transcript_episode_title\)\}/u)
assert.ok(
  pitchGenerateSource.indexOf('The transcript below is from:')
    < pitchGenerateSource.indexOf('<transcript_excerpt>'),
  'the transcript must be attributed before it is quoted',
)
// The guest was in the transcript, not necessarily in the latest episode.
assert.match(pitchGenerateSource, /Guest in that transcript: /u)
assert.ok(
  !/Recent guest on that episode/u.test(pitchGenerateSource),
  'the guest must not be tied to the latest episode',
)

console.log('Workspace Client Edge transcript-attribution checks passed')

// Podcast Finder scans: stored per tenant, read back only inside it, and the
// table has no browser role.
const finderScansMigration = readFileSync('supabase/migrations/20261027000100_workspace_finder_scans.sql', 'utf8')
const finderScansShared = readFileSync('supabase/functions/_shared/finderScans.ts', 'utf8')
assert.match(finderScansMigration, /FOREIGN KEY \(workspace_id, client_id\)\s+REFERENCES public\.clients\(workspace_id, id\) ON DELETE CASCADE/u)
assert.match(finderScansMigration, /ALTER TABLE public\.workspace_finder_scans ENABLE ROW LEVEL SECURITY/u)
assert.match(finderScansMigration, /REVOKE ALL ON TABLE public\.workspace_finder_scans FROM PUBLIC, anon, authenticated/u)
assert.doesNotMatch(finderScansMigration, /CREATE POLICY/u, 'scans are read through the Edge Function only')
assert.match(edge, /action !== 'finder-scan-save'[\s\S]*?> DEFAULT_MAX_BODY_BYTES[\s\S]*?BODY_TOO_LARGE/u, 'only a scan save or a picture may exceed the 16 KB body cap')
assert.match(edge, /if \(action === 'image-set'\) \{\s+const access = await requireWorkspaceFeatureAccess\(authContext, workspaceId\)[\s\S]*?'owner', 'admin', 'platform_admin'[\s\S]*?applyClientImage\(admin, imageChange!, clientId!, workspaceId\)[\s\S]*?writeAudit/u, 'client pictures need a manager and stay inside the workspace')
assert.match(edge, /if \(action === 'time-zone-set'\) \{\s+const access = await requireWorkspaceFeatureAccess\(authContext, workspaceId\)[\s\S]*?'owner', 'admin', 'platform_admin'[\s\S]*?\.update\(\{ time_zone: timeZone \}\)\s+\.eq\('id', clientId!\)\s+\.eq\('workspace_id', workspaceId\)[\s\S]*?writeAudit/u, 'the client time zone needs a manager and stays inside the workspace')
assert.match(edge, /action === 'finder-scan-save'\) \{\s+requireOnlyKeys\(body, \['action', 'workspace_id', 'client_id', 'scan'\]\)[\s\S]*?scanToSave = scanInput\(body\.scan\)/u)
assert.match(edge, /if \(action === 'finder-scan-save'\) \{\s+await requireWorkspaceFeatureAccess\(authContext, workspaceId\)[\s\S]*?\.from\('clients'\)[\s\S]*?\.eq\('workspace_id', workspaceId\)[\s\S]*?\.from\('workspace_finder_scans'\)\s+\.insert\(\{\s+workspace_id: workspaceId,/u)
assert.match(edge, /if \(action === 'finder-scan-list'\) \{\s+await requireWorkspaceFeatureAccess\(authContext, workspaceId\)[\s\S]*?\.from\('workspace_finder_scans'\)[\s\S]*?\.eq\('workspace_id', workspaceId\)/u)
assert.match(edge, /if \(action === 'finder-scan-get'\) \{\s+await requireWorkspaceFeatureAccess\(authContext, workspaceId\)[\s\S]*?\.eq\('id', scanId!\)\s+\.eq\('workspace_id', workspaceId\)/u)
assert.match(finderScansShared, /url\.protocol === 'https:' \|\| url\.protocol === 'http:'/u, 'stored links are http(s) only')

console.log('Workspace Client Edge finder-scan checks passed')
