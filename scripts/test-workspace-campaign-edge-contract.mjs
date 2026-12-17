import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync } from 'node:fs'

const edge = readFileSync('supabase/functions/workspace-client-campaigns/index.ts', 'utf8')
const provider = readFileSync('supabase/functions/_shared/instantly.ts', 'utf8')
// Instantly's request shapes moved out of the edge function into its adapter
// when Email Bison and ReachInbox joined it (docs/outreach-providers.md). The
// assertions below follow the code there; the edge-side ones assert it calls
// through the provider interface.
const adapter = readFileSync('supabase/functions/_shared/instantlyProvider.ts', 'utf8')
const providerCore = readFileSync('supabase/functions/_shared/outreachProvider.ts', 'utf8')
const migration = readFileSync(
  'supabase/migrations/20260724000100_workspace_client_campaigns.sql',
  'utf8',
)
const sequenceMigration = readFileSync(
  'supabase/migrations/20260724000300_workspace_campaign_sequence_copy.sql',
  'utf8',
)
const config = readFileSync('supabase/config.toml', 'utf8')
const enrollTick = readFileSync('supabase/functions/inbox-enroll-tick/index.ts', 'utf8')
const sdrShared = readFileSync('supabase/functions/_shared/inboxSdr.ts', 'utf8')
const prepDialog = readFileSync('src/components/workspace/ClientCampaignPrepDialog.tsx', 'utf8')
const leadInterestMigration = readFileSync(
  'supabase/migrations/20260728001500_inbox_lead_interest.sql',
  'utf8',
)
const campaignDetail = readFileSync('src/pages/app/WorkspaceCampaignDetail.tsx', 'utf8')
const outreachSuite = readFileSync('src/pages/app/WorkspaceOutreachSuite.tsx', 'utf8')
const scheduleMigration = readFileSync(
  'supabase/migrations/20260728001600_campaign_provider_schedule.sql',
  'utf8',
)
const stagingMigration = readFileSync(
  'supabase/migrations/20260728001400_campaign_target_lead_staging.sql',
  'utf8',
)

assert.match(edge, /if \(req\.method === "OPTIONS"\) return optionsResponse\(req, METHODS\)/u)
assert.match(edge, /const context = await requireAuthenticatedUser\(req\)/u)
assert.match(edge, /const access = await requireWorkspaceFeatureAccess\(context, workspaceId\)/u)
assert.match(edge, /const CAMPAIGN_MANAGER_ROLES = new Set\(\["owner", "admin", "platform_admin"\]\)/u)
// The Instantly key is managed by the workspace owner and platform admins
// only — never workspace admins or members.
assert.match(edge, /const INTEGRATION_MANAGER_ROLES = new Set\(\["owner", "platform_admin"\]\)/u)
assert.match(edge, /function requireIntegrationOwner[\s\S]*?!INTEGRATION_MANAGER_ROLES\.has\(access\.role\)/u)
assert.match(edge, /can_manage: INTEGRATION_MANAGER_ROLES\.has\(access\.role\)/u)
assert.match(edge, /action === "connect-instantly"[\s\S]*?requireIntegrationOwner\(access\)/u)
assert.match(edge, /action === "disconnect-instantly"[\s\S]*?requireIntegrationOwner\(access\)/u)
assert.match(edge, /action === "mailboxes"[\s\S]*?requireOnlyKeys\(body, \["action", "workspace_id"\]\)/u)
assert.match(edge, /action === "mailboxes"[\s\S]*?integrationApiKey\(connection, false\)[\s\S]*?refreshProviderAccounts/u)
assert.match(edge, /action === "mailboxes"[\s\S]*?Promise\.allSettled/u)
// A rejected or under-scoped Instantly key answers 200 with a connection
// state instead of forwarding the provider 401/403 as an HTTP 400.
assert.match(edge, /action === "mailboxes"[\s\S]*?error\.status === 401[\s\S]*?key_rejected[\s\S]*?error\.status === 403[\s\S]*?scope_missing/u)
assert.match(edge, /action === "mailboxes"[\s\S]*?if \(!Array\.isArray\(accounts\)\)[\s\S]*?reason: accounts\.auth_failure/u)
// Mailbox pause/resume: manager-gated, bounded, and only for mailboxes the
// workspace's key can see right now.
assert.match(edge, /action === "mailbox-pause"[\s\S]*?requireOnlyKeys\(body, \["action", "workspace_id", "emails", "paused"\]\)[\s\S]*?requireCampaignManager\(access\)/u)
assert.match(edge, /action === "mailbox-pause"[\s\S]*?MAX_MAILBOX_PAUSE_EMAILS[\s\S]*?refreshProviderAccounts[\s\S]*?!providerEmails\.has\(email\)[\s\S]*?const sendable = requested\.filter/u)
assert.match(edge, /action === "mailbox-pause"[\s\S]*?outreach\.setAccountPaused\(providerEmails\.get\(email\)!/u)
assert.match(adapter, /\/accounts\/\$\{encodeURIComponent\(providerEmail\)\}\/\$\{paused \? "pause" : "resume"\}/u)
// A provider with no single-mailbox pause refuses before anything is audited.
assert.match(edge, /action === "mailbox-pause"[\s\S]*?!outreach\.capabilities\.mailboxPause[\s\S]*?unsupportedFeature/u)
// Audited before the provider calls (a run cut off mid-way still leaves a
// trace) and after, with counts rather than every address.
assert.match(edge, /action === "mailbox-pause"[\s\S]*?"workspace\.mailbox\.paused"[\s\S]*?writeAudit\([\s\S]*?\.requested`[\s\S]*?outreach\.setAccountPaused[\s\S]*?writeAudit\([\s\S]*?action: auditAction[\s\S]*?sample: updated\.slice\(0, 10\)/u)
assert.match(edge, /action === "launch-pitch"[\s\S]*?requireCampaignManager\(access\)/u)
// Client ↔ Instantly campaign links: manager-gated writes, one client per
// campaign, and inbox attribution that tolerates the pre-migration state.
assert.match(edge, /action === "client-links-set"[\s\S]*?requireCampaignManager\(access\)/u)
assert.match(edge, /action === "client-links-set"[\s\S]*?CAMPAIGN_ALREADY_LINKED/u)
assert.match(edge, /action === "client-links-set"[\s\S]*?CAMPAIGN_NOT_FOUND/u)
assert.match(edge, /from\("client_instantly_campaign_links"\)[\s\S]*?\.eq\("workspace_id", workspaceId\)/u)
assert.match(edge, /const linkRows = linksResult\.error \? \[\] : linksResult\.data \?\? \[\]/u)
// Only client-attributable replies reach the Master Inbox.
assert.match(edge, /const mapped = providerCampaignId \? campaignByProviderId\.get\(providerCampaignId\) \?\? null : null;[\s\S]*?if \(!mapped\) return \[\];/u)
// Actions that carry no client_id must run before the generic client parse.
// Anchored on the unassign exemption's comment, which sits directly on the
// generic parse: the parse line itself also appears inside earlier handlers.
const genericParseIndex = edge.indexOf('Unassigning a mailbox is the one client-scoped action')
assert.ok(genericParseIndex > 0, 'generic client_id parse must exist')
for (const handler of ['if (action === "inbox-list")', 'if (action === "inbox-draft" || action === "inbox-reply")', 'if (action === "inbox-thread-state")']) {
  const handlerIndex = edge.indexOf(handler)
  assert.ok(
    handlerIndex > 0 && handlerIndex < genericParseIndex,
    `${handler} must exist and be handled before the generic client_id requirement`,
  )
}
// Client campaign conversations: counts run before the client gate; the
// state write needs a campaign manager, checks the conversation is on this
// client's campaign, never reaches the provider, and a draft-only row
// carries no status.
{
  const countsIndex = edge.indexOf('if (action === "conversation-counts")')
  assert.ok(countsIndex > 0 && countsIndex < genericParseIndex, 'conversation-counts must run before the generic client_id requirement')
  const stateStart = edge.indexOf('if (action === "conversation-state")')
  assert.ok(stateStart > genericParseIndex, 'conversation-state is client-scoped')
  const stateEnd = edge.indexOf('if (action === "client-links-list")', stateStart)
  const stateHandler = edge.slice(stateStart, stateEnd)
  assert.match(stateHandler, /requireCampaignManager\(access\)/u)
  assert.match(stateHandler, /conversationCampaignIds\(campaign, targets\)\.includes\(providerCampaignId\)/u)
  assert.match(stateHandler, /status === null \? \{ status: "needs_reply", status_explicit: false \}/u)
  assert.doesNotMatch(stateHandler, /integrationProvider|outreach\.|instantlyRequest|providerRequest/u, 'saving state must never touch the sending platform')
  assert.doesNotMatch(stateHandler, /metadata: \{[^}]*draft_body/u, 'the audit log never carries draft text')
}
// Drafting and sending answers to hosts is retired (2026-10-26): both actions
// refuse outright, and the auto-draft tick exits before any work or charge.
assert.match(edge, /if \(action === "inbox-draft" \|\| action === "inbox-reply"\) \{\s*throw new HttpError\(410, "INBOX_REPLIES_RETIRED"/u)
assert.doesNotMatch(edge, /generateReplyPackage\(/u)
assert.doesNotMatch(edge, /\/emails\/reply/u)
assert.match(enrollTick, /const AUTO_DRAFT_DISABLED: boolean = true/u)
assert.ok(
  enrollTick.indexOf('if (AUTO_DRAFT_DISABLED)') > 0
    && enrollTick.indexOf('if (AUTO_DRAFT_DISABLED)') < enrollTick.indexOf('createAdminClient()\n'),
  'the auto-draft tick must exit before it reads anything',
)
// The persisted review package survives navigation and marks replies.
assert.match(edge, /from\("workspace_inbox_thread_state"\)[\s\S]*?onConflict: "workspace_id,thread_key"/u)
assert.match(edge, /action === "inbox-thread-state"[\s\S]*?\["needs_reply", "booked", "archived"\]/u)
// Links replace-set safety: conflict-check errors fail closed, deletes only
// remove deselected rows, and inserts never steal a concurrent link.
assert.match(edge, /if \(conflictLinks\.error \|\| conflictCampaigns\.error\) \{/u)
assert.match(edge, /ignoreDuplicates: true/u)
assert.match(edge, /action === "prepare-podcast"[\s\S]*?requireCampaignManager\(access\)/u)
assert.match(edge, /action === "prepare-podcast"[\s\S]*?CAMPAIGN_NOT_ASSIGNED[\s\S]*?requireApproved: true/u)
assert.match(edge, /action === "update-contact"[\s\S]*?requireCampaignManager\(access\)/u)
assert.match(edge, /action === "add-podcasts"[\s\S]*?requireCampaignManager\(access\)[\s\S]*?CAMPAIGN_NOT_ASSIGNED[\s\S]*?addCampaignTargets[\s\S]*?requireApproved: true/u)
assert.match(edge, /options\.requireApproved[\s\S]*?CAMPAIGN_TARGET_NOT_APPROVED/u)
assert.match(edge, /\.from\("clients"\)[\s\S]*?\.eq\("id", clientId\)[\s\S]*?\.eq\("workspace_id", workspaceId\)/u)
assert.match(edge, /encryptInstantlyApiKey\(apiKey\)/u)
assert.match(edge, /api_key_ciphertext: encrypted\.ciphertext[\s\S]*?api_key_iv: encrypted\.iv[\s\S]*?api_key_last_four: apiKey\.slice\(-4\)/u)
assert.match(edge, /providerCampaignName[\s\S]*?GOAP-\$\{campaign\.id\}/u)
assert.match(adapter, /verifyReadAccess[\s\S]*?"\/campaigns"[\s\S]*?"\/leads\/list"/u)
assert.match(adapter, /async listCampaigns\(\)[\s\S]*?starting_after/u)
assert.match(edge, /\.listCampaigns\(\)[\s\S]*?provider_campaigns/u)
assert.match(edge, /provider_campaign_id[\s\S]*?CAMPAIGN_ALREADY_MAPPED/u)
assert.match(edge, /if \(!campaign\.instantly_campaign_id\) \{[\s\S]*?ensureProviderCampaign\(context, campaign, outreach\)/u)
assert.match(adapter, /skip_if_in_workspace: false,[\s\S]*?skip_if_in_campaign: false,[\s\S]*?skip_if_in_list: false/u)
assert.match(edge, /CAMPAIGN_CONTACT_ALREADY_IN_OUTREACH/u)
assert.match(edge, /\.from\("podcast_outreach_actions"\)[\s\S]*?webhook_response_status[\s\S]*?CAMPAIGN_PREVIOUS_OUTREACH_EXISTS/u)
assert.match(edge, /\.eq\("campaign_id", campaign\.id\)[\s\S]*?\.eq\("contact_email", target\.contact_email\)/u)
// Only a campaign this app built the sequence for may receive a pitch. A
// hand-linked campaign carries its own copy, so staging a lead into it would
// send that copy while the screen reported the written pitch as sent. The gate
// is provisioned_at, not the link existing.
assert.match(
  edge,
  /if \(!link\.provisioned_at\) \{[\s\S]*?"CAMPAIGN_NOT_SENDABLE"/u,
  'an unprovisioned link must be refused as a send target',
)
assert.match(
  edge,
  /if \(!link \|\| link\.client_id !== clientId\) \{[\s\S]*?"CAMPAIGN_NOT_LINKED"/u,
  'a campaign belonging to another client must be refused',
)
// The creating path is the only writer of provisioned_at, and it writes it in
// the same statement that creates the link, so a row cannot claim to be
// sendable without the sequence behind it.
assert.match(
  edge,
  /const created = await outreach\.finishProvisioning\([\s\S]*?provisioned_at: new Date\(\)\.toISOString\(\)/u,
  'a link may only be marked provisioned after its variables are registered',
)

// The schedule is built from the campaign row, not hardcoded. It used to write
// days 0 through 4 under the name "Weekdays", but Instantly indexes from
// Sunday, so every campaign sent on Sunday and never on Friday.
assert.doesNotMatch(
  edge + adapter,
  /days: \{\s*\n\s*"0": true,/u,
  'the schedule must not hardcode Sunday as a sending day',
)
assert.match(
  adapter,
  /const sendDays = new Set\(input\.sendDays\?\.length \? input\.sendDays : \[1, 2, 3, 4, 5\]\)/u,
  'the default sending week must be Monday to Friday',
)
assert.match(
  adapter,
  /days,\s*\n\s*timezone: input\.timezone,/u,
  'the schedule days must come from the campaign',
)
assert.match(
  adapter,
  /delay: followUpOneDelay,[\s\S]*?delay: followUpTwoDelay,/u,
  'both follow-up delays must be configurable',
)
// An empty day list is a campaign that never sends while looking healthy.
assert.match(
  edge,
  /if \(days\.size === 0\) \{[\s\S]*?"CAMPAIGN_NO_SENDING_DAY"/u,
  'a campaign with no sending day must be refused',
)
// The columns behind all of that have to exist.
const scheduleMigrationSql = readFileSync(
  'supabase/migrations/20260801000200_campaign_schedule_settings.sql',
  'utf8',
)
for (const column of [
  'send_days',
  'send_window_start',
  'send_window_end',
  'follow_up_one_delay_days',
  'follow_up_two_delay_days',
]) {
  assert.match(
    scheduleMigrationSql,
    new RegExp(`ADD COLUMN IF NOT EXISTS ${column}`, 'u'),
    `the schedule migration must add ${column}`,
  )
}
assert.match(
  scheduleMigrationSql,
  /DEFAULT ARRAY\[1,2,3,4,5\]/u,
  'existing campaigns must default to Monday through Friday',
)

// Instantly pins a timezone enum that has no America/New_York, so validating
// "is this a real IANA zone" let a legal value through to a provider that would
// not take it, and the campaign got scheduled on some other clock in silence.
assert.match(
  edge,
  /const INSTANTLY_TIMEZONES = new Set\(\[[\s\S]*?"America\/Detroit"/u,
  'the accepted timezone list must be pinned in the function',
)
// Scoped to the list itself: the name legitimately appears just below, in the
// table that maps it to the zone Instantly does carry.
const timezoneSetStart = edge.indexOf('const INSTANTLY_TIMEZONES = new Set([')
const timezoneSetBody = edge.slice(timezoneSetStart, edge.indexOf(']);', timezoneSetStart))
assert.ok(
  timezoneSetStart !== -1 && !timezoneSetBody.includes('"America/New_York"'),
  'America/New_York must never be offered as a sending timezone',
)
assert.match(
  edge,
  /if \(INSTANTLY_TIMEZONES\.has\(timezone\)\) return timezone;[\s\S]*?"CAMPAIGN_TIMEZONE_UNSUPPORTED"/u,
  'an unsupported zone must be refused, not passed through',
)
// Every fallback has to land on a zone the provider accepts, or the default
// path reintroduces exactly the value the check above rejects.
assert.doesNotMatch(
  edge,
  /\|\| "America\/New_York"/u,
  'no fallback may default to a zone Instantly refuses',
)
assert.match(
  edge,
  /const DEFAULT_CAMPAIGN_TIMEZONE = "America\/Detroit";/u,
  'the fallback zone must be a supported one',
)

// The campaign's daily limit is new hosts per day. Instantly's daily_limit is
// every email, follow-ups included, so it gets room for the whole sequence;
// sending one number as both let new hosts crowd follow-ups out of the day.
assert.match(
  adapter,
  /daily_limit: input\.dailyLimit \* EMAILS_PER_HOST,\s*daily_max_leads: input\.dailyLimit,/u,
  'the total email cap must leave room for follow-ups',
)
assert.match(
  adapter,
  /const maxLeads = wholeLimit\(item\.daily_max_leads\);/u,
  'a provider campaign must be read by its new-leads cap, not its total',
)

// A settings save must not rewrite copy it did not write. Changing a daily
// limit or assigning a mailbox used to PATCH the whole configuration, sequence
// included, which silently replaced the three emails on any campaign built by
// hand in Instantly.
assert.match(
  adapter,
  /if \(!options\.includeSequence\) delete configuration\.sequences;/u,
  'the sequence must be omittable from a settings save',
)
assert.ok(
  (edge.match(/includeSequence: existing\.rendersOurPitch/gu) || []).length === 2,
  'both the settings save and the mailbox assignment must gate on the live sequence',
)
assert.doesNotMatch(
  edge,
  /body: campaignConfiguration\(nextCampaign\) \}/u,
  'the settings save must not send the sequence unconditionally',
)

// A save that pushed a change must record what the provider came back with.
// Keeping the previous observation made a successful save read as a failed one:
// the panel still showed the old timezone and the mismatch notice told the
// operator to save again, which they had just done.
// Both paths that push to the provider, not just one: a mailbox assignment
// changes the campaign too, and discarding the response left the same panel
// showing the same stale answer.
assert.ok(
  (edge.match(/providerObserved = updated;/gu) || []).length === 2,
  'every save that pushes must keep the provider response',
)
assert.ok(
  (edge.match(/provider_schedule: providerObserved\.schedule/gu) || []).length === 2,
  'every save that pushes must write the observed schedule back',
)
assert.match(
  edge,
  /\.\.\.\(providerObserved[\s\S]*?provider_schedule: providerObserved\.schedule[\s\S]*?last_synced_at: new Date\(\)\.toISOString\(\)/u,
  'the observed schedule must be written back on save',
)

// Where a host stands is asked of the provider, not answered from our own
// last sync. It is the one fact on the page that changes with nobody here
// acting, so a cached answer is worth little and a stale one misleads.
assert.match(
  edge,
  /if \(action === "target-lead-status"\)/u,
  'the live lead status action must exist',
)
assert.match(
  edge,
  /target-lead-status[\s\S]*?outreach\.getLead\(\s*target\.instantly_lead_id,/u,
  'it must read the lead from the provider by id',
)
// A lead deleted upstream is an answer, not a fault.
assert.match(
  edge,
  /target-lead-status[\s\S]*?error\.status !== 404\) throw error;[\s\S]*?deleted_upstream: true/u,
  'a lead deleted in Instantly must report as deleted rather than fail',
)
// Reading it also repairs what the table shows, so the two stop disagreeing.
assert.match(
  edge,
  /target-lead-status[\s\S]*?instantly_lead_status: lead\.status,[\s\S]*?email_open_count: lead\.email_open_count/u,
  'the fresh counts must be folded back into the target',
)

// Projecting the next send needs when we last emailed, which is not the same
// as when the lead record last moved. last_activity_at is written from
// timestamp_updated and shifts on an open or an interest edit, so it cannot
// answer the question.
assert.match(
  edge,
  /last_contact_at: lead\.timestamp_last_contact/u,
  'the last contact time must be stored from the provider field of that name',
)
assert.match(edge, /"instantly_campaign_id",\s*\n\s*"first_contact_at",\s*\n\s*"last_contact_at",/u)
assert.match(edge, /last_contact_at: target\.last_contact_at,/u)

// An operator's edit to a reply draft persists, and merges into the stored
// draft rather than replacing it — the provenance fields (which email it
// answers, when it was generated) must survive a human touching the body.
// Restoring the original AI draft over an edit looks like the work survived
// when it did not.
assert.match(
  edge,
  /"cancel_auto_send", "draft_body"\]/u,
  'the thread-state action must accept the edited draft body',
)
assert.match(
  edge,
  /mergedDraft = \{ \.\.\.existingDraft, body: draftBody, edited_at: new Date\(\)\.toISOString\(\) \}/u,
  'a draft edit must merge, preserving provenance',
)

// Follow-ups reply into the opening thread. Instantly threads a step with no
// subject as a reply; giving it one starts a separate conversation, so a host
// who ignored the pitch received three unrelated emails instead of one thread.
assert.match(
  adapter,
  /subject: "",\s*\n\s*body: "\{\{goapFollowUpOneBody\}\}"/u,
  'follow-up one must reply into the thread, not open its own',
)
assert.match(
  adapter,
  /subject: "",\s*\n\s*body: "\{\{goapFollowUpTwoBody\}\}"/u,
  'follow-up two must reply into the thread, not open its own',
)
// The opening email is the only step that names the conversation.
assert.match(
  adapter,
  /subject: "\{\{goapPitchSubject\}\}",\s*\n\s*body: "\{\{goapPitchBody\}\}"/u,
  'the opening email must still carry the written subject',
)

// A campaign deleted in Instantly must not wedge the client forever. The
// mapping is dropped only on a 404 — a rate limit or a rejected key says
// nothing about whether the campaign is still there, and forgetting a live
// mapping on a transient fault would orphan running outreach.
assert.match(
  edge,
  /OutreachProviderError\) \|\| error\.status !== 404\) throw error;\s*\n\s*await forgetDeadProviderCampaign/u,
  'only a 404 may clear the provider mapping',
)
// The clear is conditional on the dead ID still being the mapped one, so a
// racing setup that already mapped something live is left alone.
assert.match(
  edge,
  /instantly_campaign_id: null,[\s\S]*?\.eq\("instantly_campaign_id", deadProviderCampaignId\)/u,
  'the mapping may only be cleared while the dead id is still the mapped one',
)
// Both dead ends the deleted campaign created: preparing refused with an ID
// nothing answers to, and remapping refused as CAMPAIGN_ALREADY_MAPPED.
assert.match(
  edge,
  /if \(mapped\) return mapped;[\s\S]*?provider_sync_state: "error"/u,
  'a dead mapping must fall through to building a replacement',
)
assert.match(
  edge,
  /readProviderCampaignOrForget\([\s\S]*?\);\s*\n\s*if \(!mappedNow\) \{[\s\S]*?readCampaign\([\s\S]*?CAMPAIGN_ALREADY_MAPPED/u,
  'only a live mapping may refuse a remap',
)
assert.match(edge, /provider_sync_state: "creating"[\s\S]*?\.in\("provider_sync_state", \["idle", "error"\]\)/u)
assert.match(edge, /provider_sync_state", \["creating", "syncing"\]\)[\s\S]*?\.lt\("provider_sync_started_at", staleBefore\)/u)
assert.doesNotMatch(edge, /subsequence|workspace[_ -]group/iu)
assert.match(adapter, /goapFollowUpOneSubject/u)
assert.match(adapter, /goapFollowUpOneBody/u)
assert.match(adapter, /goapFollowUpTwoSubject/u)
assert.match(adapter, /goapFollowUpTwoBody/u)
// One list, shared by the client's own campaign and by every campaign created
// from the client card. These are what a written pitch renders through, so a
// campaign missing them would send its own copy instead.
assert.match(
  adapter,
  /PROVISIONED_CAMPAIGN_VARIABLES = \[[\s\S]*?"goapFollowUpOneSubject"[\s\S]*?"goapFollowUpTwoBody"/u,
  'the provisioned variable list must still carry the sequence variables',
)
assert.ok(
  (edge.match(/outreach\.finishProvisioning\(/gu) || []).length >= 2 &&
    /async finishProvisioning[\s\S]*?variables: \[\.\.\.PROVISIONED_CAMPAIGN_VARIABLES\]/u.test(adapter),
  'both the client campaign and a created campaign must register the variables',
)
// The gate that decides whether a host gets the written pitch or a stranger's
// copy. It reads the live sequence, so it cannot be satisfied by a campaign
// that merely looks app-built, and it must run BEFORE the lead is created —
// after would mean refusing a send that already happened.
assert.match(
  adapter,
  /function sequenceRendersOurPitch[\s\S]*?includes\("\{\{goapPitchBody\}\}"\)/u,
  'sendability must be read off the live sequence',
)
assert.match(
  edge,
  /if \(!providerCampaignValue\.rendersOurPitch\) \{[\s\S]*?"CAMPAIGN_NOT_SENDABLE"[\s\S]*?\}[\s\S]*?outreach\.listLeads\(/u,
  'the sequence gate must run before any lead is created',
)
// Naming the client's own campaign must route through ensureProviderCampaign,
// or the recovery from a campaign deleted in Instantly becomes unreachable
// from the dialog — which always sends an id.
assert.match(
  edge,
  /chosenProviderCampaignId === campaign\.instantly_campaign_id\s*\n?\s*\?\s*null\s*\n?\s*:\s*chosenProviderCampaignId/u,
  'choosing the client own campaign must fall back to the self-healing path',
)
// A linked campaign deleted in Instantly must stop being offered, rather than
// 404ing on every send while still showing as a send target. Only a 404 counts,
// for the same reason it does on the client's own mapping.
assert.match(
  edge,
  /function readChosenProviderCampaign[\s\S]*?error\.status !== 404\) throw error;[\s\S]*?forgetDeadCampaignLink\([\s\S]*?"CAMPAIGN_LINK_DELETED"/u,
  'a deleted linked campaign must be dropped as a send target and named',
)
assert.match(
  edge,
  /forgetDeadCampaignLink[\s\S]*?\.update\(\{ provisioned_at: null \}\)[\s\S]*?\.eq\("workspace_id", workspaceId\)/u,
  'clearing a dead link must stay inside the workspace',
)
// The chosen read must go through that path, not a bare request.
assert.doesNotMatch(
  edge,
  /chosenProviderCampaignId\s*\n?\s*\?\s*providerCampaign\(/u,
  'the chosen campaign must not be read without the dead-link handler',
)

// Creating in Instantly and linking locally cannot share a transaction, so the
// retry after a failure between them must converge on the campaign already
// created rather than build a second one.
assert.match(
  edge,
  /orphan \?\? await outreach\.createCampaign\(/u,
  'creating a campaign must reuse an adoptable orphan first',
)
assert.match(
  edge,
  /function findAdoptableProviderCampaign[\s\S]*?candidate\.name === providerName && candidate\.rendersOurPitch/u,
  'adoption must require an exact name and our own sequence',
)
assert.match(
  edge,
  /function findAdoptableProviderCampaign[\s\S]*?if \(error\) return null;[\s\S]*?!linked\.has\(candidate\.id\)/u,
  'a campaign already linked to somebody must never be adopted',
)

// The claim taken at the top of ensureProviderCampaign must still be held when
// it writes. The reaper frees a claim after five minutes, and a slow call
// returning afterwards would otherwise overwrite the mapping that replaced it.
assert.match(
  edge,
  /const claimedAt = new Date\(\)\.toISOString\(\);/u,
  'the claim timestamp must be kept for the final write',
)
assert.ok(
  (edge.match(/\.eq\("provider_sync_started_at", claimedAt\)/gu) || []).length === 2,
  'both the success and failure writes must be conditional on the claim',
)
assert.match(
  edge,
  /if \(!written\) \{[\s\S]*?provider_setup_lost_claim[\s\S]*?orphaned_instantly_campaign_id/u,
  'a lost claim must record the campaign it orphaned',
)

// Which campaign a lead went into is the only record of the sequence a host is
// in, so it has to be readable and not merely written.
assert.match(edge, /"instantly_lead_status",\s*\n\s*"instantly_campaign_id",/u)
assert.match(edge, /instantly_campaign_id: target\.instantly_campaign_id,/u)

// "Gone from Instantly" may only be claimed against an exhaustive listing. The
// page cap means a large workspace comes back short, and calling those
// campaigns deleted would strip send targets that work perfectly.
assert.match(
  adapter,
  /if \(!next \|\| next === startingAfter\) \{\s*\n\s*complete = true;/u,
  'completeness must mean the pages actually ran out',
)
assert.match(
  edge,
  /missing_from_provider: listingComplete && !statusById\.has\(providerId\)/u,
  'a campaign may only be called deleted when the listing was complete',
)
assert.match(
  edge,
  /sendable: rendersById\.get\(providerId\) === true \|\|\s*\n?\s*\(Boolean\(provisionedAt\) &&\s*\n?\s*!\(listingComplete && !statusById\.has\(providerId\)\)\)/u,
  'a campaign known to be deleted must not be offered as sendable',
)

// Saving the link list must not demote a campaign this app built.
assert.match(
  edge,
  /provisioned_at: existingProvisionedById\.get\(campaignId\) \?\? null/u,
  'client-links-set must carry provisioned_at forward',
)

const connectionProjection = edge.match(/function connectionDto[\s\S]*?return \{([\s\S]*?)\n  \};\n\}/u)?.[1]
assert.ok(connectionProjection, 'the integration response must use an explicit DTO')
assert.match(connectionProjection, /api_key_last_four/u)
assert.doesNotMatch(connectionProjection, /api_key_ciphertext|api_key_iv/u)

assert.match(provider, /const INSTANTLY_API_ORIGIN = "https:\/\/api\.instantly\.ai"/u)
assert.match(provider, /const INSTANTLY_API_PREFIX = "\/api\/v2"/u)
assert.match(provider, /Deno\.env\.get\("INSTANTLY_CREDENTIAL_ENCRYPTION_KEY"\)/u)
assert.match(provider, /AES-GCM/u)
assert.match(provider, /Authorization: `Bearer \$\{apiKey\}`/u)
assert.match(provider, /path\.includes\(":\/\/"\)/u)
assert.match(provider, /"\/workspaces\/current"/u)
assert.match(provider, /"\/accounts"/u)
assert.match(provider, /include_tags: "true"/u)
assert.match(provider, /"\/accounts\/analytics\/daily"/u)
assert.match(provider, /"\/accounts\/warmup-analytics"/u)
assert.match(provider, /const MAX_DAILY_ANALYTICS_EMAILS = 200/u)
assert.match(provider, /const MAX_WARMUP_ANALYTICS_EMAILS = 100/u)

for (const table of [
  'workspace_instantly_integrations',
  'workspace_client_campaigns',
  'workspace_client_campaign_targets',
]) {
  assert.match(migration, new RegExp(`ALTER TABLE public\\.${table} ENABLE ROW LEVEL SECURITY`, 'u'))
  assert.match(
    migration,
    new RegExp(`REVOKE ALL ON TABLE public\\.${table} FROM anon, authenticated`, 'u'),
  )
  assert.match(
    migration,
    new RegExp(`GRANT SELECT, INSERT, UPDATE, DELETE[\\s\\S]*?ON TABLE public\\.${table} TO service_role`, 'u'),
  )
}
assert.match(migration, /provider_workspace_id UUID NOT NULL UNIQUE/u)
assert.match(migration, /UNIQUE \(workspace_id, client_id\)/u)
assert.match(migration, /UNIQUE \(campaign_id, shortlist_podcast_id\)/u)
assert.match(migration, /FOREIGN KEY \(workspace_id, client_id, campaign_id\)[\s\S]*?REFERENCES public\.workspace_client_campaigns\(workspace_id, client_id, id\)/u)
for (const column of [
  'research_notes',
  'follow_up_1_subject',
  'follow_up_1_body',
  'follow_up_2_subject',
  'follow_up_2_body',
]) {
  assert.match(sequenceMigration, new RegExp(`ADD COLUMN ${column} TEXT`, 'u'))
}
assert.match(sequenceMigration, /research_notes IS NULL OR char_length\(research_notes\) <= 10000/u)
assert.match(sequenceMigration, /follow_up_1_subject IS NULL OR char_length\(follow_up_1_subject\) <= 300/u)
assert.match(sequenceMigration, /follow_up_2_body IS NULL OR char_length\(follow_up_2_body\) <= 20000/u)
assert.match(config, /\[functions\.workspace-client-campaigns\]\s+verify_jwt = true/u)

// Workspace research prompts: owner-gated writes, workspace-scoped before the
// client_id requirement, and generated frontend defaults in sync with the
// canonical docs/pitch-research-prompts.json.
const promptsMigration = readFileSync('supabase/migrations/20260726000400_workspace_research_prompts.sql', 'utf8')
assert.match(promptsMigration, /char_length\(content\) BETWEEN 1 AND 20000/u)
assert.match(promptsMigration, /REVOKE ALL PRIVILEGES ON TABLE public\.workspace_research_prompts FROM PUBLIC, anon, authenticated/u)
assert.match(edge, /if \(action === "prompts-set"\)[\s\S]*?requireIntegrationOwner\(access\)[\s\S]*?requireResearchPromptId\(body\.prompt_id\)[\s\S]*?requireString\(body\.content, "content", \{ max: 20_000 \}\)/u)
assert.match(edge, /if \(action === "prompts-reset"\)[\s\S]*?requireIntegrationOwner\(access\)/u)
assert.match(edge, /workspace\.research_prompts\.updated/u)
assert.match(edge, /workspace\.research_prompts\.reset/u)
const promptsGetIndex = edge.indexOf('action === "prompts-get"')
const clientIdRequirement = edge.indexOf('const clientId = requireUuid(body.client_id, "client_id")')
assert.ok(promptsGetIndex > 0 && clientIdRequirement > promptsGetIndex, 'prompt actions must not require client_id')

const canonicalPrompts = JSON.parse(readFileSync('docs/pitch-research-prompts.json', 'utf8'))
const generatedDefaults = readFileSync('src/lib/researchPromptDefaults.ts', 'utf8')
for (const [promptId, prompt] of Object.entries(canonicalPrompts.prompts)) {
  assert.ok(
    generatedDefaults.includes(JSON.stringify(prompt.content)),
    `researchPromptDefaults.ts is out of sync with docs JSON for ${promptId} — regenerate it`,
  )
  assert.ok(
    generatedDefaults.includes(JSON.stringify(prompt.system)),
    `researchPromptDefaults.ts system prompt out of sync for ${promptId}`,
  )
}

process.stdout.write('Workspace Client Campaign Edge contract checks passed\n')

// inbox-nudge-tick, the automatic follow-up to quiet hosts, was deleted
// (2026-11-04). Nothing may bring it back by accident.
assert.ok(!existsSync('supabase/functions/inbox-nudge-tick'), 'inbox-nudge-tick is deleted')
assert.doesNotMatch(config, /\[functions\.inbox-nudge-tick\]/u)

// Auto-enrollment: opt-in per client, deterministic pre-filter before any
// model call, claim before billing, and review-only output.
assert.match(enrollTick, /Deno\.env\.get\('ENROLL_TICK_SECRET'\)/u)
assert.match(enrollTick, /x-enroll-secret/u)
assert.match(enrollTick, /\.in\('ai_sdr_mode', \['auto_draft', 'auto_send'\]\)/u)
assert.match(enrollTick, /detectDeterministicReply/u)
assert.match(enrollTick, /draft_claim_email_id/u)
assert.ok(
  enrollTick.indexOf('draft_claim_email_id') < enrollTick.indexOf('generateReplyPackage({'),
  'the enrollment claim must precede the model call',
)
assert.match(enrollTick, /status: 'review'/u)
// Automated sending was removed on 2026-07-26: the drafting tick must never
// call the provider send endpoint, and no package may ever become eligible.
// Every generated package stops in review, where a person sends it.
assert.ok(
  !enrollTick.includes('/emails/reply'),
  'the enrollment tick must never call the provider send endpoint',
)
assert.match(enrollTick, /auto_send_eligible_at: null/u)
assert.ok(
  !enrollTick.includes('dispatchDueAutoSends'),
  'the auto-send dispatch phase must stay removed',
)
// The shared module no longer defines send authority for anyone.
assert.ok(
  !sdrShared.includes('AUTO_SEND_LABELS') && !sdrShared.includes('packageIsAutoSendable'),
  'inboxSdr must not export an auto-send gate',
)
// Shared generator: deterministic filters exist and the profile gate holds.
assert.match(sdrShared, /SDR_PROFILE_NOT_READY/u)
assert.match(sdrShared, /OPT_OUT_PATTERNS/u)
assert.match(config, /\[functions\.inbox-enroll-tick\]\nverify_jwt = false/u)

// Per-client AI SDR prompts: owner-gated writes, inbox ids only, and the
// generator resolves client -> workspace -> shipped default.
// Every stage is client-overridable. The extractor exclusion mirrored the AI
// SDR card's curation, but the research-flow editor offers every stage — the
// filter only meant one stage that saved everywhere else 400ed there.
assert.match(edge, /const CLIENT_PROMPT_IDS = RESEARCH_PROMPT_IDS;/u)
assert.match(edge, /action === "client-prompts-set"[\s\S]*?requireIntegrationOwner\(access\)/u)
assert.match(edge, /action === "client-prompts-reset"[\s\S]*?requireIntegrationOwner\(access\)/u)
assert.match(sdrShared, /from\('client_ai_sdr_prompts'\)[\s\S]*?\.eq\('client_id', clientId\)/u)
assert.match(sdrShared, /clientPrompt[\s\S]*?workspacePrompt[\s\S]*?replyDefault\.content/u)
// Server-owned review recovery (2026-08-07): staged packages must survive the
// provider window. The list synthesizes any review-status state row whose
// thread is no longer in the window, flags it aged-out, and anchors its id to
// the inbound message the draft answers so a reply still lands on the right
// turn of the thread.
assert.match(edge, /const visibleThreadKeys = new Set\(dedupedThreads\.map/u)
assert.match(edge, /row\.status === "review"\s*\n\s*&& !row\.suppressed_at/u)
assert.match(edge, /window_aged_out: true/u)
assert.match(edge, /draftRecord\.based_on_email_id\s*\n?\s*: `state:\$\{threadKey\}`/u)

// Re-anchored 2026-08-07: the interested-only skip now advances the cursor
// explicitly — skips must be marked handled or the cursor eats them (the
// deep-dive's lost-replies bug). The interested-only gate itself is unchanged.
assert.match(enrollTick, /email\.i_status !== 1\) \{ advanceCursor\(createdAt\); continue \}/u)
// The nudge prompt is really consumed: its resolved content is appended to
// the reply call as the nudge-array guidance.
assert.match(sdrShared, /FOLLOW-UP NUDGE GUIDANCE/u)
assert.match(sdrShared, /resolvePrompt\('inbox_nudges', nudgeDefault\.content\)/u)

// Journey links: marking a conversation booked creates the placement against
// the outreach it came from, exactly once, and finishes that target.
assert.match(edge, /status === "booked" && leadEmail[\s\S]*?workspace_client_campaign_targets/u)
assert.match(edge, /campaign_target_id: target\.id[\s\S]*?shortlist_podcast_id: target\.shortlist_podcast_id/u)
assert.match(edge, /\.update\(\{ status: "completed"[\s\S]*?\.in\("status", \["in_outreach", "replied"\]\)/u)
// The launch path enforces the same approval gate as its siblings.
assert.match(edge, /addCampaignTargets\(context, campaign, \[\s*shortlistPodcastId,\s*\], \{ requireApproved: true \}\)/u)
// Scheduled sync: shared secret only, no user input, bounded per run.
assert.match(edge, /Deno\.env\.get\("CAMPAIGN_SYNC_SECRET"\)/u)
assert.match(edge, /x-campaign-sync-secret/u)

// Prompt enrichment: the SDR sees what we pitched and what research found,
// so a reply never repeats the opening email or invents show details.
assert.match(sdrShared, /pitch_sent: pitchSent/u)
assert.match(sdrShared, /podcast_research: podcastResearch/u)
assert.match(sdrShared, /from\('workspace_client_campaign_targets'\)[\s\S]*?pitch_subject, pitch_body/u)

// Send to Client Campaign creates the Instantly lead in the campaign itself
// (Jonathan's decision, 2026-07-27), which means preparing contacts the host
// whenever that campaign is live. Everything below exists because of that.

// The same relationship gate the launch path runs. Without it the faster path
// would be the unguarded one, and an opt-out would be reachable by preparing.
assert.match(
  edge,
  /async function stageCampaignLead\([\s\S]*?workspace_podcast_relationships_v1[\s\S]*?CAMPAIGN_CONTACT_SUPPRESSED[\s\S]*?CAMPAIGN_CONTACT_IN_CONVERSATION/u,
)
// Staging must never activate the campaign — that stays an explicit decision.
const stageBody = edge.match(/async function stageCampaignLead\([\s\S]*?\n\}\n/u)
assert.ok(stageBody, 'stageCampaignLead must exist')
assert.doesNotMatch(
  stageBody[0],
  /\/activate/u,
  'preparing a pitch must not activate the provider campaign',
)
// Copy a host has already received cannot be rewritten underneath them.
assert.match(stageBody[0], /CAMPAIGN_PITCH_LOCKED[\s\S]*?already moved through the sequence/u)
assert.match(stageBody[0], /email_reply_count > 0[\s\S]*?CAMPAIGN_PITCH_LOCKED/u)
// The pasted v2 create-lead endpoint, with the campaign attached.
assert.match(stageBody[0], /outreach\.addLead\(providerCampaignValue\.id, \{[\s\S]*?\{ skipIfInCampaign: true \}/u)
assert.match(adapter, /if \(options\.skipIfInCampaign\) \{[\s\S]*?"\/leads", \{[\s\S]*?campaign: campaignId,[\s\S]*?skip_if_in_campaign: true/u)
// Whether the host is now in a sending sequence travels back to the caller, so
// the dialog can never report "saved" when the truth is "sent".
assert.match(stageBody[0], /willSend: providerCampaignValue\.status === 1/u)
assert.match(edge, /will_send: staged\?\.willSend \?\? false/u)
assert.match(edge, /action: "workspace\.client_campaign\.podcast_prepared"[\s\S]*?will_send: staged\?\.willSend \?\? false/u)
// The provider call happens before the local write, so a refusal never leaves a
// row claiming a lead that does not exist.
const prepareAction = edge.match(/action === "prepare-podcast"[\s\S]*?action === "upsert"/u)
assert.ok(prepareAction, 'prepare-podcast action must exist')
assert.ok(
  prepareAction[0].indexOf('await stageCampaignLead(')
    < prepareAction[0].indexOf('.from("workspace_client_campaign_targets")\n        .update({\n          research_notes'),
  'the lead must be created before the target row records it',
)
// Editing stays open until launch: a staged lead is no longer the lock.
assert.match(prepareAction[0], /target\.launched_at \|\|\s+\["launching", "in_outreach", "replied", "completed"\]/u)
assert.doesNotMatch(prepareAction[0], /target\.instantly_lead_id \|\|/u)

// The dialog must state which of the two things the button does.
assert.match(prepDialog, /const submitWillSend = campaignIsLive && validEmail\(normalizedEmail\)/u)
assert.match(prepDialog, /submitWillSend \? 'Send to Client Campaign \(goes live\)' : alreadyStaged \? 'Update in Client Campaign' : 'Send to Client Campaign'/u)
// (the will_send warning moved from a toast into the confirmation panel,
// asserted below)
assert.match(stagingMigration, /ADD COLUMN IF NOT EXISTS lead_staged_at TIMESTAMPTZ/u)
assert.match(stagingMigration, /ADD COLUMN IF NOT EXISTS lead_staged_campaign_status INTEGER/u)

// A consequential action deserves a completion state, not a toast that leaves.
// The dialog holds a confirmation naming the contact, the campaign, and whether
// the sequence is running, with the next step spelled out.
assert.match(prepDialog, /setStagedResult\(\{[\s\S]*?willSend: result\.will_send/u)
// The confirmation is its own component; the dialog hands it the result.
const stagedConfirmation = readFileSync('src/components/workspace/PitchStagedConfirmation.tsx', 'utf8')
assert.match(prepDialog, /<PitchStagedConfirmation\s+result=\{stagedResult\}/u)
assert.match(stagedConfirmation, /aria-label="Pitch added to client campaign"/u)
// Three outcomes, not two. "Paused" and "no lead exists" both mean nothing is
// going out today, but only one of them is finished work — reporting a lead
// that was never created sends somebody to Instantly to look for a host who is
// not there.
assert.match(stagedConfirmation, /const noLead = !result\.leadStaged\s+const live = result\.leadStaged && result\.willSend/u)
assert.match(
  stagedConfirmation,
  /noLead \? 'Nothing to send — no lead yet' : live \? 'Live — sends automatically' : 'Paused — nothing sends yet'/u,
  'the confirmation must separate a live send, a paused campaign and a missing lead',
)
// Only the unfinished outcome is a warning; a send the operator confirmed is not.
assert.match(stagedConfirmation, /noLead \? 'border-amber-300 bg-amber-50' : 'border-emerald-200 bg-emerald-50\/60'/u)
assert.match(
  stagedConfirmation,
  /noLead\s+\? `The podcast and its sequence are saved[\s\S]*?No lead was created[\s\S]*?: live\s+\? `\$\{host\} was[\s\S]*?: `\$\{host\} was[\s\S]*?as a lead/u,
  'the lead sentence may only render when a lead was staged',
)
// The next pitch is offered only for finished work, never beside a missing lead.
assert.match(stagedConfirmation, /\{nextPitch && !noLead && \(/u)
assert.doesNotMatch(
  prepDialog.match(/onSuccess: async \(result\) => \{[\s\S]*?\n    \},/u)[0],
  /onOpenChange\(false\)/u,
  'a successful send must land on a confirmation, not close the dialog',
)
// Sending into a live campaign asks first, because there is no draft state on
// the other side of it and nothing can be recalled.
assert.match(
  prepDialog,
  /onClick=\{\(\) => \(submitWillSend \? setConfirmSendOpen\(true\) : prepareMutation\.mutate\(\)\)\}/u,
)
assert.match(prepDialog, /Add and start sending/u)
assert.match(prepDialog, /To add the lead without sending, pause/u)
// Reopening a staged podcast says so, so a second send is an update by choice.
assert.match(prepDialog, /const alreadyStaged = Boolean\(target\?\.lead_staged_at\) && !target\?\.launched_at/u)

// Removing a staged podcast: the undo. Deleting the provider lead stops what
// has not been sent; nothing can recall what has, and the confirmation says so.
assert.match(edge, /action === "unstage-podcast"[\s\S]*?requireCampaignManager\(access\)/u)
const unstageAction = edge.match(/action === "unstage-podcast"[\s\S]*?action === "upsert"/u)
assert.ok(unstageAction, 'unstage-podcast action must exist')
assert.match(unstageAction[0], /outreach\.removeLead\(\s*target\.instantly_campaign_id \?\? campaign\.instantly_campaign_id,\s*target\.instantly_lead_id,/u)
assert.match(adapter, /async removeLead[\s\S]*?`\/leads\/\$\{encodeURIComponent\(leadId\)\}`,\s*\{ method: "DELETE" \}/u)
// Launched outreach owns approval, an activated campaign, and reply tracking;
// unwinding it here would leave launched_at pointing at a deleted lead.
assert.match(unstageAction[0], /if \(target\.launched_at\)[\s\S]*?CAMPAIGN_TARGET_ALREADY_LAUNCHED/u)
// Already gone at the provider is the state we asked for, not a failure.
assert.match(unstageAction[0], /error instanceof OutreachProviderError && error\.status === 404[\s\S]*?if \(!missing\) throw error/u)
assert.match(unstageAction[0], /instantly_lead_id: null,[\s\S]*?lead_staged_at: null,[\s\S]*?lead_staged_campaign_status: null/u)
assert.match(unstageAction[0], /action: "workspace\.client_campaign\.lead_removed"/u)
assert.match(provider, /method\?: "GET" \| "POST" \| "PATCH" \| "DELETE"/u)
assert.match(prepDialog, /removeWorkspaceCampaignLead/u)
assert.match(prepDialog, /cannot recall what has/u)
// A refused send stays on screen next to the draft it refers to, carrying the
// code that identifies which check refused and which action it refused.
assert.match(prepDialog, /const \[prepareError, setPrepareError\] = useState<[\s\S]{0,200}source: 'prepare' \| 'remove'[\s\S]{0,40}>\(null\)/u)
// Sending and removing share one alert; a retry wired to the wrong one would
// email a host the operator was trying to take out of the campaign.
assert.match(prepDialog, /else if \(retrying === 'remove'\) removeMutation\.mutate\(\)/u)
// The undo offered right after a send needs the alert the footer no longer has.
assert.match(prepDialog, /errorAlert=\{prepareErrorAlert\}/u)
assert.match(stagedConfirmation, /\{errorAlert && <div className="mt-6 w-full max-w-xl text-left">\{errorAlert\}<\/div>\}/u)
assert.match(prepDialog, /role="alert"[\s\S]*?This pitch was not sent to Client Campaign/u)
assert.doesNotMatch(
  prepDialog.match(/const prepareMutation = useMutation\(\{[\s\S]*?\n  \}\)/u)[0],
  /toast\.error/u,
  'a refused send belongs in the dialog, not in a notification that fades',
)

// Marking a conversation interested has to move it. The write goes to the LEAD
// via /leads/update-interest-status, while the bucket is decided by i_status on
// the provider's EMAIL rows — different records, so the operator's decision is
// recorded locally and read in preference to what the emails still say.
// The inbox names a managed campaign by its local row id; Instantly only knows
// its own. The id is resolved before the provider call, and one that belongs to
// no campaign in this workspace is refused rather than passed through.
const interestAction = edge.match(/action === "inbox-interest-set"[\s\S]*?action === "inbox-thread-state"/u)
assert.ok(interestAction, 'inbox-interest-set action must exist')
assert.match(interestAction[0], /from\("workspace_client_campaigns"\)[\s\S]*?\.eq\("id", interestCampaignId\)/u)
assert.match(interestAction[0], /from\("client_instantly_campaign_links"\)[\s\S]*?\.eq\("instantly_campaign_id", interestCampaignId\)/u)
assert.match(interestAction[0], /CAMPAIGN_NOT_FOUND/u)
assert.match(interestAction[0], /campaign_id: providerInterestCampaignId/u)
assert.doesNotMatch(interestAction[0], /\{ campaign_id: interestCampaignId \}/u)
assert.match(edge, /action === "inbox-interest-set"[\s\S]*?from\("workspace_inbox_lead_interest"\)[\s\S]*?\.upsert\(\{[\s\S]*?contact_email: leadEmail\.trim\(\)\.toLowerCase\(\)/u)
assert.match(edge, /interested: interestByLeadEmail\.has\(leadEmail\)\s+\? interestByLeadEmail\.get\(leadEmail\) === 1\s+: interestValue === 1/u)
assert.match(edge, /interest_status: interestByLeadEmail\.has\(leadEmail\)/u)
// Same normalization trap as the suppression list: a stored override that does
// not match lower(btrim(...)) would silently apply to nobody.
assert.match(
  leadInterestMigration,
  /CONSTRAINT workspace_inbox_lead_interest_email_normalized_check\s+CHECK \(contact_email = lower\(btrim\(contact_email\)\) AND contact_email <> ''\)/u,
)
assert.match(leadInterestMigration, /CREATE POLICY workspace_inbox_lead_interest_isolation/u)
assert.match(leadInterestMigration, /FORCE ROW LEVEL SECURITY/u)

assert.match(edge, /suppressed: suppressedEmails\.has\(leadEmail\)/u)
assert.match(edge, /from\("workspace_outreach_suppressions"\)\s+\.select\("contact_email"\)/u)

// A request to stop must be caught wherever it arrives, not only on threads the
// enroll tick happens to process — it processes none while a client's SDR
// profile is incomplete, which is how a plain opt-out stayed contactable.
assert.match(edge, /opt_out_detected: detectDeterministicReply\(bodyText \|\| ""\) === "opt_out"/u)
assert.match(sdrShared, /do\\s\+not\\s\+\(\?:send\|reply\|respond\|write\)/u)
// Activating a campaign changes what a button on another page does. That is
// stated at the moment of the decision rather than discovered afterwards.
assert.match(campaignDetail, /This also changes Send to Client Campaign/u)
assert.match(campaignDetail, /without a separate launch step/u)
assert.match(
  campaignDetail,
  /onClick=\{\(\) => \(campaignIsRunning \? runningMutation\.mutate\(false\) : setConfirmActivateOpen\(true\)\)\}/u,
)
// Pausing needs no confirmation: it only ever reduces what goes out.
assert.equal(
  [...campaignDetail.matchAll(/setConfirmActivateOpen\(true\)/gu)].length,
  2,
  'both activation controls must confirm, and neither pause path may',
)

// The schedule page asserted "Monday–Friday, 9-5, 15+ minutes" from hardcoded
// strings under a heading claiming it was what Instantly applied. Nothing read
// the provider, so the card could not disagree with reality. It now reports
// what the campaign actually holds.
assert.match(providerCore, /interface ProviderSchedule \{[\s\S]*?days: boolean\[\];/u)
assert.match(edge, /provider_schedule: provider\.schedule,\s+provider_email_gap: provider\.emailGap,/u)
assert.match(edge, /provider_schedule: campaign\.provider_schedule \?\? null/u)
assert.match(scheduleMigration, /ADD COLUMN IF NOT EXISTS provider_schedule JSONB/u)
assert.match(scheduleMigration, /ADD COLUMN IF NOT EXISTS provider_email_gap INTEGER/u)
// No hardcoded window may survive on that page.
assert.doesNotMatch(campaignDetail, /The standard safe window applied to this campaign/u)
for (const claim of ['Monday–Friday', '9:00 AM–5:00 PM', '15\\+ minutes']) {
  assert.doesNotMatch(
    campaignDetail,
    new RegExp(`>${claim}<`, 'u'),
    `"${claim}" must be read from Instantly, never asserted`,
  )
}
// Unsynced reads as unknown rather than as the old default.
assert.match(campaignDetail, /Nothing read yet[\s\S]*?deliberately blank rather than guessed/u)
// The day-index convention is stated where it is applied, and to the operator,
// together with where it came from. The provider documents it nowhere, and its
// own schema example reads as Monday-to-Friday while meaning Sunday-to-Thursday
// — so the code has to say this was established by observation, or the next
// reader takes the example at face value exactly as this codebase once did.
assert.match(campaignDetail, /API reference never states which weekday each index is/u)
assert.match(campaignDetail, /established by observation[\s\S]*?Instantly showed Sunday selected and Friday clear/u)
assert.match(campaignDetail, /does not state the mapping anywhere; this was confirmed against a real campaign/u)
assert.match(campaignDetail, /providerTimezoneMismatch/u)

// The Master Inbox is retired: the outreach suite no longer carries it.
assert.doesNotMatch(outreachSuite, /master-inbox|MasterInboxPreview/u)

// A paged provider inbox shared by every campaign can push a client's reply
// past the end. Silence would make a short window look like the whole inbox.
assert.match(edge, /let truncated = false;/u)
assert.match(edge, /if \(page === pagesPerScope - 1\) truncated = true;/u)
assert.match(edge, /if \(requestsMade > 0 && error\.status === 429\) \{\s+truncated = true;/u)
// Unclaimed campaigns must not crowd claimed replies out of the window: with
// few enough claimed campaigns each is read on its own, inside the same budget.
assert.match(edge, /const MAX_INBOX_REQUESTS = 3;/u)
assert.match(edge, /claimedProviderCampaignIds\.length <= MAX_INBOX_REQUESTS\s+\? claimedProviderCampaignIds\s+: \[null\]/u)
assert.match(edge, /if \(scopeCampaignId\) query\.set\("campaign_id", scopeCampaignId\);/u)

// Nudges follow the campaign's real window, not a fixed weekday assumption
// that could disagree with it in either direction.
assert.match(sdrShared, /export function withinSendWindow\(timezone: string, window\?: CampaignSendWindow \| null\)/u)
assert.match(sdrShared, /if \(to <= from\) return true/u)

// The reading pane read received mail only, so an operator answered having
// never seen what was pitched. The full thread is available on request, and
// only for campaigns this workspace has claimed.
assert.match(edge, /action === "inbox-thread-messages"/u)
const threadMessagesAction = edge.match(/action === "inbox-thread-messages"[\s\S]*?action === "inbox-draft"/u)
assert.ok(threadMessagesAction, 'inbox-thread-messages action must exist')
assert.match(threadMessagesAction[0], /if \(!campaignId \|\| !claimed\.has\(campaignId\)\) return \[\]/u)
assert.match(threadMessagesAction[0], /direction: email\.ue_type === 2 \? "inbound" : "outbound"/u)
assert.match(threadMessagesAction[0], /eaccount: typeof email\.eaccount === "string"/u)

// Campaign totals refresh: one provider call for the whole workspace, using
// the list analytics endpoint rather than one overview call per client.
const campaignsPage = readFileSync('src/pages/app/WorkspaceCampaigns.tsx', 'utf8')
const campaignService = readFileSync('src/services/workspaceCampaigns.ts', 'utf8')

assert.match(provider, /"\/campaigns\/analytics"/u)
assert.match(provider, /query\.append\("ids", id\)/u)
assert.match(provider, /exclude_total_leads_count/u)
// Only campaigns that were asked for may be written back: dropping the filter
// makes the endpoint answer for every campaign on the API key.
assert.match(provider, /if \(!requested\.has\(campaignId\)\) continue;/u)
// The list endpoint does not report these, so a bulk refresh must not zero them.
assert.match(
  provider,
  /export function withStoredOpportunityCounts[\s\S]*?total_interested: fresh\.total_interested \|\| previous\.total_interested/u,
)
assert.match(
  provider,
  /export function withStoredOpportunityCounts[\s\S]*?total_meeting_booked: fresh\.total_meeting_booked \|\|\s*previous\.total_meeting_booked/u,
)

// Sliced to the next action rather than to one named handler, so moving this
// block does not silently widen the slice over unrelated code.
const refreshAnalyticsAction = edge.match(
  /action === "refresh-analytics"[\s\S]*?\n {4}if \(action ===/u,
)
assert.ok(refreshAnalyticsAction, 'refresh-analytics action must exist')
assert.match(refreshAnalyticsAction[0], /requireOnlyKeys\(body, \["action", "workspace_id"\]\)/u)
assert.match(refreshAnalyticsAction[0], /requireCampaignManager\(access\)/u)
assert.match(refreshAnalyticsAction[0], /INSTANTLY_NOT_CONNECTED/u)
// A campaign mid-sync is left to its own writer.
assert.match(refreshAnalyticsAction[0], /\.in\("provider_sync_state", \["idle", "error"\]\)/u)
assert.match(refreshAnalyticsAction[0], /\.bulkCampaignAnalytics\(/u)
assert.match(refreshAnalyticsAction[0], /withStoredOpportunityCounts\(/u)
// Totals are not per-recipient state: stamping last_synced_at here would claim
// a full sync that never ran.
assert.doesNotMatch(
  refreshAnalyticsAction[0],
  /last_synced_at:/u,
  'a totals refresh must not claim a full campaign sync',
)
assert.match(refreshAnalyticsAction[0], /workspace\.client_campaign\.analytics_refreshed/u)
// A campaign the provider no longer answers for keeps its last known numbers.
assert.match(refreshAnalyticsAction[0], /if \(!fresh\) \{\s*missing \+= 1;\s*return;\s*\}/u)

assert.match(campaignService, /action: 'refresh-analytics'/u)
// The sync button lives on the shared connection card (Client Campaigns and
// workspace settings both render it) since fbe5ae39.
const connectionCard = readFileSync('src/components/workspace/OutreachConnectionCard.tsx', 'utf8')
assert.match(connectionCard, /refreshWorkspaceCampaignAnalytics\(workspaceId\)/u)
// The count that could not be refreshed is reported, not folded into success.
assert.match(connectionCard, /result\.missing > 0/u)

// Mailboxes: the sending day is the campaign's day, mailboxes carry the client
// they send for, and connecting one writes the campaign that does the sending.
const mailboxInfra = readFileSync('supabase/functions/workspace-mailbox-infra/index.ts', 'utf8')
const mailboxesTable = readFileSync('src/components/workspace/MailboxesTable.tsx', 'utf8')
const mailboxView = readFileSync('src/lib/mailboxView.ts', 'utf8')
const mailboxCells = readFileSync('src/components/workspace/mailboxes/MailboxCells.tsx', 'utf8')

// A UTC day rolls over during the American sending window, so an afternoon of
// sending read as zero from late afternoon onwards.
assert.match(provider, /export function localCalendarDay\(timeZone: string/u)
assert.match(provider, /new Intl\.DateTimeFormat\("en-CA", \{\s*timeZone,/u)
assert.match(provider, /export async function getInstantlyAccountSendHistory/u)
assert.doesNotMatch(
  provider,
  /getInstantlyDailyAccountSends/u,
  'the UTC-day send counter must not come back',
)
assert.match(edge, /const workspaceTimeZone = commonCampaignTimeZone\(/u)
assert.match(edge, /send_day_timezone: workspaceTimeZone/u)
assert.match(edge, /send_history: history/u)

const mailboxesAction = edge.match(/action === "mailboxes"[\s\S]*?action === "overview"/u)
assert.ok(mailboxesAction, 'mailboxes action must exist')
// Who a mailbox sends for comes from campaign rows already held, not a second
// record of ownership that could disagree with what actually sends.
// Normalized on lookup: the campaign side lowercases sender emails when the map
// is built, and Instantly account emails keep their original casing, so a raw
// get() showed an actively-sending mailbox as connected to nothing.
assert.match(mailboxesAction[0], /campaigns: linksByEmail\.get\(account\.email\.trim\(\)\.toLowerCase\(\)\) \?\? \[\]/u)

// Same reason as above: sliced to the next action, not to a named neighbour.
// Anchored on the handler's own if-line: the action name also appears in the
// generic client gate's unassign exemption above it.
// The mailbox page waits on this whole action. The workspace's own campaign
// rows are read while Instantly answers, and the account snapshot is written
// alongside the analytics requests rather than ahead of them.
assert.match(
  mailboxesAction[0],
  /const senderLinksRead = readMailboxSenderLinks\(context\.admin, workspaceId\);[\s\S]*?await outreach\.listAccounts\(\)[\s\S]*?await senderLinksRead;/u,
)
assert.match(mailboxesAction[0], /Promise\.allSettled\(\[\s*saveAccountsSnapshot\(/u)

const assignAction = edge.match(/if \(action === "mailbox-assign"\) \{[\s\S]*?\n {4}if \(action ===/u)
assert.ok(assignAction, 'mailbox-assign action must exist')
assert.match(assignAction[0], /requireCampaignManager\(access\)/u)
assert.match(assignAction[0], /verifySelectedAccounts\(\[email\], accounts\)/u)
// A draft records association only; a disconnected mailbox may be on it, but
// never one outside this workspace's Instantly account.
assert.match(assignAction[0], /INSTANTLY_SENDER_UNKNOWN/u)
// Assigning before any campaign exists starts the client's local draft row
// instead of refusing every mailbox with CAMPAIGN_NOT_FOUND.
assert.match(assignAction[0], /body\.assigned\s*\? await ensureLocalCampaign\(context, workspaceId, requireClientRow\(\)\)/u)
// Emptying a launched campaign's sender list stops it without saying so.
assert.match(assignAction[0], /CAMPAIGN_NEEDS_SENDER/u)
assert.match(assignAction[0], /mailbox_assigned|mailbox_unassigned/u)

// Winnr: credits come back when the provider refuses, orders move on without
// somebody watching, and a failed warmup start is recorded rather than hidden.
// The refund reverses the exact debits by entry id — a grant here laundered
// expiring credit into permanent credit and let a fail-then-retry replay the
// charges free. A mid-list charge failure refunds what was already taken.
assert.match(mailboxInfra, /async function refundMailboxCredits\(/u)
assert.match(mailboxInfra, /await refundCredits\(authContext\.admin, \{\s*\n\s*workspaceId,\s*\n\s*entryId,/u)
assert.match(mailboxInfra, /await refundMailboxCredits\(authContext, workspaceId, orders, chargedEntryIds\)\s*\n\s*throw error/u)
assert.match(mailboxInfra, /async function advanceMailboxOrder\(/u)
assert.match(mailboxInfra, /advanceMailboxOrder\(authContext, workspaceId, winnrKey\.apiKey, order\)\s*\n\s*\.catch/u)
assert.match(mailboxInfra, /warmingError = 'Mailboxes were created but warmup could not be started/u)
assert.match(mailboxInfra, /warming_enabled_at: warmingError \? null : warmingEnabledAt/u)
assert.match(mailboxInfra, /action === 'warming-retry'/u)

// The page states the Winnr requirement instead of offering a wizard that
// cannot run, and never offers the purchase flow to a non-manager.

// Problems first, by one derived status rather than the warmup score, and the
// SMTP reason on the row as a label and hint with the raw text one click away.
assert.match(mailboxView, /export function effectiveStatus\(account: WorkspaceMailboxAccount\): EffectiveStatus/u)
assert.match(mailboxView, /compareNullsLast\(sortValue\(sort\.key, left\), sortValue\(sort\.key, right\), sign\)[\s\S]*?\|\| left\.email\.localeCompare/u)
assert.match(mailboxCells, /linkifyText\(raw\)/u)
assert.match(mailboxCells, /rel="noopener noreferrer"/u)
assert.match(mailboxesTable, /useMailboxList\(allAccounts\)/u)

// Why a campaign is not sending. The provider reports it on every sync and it
// used to be discarded, so an Active campaign that sent nothing all day
// explained itself nowhere short of opening Instantly.
const notSendingMigration = readFileSync(
  'supabase/migrations/20260728001900_campaign_not_sending_status.sql',
  'utf8',
)
const campaignDetailPage = readFileSync('src/pages/app/WorkspaceCampaignDetail.tsx', 'utf8')

assert.match(notSendingMigration, /ADD COLUMN IF NOT EXISTS provider_not_sending_status INTEGER/u)
assert.match(adapter, /const notSendingStatus = typeof item\.not_sending_status === "number"/u)
assert.match(edge, /provider_not_sending_status: campaign\.provider_not_sending_status \?\? null/u)
assert.match(edge, /provider_not_sending_status: provider\.notSendingStatus/u)
assert.match(campaignDetailPage, /function notSendingStatusLabel\(status: number \| null\)/u)
// Every documented code, and an unrecognised one said out loud rather than
// swallowed by a build that predates it.
for (const phrase of [
  /outside its sending window/u,
  /Waiting for a lead to process/u,
  /reached its daily sending limit/u,
  /hit its own daily limit/u,
  /reason code \$\{status\}/u,
]) assert.match(campaignDetailPage, phrase)

// Bounces and unsubscribes were synced on every campaign and shown nowhere.
assert.match(campaignsPage, /label="Bounce rate"/u)
assert.match(campaignsPage, /bounced · \$\{unsubscribedCount\} unsubscribed/u)
// A percentage of nothing must not read as a reassuring zero.
assert.match(campaignsPage, /whole > 0 \? `\$\{Math\.round\(\(part \/ whole\) \* 100\)\}%` : '—'/u)

// The workspace prompt editor offers nine stages, the edge function accepts
// nine, and the table's CHECK allowed seven — so saving an inbox prompt at
// workspace level passed every application check and then failed on the
// database. Derive both lists and compare them, rather than restating either.
const workspacePromptMigration = readFileSync(
  'supabase/migrations/20260729000100_workspace_prompt_inbox_stages.sql',
  'utf8',
)
const clientPromptMigration = readFileSync(
  'supabase/migrations/20260726001400_client_ai_sdr_prompts.sql',
  'utf8',
)
function checkedPromptIds(sql) {
  const match = sql.match(/prompt_id IN \(([\s\S]*?)\)/u)
  assert.ok(match, 'prompt_id CHECK list not found')
  return [...match[1].matchAll(/'([a-z_]+)'/gu)].map((entry) => entry[1]).sort()
}
const edgePromptIds = (() => {
  const match = edge.match(/const RESEARCH_PROMPT_IDS = \[([\s\S]*?)\];/u)
  assert.ok(match, 'RESEARCH_PROMPT_IDS not found')
  return [...match[1].matchAll(/"([a-z_]+)"/gu)].map((entry) => entry[1]).sort()
})()
assert.deepEqual(checkedPromptIds(workspacePromptMigration), edgePromptIds)
// The two prompt layers must offer the same stages, or a prompt is editable
// for one client and unsavable for the workspace it belongs to.
assert.deepEqual(checkedPromptIds(clientPromptMigration), edgePromptIds)

// Research uses the customer's connected provider account and never quotes
// an application-credit price in the pitch dialog.
assert.match(prepDialog, /creditCostSuffix\('research_run', \{ byo: byoAi \}\)/u)
assert.doesNotMatch(prepDialog, /creditsLabel\(CREDIT_COSTS\.research_run\)/u)
assert.doesNotMatch(prepDialog, /included with your plan/iu)

// Contact discovery uses live web search independently of pitch prompt overrides.
const shortlistEdge = readFileSync(
  'supabase/functions/workspace-client-shortlist/index.ts',
  'utf8',
)
assert.match(shortlistEdge, /discoverHostLinkedin\(/u)

// ---- prompt variable registry -------------------------------------------
// docs/prompt-variables.json is canonical; both TS files are generated from it
// by scripts/generate-prompt-variables.mjs. Assert all three agree, so a hand
// edit to a mirror fails here instead of drifting quietly.
const variableRegistry = JSON.parse(
  readFileSync('docs/prompt-variables.json', 'utf8'),
)
function mirrorVariables(source) {
  return [...source.matchAll(
    /\{ id: '([a-z_]+)', group: '([a-z]+)'(?:, column: '([a-z_]+)')?(?:, profile: '([a-z_]+)')?, type: '([a-z_]+)'/gu,
  )]
    .map((match) => ({
      id: match[1], group: match[2], column: match[3], profile: match[4], type: match[5],
    }))
}
// The per-stage response fields the generator derives, rebuilt here from the
// rule rather than read back from the mirrors: {{<stage>_response}} carries a
// stage's whole answer, and the naming rule is the feature. A generator that
// started naming them anything else would pass a mirror-to-mirror comparison
// and quietly break every prompt that reaches for a stage by its own name.
const stageResponseSpecs = Object.entries(variableRegistry.stage_responses.stages)
const stageResponseVariables = stageResponseSpecs.map(([stage, spec]) => ({
  id: `${stage}_response`,
  group: 'run',
  column: undefined,
  profile: undefined,
  type: 'long_text',
  label: spec.label,
  producedBy: stage,
  aliases: spec.aliases ?? [],
}))
// Inserted at the head of the run group, matching the generator: a stage's own
// name is offered above the older name for the same answer.
const firstRunIndex = variableRegistry.variables.findIndex((variable) => variable.group === 'run')
const canonicalSource = firstRunIndex === -1
  ? [...variableRegistry.variables, ...stageResponseVariables]
  : [
    ...variableRegistry.variables.slice(0, firstRunIndex),
    ...stageResponseVariables,
    ...variableRegistry.variables.slice(firstRunIndex),
  ]
const canonicalVariables = canonicalSource.map((variable) => ({
  id: variable.id,
  group: variable.group,
  column: variable.column,
  profile: variable.profile,
  type: variable.type,
}))

// A stage without a response field is a stage whose output no later prompt can
// name. Adding a prompt and forgetting the entry fails here rather than shipping
// a stage that silently cannot be read.
const promptRegistry = JSON.parse(readFileSync('docs/pitch-research-prompts.json', 'utf8'))
const stagesWithResponses = new Set(stageResponseSpecs.map(([stage]) => stage))
for (const promptId of Object.keys(promptRegistry.prompts)) {
  assert.ok(
    stagesWithResponses.has(promptId),
    `${promptId} has no stage_responses entry, so nothing can reference its output`,
  )
}
for (const stage of stagesWithResponses) {
  assert.ok(
    Object.hasOwn(promptRegistry.prompts, stage),
    `stage_responses names ${stage}, which is not a prompt`,
  )
}

// An alias must name a variable that already exists: aliases are the older
// names shipped and saved prompts still use, and one pointing at nothing would
// declare a compatibility promise the registry does not keep.
const declaredIds = new Set(variableRegistry.variables.map((variable) => variable.id))
const claimedAliases = new Set()
for (const variable of stageResponseVariables) {
  for (const alias of variable.aliases) {
    assert.ok(declaredIds.has(alias), `${variable.id} aliases {{${alias}}}, which is not a registry variable`)
    assert.ok(!claimedAliases.has(alias), `{{${alias}}} is claimed as an alias by two stages`)
    claimedAliases.add(alias)
  }
}
const edgeMirror = mirrorVariables(
  readFileSync('supabase/functions/_shared/promptVariables.ts', 'utf8'),
)
const appMirror = mirrorVariables(readFileSync('src/lib/promptVariables.ts', 'utf8'))
assert.equal(edgeMirror.length, canonicalVariables.length)
assert.deepEqual(edgeMirror, canonicalVariables)
assert.deepEqual(appMirror, canonicalVariables)

// Every {{variable}} a shipped prompt references must exist in the registry,
// or the field picker offers a prompt-author less than the prompts already use.
// The exception is a prompt writing ABOUT placeholder syntax: the filler leaves
// an unregistered token alone precisely so that prose survives, and listing it
// here keeps a genuine typo from passing as prose.
const PROSE_TOKENS = new Set(['placeholders'])
const shippedPrompts = readFileSync('src/lib/researchPromptDefaults.ts', 'utf8')
const referenced = new Set(
  [...shippedPrompts.matchAll(/\{\{([a-z_]+)\}\}/gu)].map((match) => match[1]),
)
const registryIds = new Set(canonicalVariables.map((variable) => variable.id))
for (const name of referenced) {
  if (PROSE_TOKENS.has(name)) continue
  assert.ok(registryIds.has(name), `{{${name}}} is used by a prompt but missing from the registry`)
}

// Both executors load the registry's full column set. Research used to select
// five columns of which four reached a prompt; the pitch stage, which actually
// writes the emails, then read six of the thirty research had.
// A registry column that does not exist breaks EVERY research run, because
// PostgREST fails the whole select rather than the one field — and the repo
// migrations cannot settle which columns exist (two CREATE TABLE IF NOT EXISTS
// public.podcasts migrations disagree). So the registry is checked against a
// captured production schema instead of against the migrations.
const sourceColumns = JSON.parse(readFileSync('docs/prompt-source-columns.json', 'utf8'))
for (const variable of canonicalVariables) {
  if (!variable.column) continue
  const table = variable.group === 'podcast' ? 'podcasts' : 'clients'
  assert.ok(
    sourceColumns.tables[table].includes(variable.column),
    `${variable.id} reads ${table}.${variable.column}, which is not in the captured schema`,
  )
}

// The column lists are built once from the registry...
assert.match(
  shortlistEdge,
  /const CLIENT_PROMPT_COLUMNS = `\$\{CLIENT_VARIABLE_COLUMNS\.join\(', '\)\}, ai_sdr_profile`/u,
)
assert.match(shortlistEdge, /const PODCAST_PROMPT_COLUMNS = PODCAST_VARIABLE_COLUMNS\.join\(', '\)/u)
assert.match(
  shortlistEdge,
  /const PITCH_CATALOG_COLUMNS = `\$\{PODCAST_VARIABLE_COLUMNS\.join\(', '\)\}, recent_episodes`/u,
)
// ...and both executors select them. The pitch stage read a hand-written six
// columns while research read the registry's thirty.
assert.equal(
  shortlistEdge.match(/\.select\(CLIENT_PROMPT_COLUMNS\)/gu)?.length,
  3,
  'research, pitch and the editor preview must load the client AI SDR profile',
)
assert.match(shortlistEdge, /\.select\(PODCAST_PROMPT_COLUMNS\)/u)
assert.match(shortlistEdge, /\.select\(PITCH_CATALOG_COLUMNS\)/u)
assert.match(
  shortlistEdge,
  /import \{\s*buildClientVariables,\s*buildEpisodeVariables,\s*buildPodcastVariables,\s*CLIENT_VARIABLE_COLUMNS,\s*decodeFeedText,\s*formatPromptValue,\s*isPromptVariable,\s*PODCAST_VARIABLE_COLUMNS,\s*STAGE_RESPONSE_TARGETS,\s*\} from '\.\.\/_shared\/promptVariables\.ts'/u,
)
// Every stage builds its variables through the same helpers, so no two can
// disagree about how much of a show they can see. Research, pitch generation
// share this registry. Contact discovery uses only public podcast context.
assert.equal(shortlistEdge.match(/buildPodcastVariables\(/gu)?.length, 2)
assert.equal(shortlistEdge.match(/buildClientVariables\(/gu)?.length, 2)
assert.equal(shortlistEdge.match(/buildEpisodeVariables\(/gu)?.length, 2)
// The inbox reply stage reads the catalogue too, from storage only — an
// inbound reply must not trigger a provider fetch.
const inboxSdr = readFileSync('supabase/functions/_shared/inboxSdr.ts', 'utf8')
assert.match(inboxSdr, /\.\.\.buildPodcastVariables\(row\)/u)
assert.match(inboxSdr, /\.\.\.buildEpisodeVariables\(row\?\.recent_episodes\)/u)
assert.match(inboxSdr, /\.\.\.buildClientVariables\(client\)/u)
assert.ok(
  !/ensureEpisodesCaptured|fetchPodcastHosts/u.test(inboxSdr),
  'the inbox path must read stored capture only, never fetch',
)
assert.match(inboxSdr, /if \(!isPromptVariable\(key\)\) return match/u)

// The pitch revision stage runs in the pitch scope and gets all of it; it used
// to receive only the draft and the flags it was being asked to fix.
// The draft reaches it through the registry, so the stage's own
// {{write_email_response}} and the older {{sequence_json}} carry the same JSON.
assert.match(
  shortlistEdge,
  /\.\.\.pitchVariables,(?:\s*\/\/[^\n]*\n)*\s*\.\.\.stageOutputVariables\(\{ write_email: JSON\.stringify\(sequence\) \}\)/u,
)

// Values are formatted by declared type before filling, so a false boolean and
// a zero cannot reach a prompt looking like missing data.
const sharedVariables = readFileSync('supabase/functions/_shared/promptVariables.ts', 'utf8')
assert.match(sharedVariables, /formatPromptValue\(\s*variable\.id,\s*values\[variable\.column\]/u)
assert.match(sharedVariables, /formatPromptValue\(variable\.id, profile\[variable\.profile\]\)/u)

// The filler substitutes registered variables only. Filling every token turned
// clean_email's rule about unfilled placeholders into "unfilled Not available
// must never appear".
assert.match(shortlistEdge, /if \(!isPromptVariable\(key\)\) return match/u)

// Each stage's result becomes a field the stages after it can reference, and
// it is published by stage rather than by field name — one value reaching the
// stage's own {{<stage>_response}} and every older name for the same answer,
// so the two can never disagree.
assert.match(shortlistEdge, /publishStageOutput\('host_info', hostReport/u)
assert.match(shortlistEdge, /publishStageOutput\('guest_info', guestReport/u)
assert.match(shortlistEdge, /publishStageOutput\('find_topics', topicProposal/u)
assert.match(
  shortlistEdge,
  /const publishStageOutput = \(promptId: string, value: string \| null\) => \{\s*\n\s*for \(const id of STAGE_RESPONSE_TARGETS\[promptId\] \?\? \[\]\) stageVariables\[id\] = value/u,
)
// ...including the first stage's. Every response field is seeded null and the
// first stage's pointer is set only once the report block exists: stage one is
// the only stage sent WITHOUT that block, so an eagerly-seeded pointer aims the
// first prompt at nothing.
assert.match(
  shortlistEdge,
  /Object\.values\(STAGE_RESPONSE_TARGETS\)\.flat\(\)\.map\(\(id\) => \[id, null\]\)/u,
)
// Seeded BEFORE baseVariables, never after: a stage response sharing a name
// with real catalogue data (host_name) must not blank the data it shares with.
assert.match(
  shortlistEdge,
  /Object\.values\(STAGE_RESPONSE_TARGETS\)\.flat\(\)\.map\(\(id\) => \[id, null\]\),\s*\n\s*\),\s*\n\s*\.\.\.baseVariables,/u,
)
assert.match(
  shortlistEdge,
  /const reportBlock = `<research_report>[^`]*`(?:\s*\/\/[^\n]*\n)*\s*publishStageOutput\('podcast_research', '\(provided in the research report section above\)'\)/u,
)
// ...and the pitch stage can name what research produced, not just the
// concatenated report it used to receive.
for (const runVariable of ['clean_description', 'fit_reasons', 'selected_angle']) {
  assert.ok(
    new RegExp(`^\\s*${runVariable}:`, 'mu').test(shortlistEdge),
    `pitch generation must expose ${runVariable} as a prompt variable`,
  )
}
// The research stages reach the pitch through the registry, so a stage added
// later arrives without anyone editing this object.
assert.match(
  shortlistEdge,
  /\.\.\.stageOutputVariables\(\{\s*\n\s*podcast_research: researchReport,\s*\n\s*host_info:/u,
)

// A stage refuses to run when a field it requires is absent for this podcast.
// The whole point is that this costs nothing, so the gate must come BEFORE the
// charge, not after it. These two assertions are the money: a later edit that
// moves chargeCredits back above the gate reintroduces billing a podcast for
// discovering it can never be pitched.
const requirementsShared = readFileSync('supabase/functions/_shared/promptRequirements.ts', 'utf8')
assert.match(requirementsShared, /export function resolveRequiredVariables/u)
assert.match(requirementsShared, /export function missingRequiredVariables/u)
// The registry is the authority on what may be required; SQL only checks shape.
assert.match(requirementsShared, /if \(!isPromptVariable\(id\)\) throw new Error/u)

assert.match(
  shortlistEdge,
  /await gateStage\('podcast_research'\)\s*\n\s*await chargeCredits\(/u,
  'the research run must gate required fields before charging a credit',
)
assert.ok(
  shortlistEdge.indexOf("throw new HttpError(409, 'PITCH_BLOCKED'")
    < shortlistEdge.indexOf("operationType: 'query_generation'"),
  'pitch generation must block on a missing required field before charging',
)
// A blocked run is not a failed one: the catch must let it past before it
// rewrites progress as failed and logs a cost for work never done.
assert.match(
  shortlistEdge,
  /catch \(error\) \{[\s\S]{0,400}?if \(error instanceof RequirementBlock\)/u,
  'a requirement block must be handled before the generic failure path',
)

// Requirements are owner-gated and validated, exactly like the prompts.
for (const action of [
  'prompt-requirements-get',
  'prompt-requirements-set',
  'client-prompt-requirements-get',
  'client-prompt-requirements-set',
  'client-prompt-requirements-reset',
]) {
  assert.ok(
    edge.includes(`action === "${action}"`),
    `workspace-client-campaigns must expose ${action}`,
  )
}
assert.match(edge, /"prompt-requirements-set"[\s\S]{0,200}requireIntegrationOwner\(access\)/u)
assert.match(edge, /"client-prompt-requirements-set"[\s\S]{0,220}requireCampaignManager\(access\)/u)
assert.match(edge, /"client-prompt-requirements-reset"[\s\S]{0,220}requireCampaignManager\(access\)/u)

// The prompt editor's field preview is built by the same function the run uses.
// A hand-written mirror of that mapping is what the editor carried before, and
// it answered "Mapped at run time" for two thirds of the registry.
assert.match(shortlistEdge, /function buildBaseVariables\(input: \{/u)
assert.ok(
  (shortlistEdge.match(/buildBaseVariables\(\{/gu) ?? []).length >= 2,
  'the run and the preview must both build their variables through buildBaseVariables',
)
// Opening an editor must never become a provider call or a charge.
const previewAction = shortlistEdge.slice(
  shortlistEdge.indexOf("if (action === 'prompt-preview')"),
  shortlistEdge.indexOf("if (action === 'research-run')"),
)
assert.ok(previewAction.length > 0, 'workspace-client-shortlist must expose prompt-preview')
assert.ok(!previewAction.includes('chargeCredits('), 'the preview must not charge a credit')
assert.ok(!previewAction.includes('runResearchPrompt('), 'the preview must not call the model')
assert.ok(
  !previewAction.includes('ensureEpisodesCaptured(') && previewAction.includes('readStoredEpisodes('),
  'the preview must read the stored capture, never refetch from Podscan',
)

// Every research stage goes through one runner, so a stage cannot be added
// that quietly skips the shared prompt fill.
assert.match(shortlistEdge, /const runStage = async \(/u)
for (const stage of ['podcast_research', 'host_info', 'guest_info', 'find_topics']) {
  assert.ok(
    shortlistEdge.includes(`runStage('${stage}'`),
    `${stage} must run through runStage so its output is published to later stages`,
  )
}
// A stage's answer reaches the next stage whole.
//
// Stages could once declare named fields to return, which appended a trailing
// JSON block to the prompt and parsed values back out of it — reshaping and
// then re-stripping the answer on the way through. {{<stage>_response}} carries
// the whole answer now, so none of that survives: no declared shape appended to
// a prompt, and nothing cut off the end of a report on the way back.
for (const removed of [
  'buildOutputInstruction',
  'parseOutputFields',
  'splitOutputBlock',
  'resolveOutputFields',
  'workspace_prompt_outputs',
  'client_prompt_outputs',
]) {
  assert.ok(
    !shortlistEdge.includes(removed),
    `the run must not reshape a stage answer through ${removed}`,
  )
}
assert.match(
  shortlistEdge,
  /\{ \.\.\.parts, instruction: fillPromptTemplate\(promptContent\(promptId\), stageVariables\) \}/u,
)

// The storage behind declared fields is gone too, not just the code that read
// it: endpoints that accept writes nothing consumes are how a removed feature
// comes back as half of one.
for (const removed of [
  'prompt-outputs-get',
  'prompt-outputs-set',
  'client-prompt-outputs-get',
  'client-prompt-outputs-set',
  'workspace_prompt_outputs',
  'client_prompt_outputs',
  'normalizeOutputFields',
  'promptOutputs.ts',
]) {
  assert.ok(
    !edge.includes(removed),
    `workspace-client-campaigns must not still carry ${removed}`,
  )
}
assert.ok(
  !existsSync('supabase/functions/_shared/promptOutputs.ts'),
  '_shared/promptOutputs.ts has no callers left and must not be reintroduced',
)

// The angles are the only thing that differs between the three sequence
// options — everything else the pitch is written from is one shared cached
// block — so whoever writes the angles decides what every pitch says. They must
// come from the stage that proposes them under its own rules, not from a
// cheaper pass re-deriving three of its own from a truncated copy.
assert.match(
  canonicalPrompts.prompts.find_topics.content,
  /MACHINE-READABLE ANGLES \(required, and the last thing in your answer\)/u,
  'find_topics must return its angles as structure, not only as prose',
)
// Stated in the system prompt, not only in the instruction. The instruction
// sits at the end of a prompt that already carries three other "requirements"
// sections, and the first live run skipped the block entirely — with room to
// spare, so it was ignored rather than truncated. The angles decide what every
// pitch says, which makes this an output contract rather than a preference.
assert.match(
  canonicalPrompts.prompts.find_topics.system,
  /Your answer ALWAYS ends with the fenced JSON angles block/u,
  "find_topics' system prompt must require the angles block",
)
// The fallback stays silent to the operator and loud in the logs: a run must
// not fail over a missing block, but which model wrote the angles must be
// answerable without reading the database.
assert.match(
  shortlistEdge,
  /find_topics returned no angles block; falling back to the structuring pass/u,
)
assert.match(shortlistEdge, /const split = splitStructuredAngles\(topicRaw\)\s*\n\s*topicProposal = split\.prose\s*\n\s*proposedAngles = split\.angles/u)
assert.match(
  shortlistEdge,
  /const pitchAngles = proposedAngles\.length > 0\s*\n\s*\? proposedAngles\.map\(\(angle\) => \(\{ title: angle\.title, description: angle\.description \}\)\)\s*\n\s*: derivedAngles/u,
  "find_topics' own angles must win, with the structuring pass left as the fallback",
)
// ai_pitch_angles renders on the prospect dashboard and the client approval
// view. The grounding is our reasoning about the show and must never be written
// to a column a client reads — that is how a strategy note reaches a host.
assert.ok(
  !/ai_pitch_angles:[^\n]*grounding/u.test(shortlistEdge),
  'ai_pitch_angles must carry title and description only, never the grounding',
)
assert.match(
  shortlistEdge,
  /pitch_angles_structured: proposedAngles\.length > 0 \? proposedAngles : null/u,
  'the grounding belongs in the research document, which is server-side only',
)
// The pitch is written from the evidence the angle was chosen on, not from its
// title alone. Absent for a podcast researched before this shipped, so the
// pitch path must treat it as optional rather than requiring it.
assert.match(shortlistEdge, /WHAT THIS ANGLE IS BUILT ON: \$\{angleGrounding\}/u)
assert.match(shortlistEdge, /angleGrounding \? `WHAT THIS ANGLE IS BUILT ON/u)

// The screen's idea of a dead run is anchored to the backend's. A run that dies
// without writing a terminal status leaves the record saying "running", and the
// modal spun on one for two days because only the backend knew the lock had
// expired. The UI threshold is derived from this one and must stay derived: it
// is judged on the browser's clock, so it deliberately waits longer.
assert.match(
  shortlistEdge,
  /const RESEARCH_STALE_LOCK_MS = 3 \* 60 \* 1000/u,
  'the research lock expiry is mirrored by src/lib/researchProgress.ts',
)
const researchProgressLib = readFileSync('src/lib/researchProgress.ts', 'utf8')
assert.match(
  researchProgressLib,
  /export const RESEARCH_LOCK_STALE_AFTER_MS = 3 \* 60 \* 1000/u,
  'src/lib/researchProgress.ts must mirror RESEARCH_STALE_LOCK_MS',
)
assert.match(
  researchProgressLib,
  /export const RESEARCH_UI_STALE_AFTER_MS = RESEARCH_LOCK_STALE_AFTER_MS \* 3/u,
  'the UI threshold must stay derived from the lock expiry, never a second literal',
)

// The run outlives a single invocation. The platform kills one at about two
// minutes with no warning — no catch block, no terminal status — and five
// sequential model calls came to roughly that, so the only podcast that ever
// finished did so with ten seconds to spare. The run stops itself between
// stages instead, saving as it goes and asking to be called back.
assert.match(shortlistEdge, /const RUN_BUDGET_MS = 60_000/u)
assert.match(shortlistEdge, /const outOfTime = \(\) => Boolean\(batchJob\) \|\| Date\.now\(\) > runDeadline/u)
for (const nextStage of ['host_profile', 'guest_patterns', 'guest_fit']) {
  assert.ok(
    shortlistEdge.includes(`if (outOfTime()) return continueResponse('${nextStage}')`),
    `the run must be able to hand itself on before ${nextStage}`,
  )
}
assert.match(shortlistEdge, /continue_required: true/u)
// ...and the continuation must be able to get back IN. Every hand-off leaves
// the record saying "running" a second old, which is exactly what the
// concurrency lock rejects — so without the token the first continuation of
// every run was refused as a duplicate and the run only advanced when a human
// re-ran it after the lock aged out.
assert.match(shortlistEdge, /continue_token: startedAt,/u)
assert.ok(
  shortlistEdge.includes('const continuingThisRun = Boolean(')
  && shortlistEdge.includes('&& existingProgress.started_at === continueToken,')
  && shortlistEdge.includes('!continuingThisRun'),
  'the run must be able to re-enter its own lock to continue itself',
)
// blocked and failed are interrupted AFTER the credit is charged, so they must
// resume rather than restart — restarting mints a new started_at and charges a
// second credit for work already paid for.
assert.ok(
  shortlistEdge.includes("const resumableStatus = ['queued', 'running', 'blocked', 'failed']"),
  'an interrupted run must resume from every status it can stop on, or it is charged twice',
)
// Only a half-written document may be adopted. A run interrupted before its
// first stage saves leaves the PREVIOUS run's finished document in place;
// adopting it skips every stage and republishes old research as a fresh, paid
// result identical to what was already there.
assert.ok(
  shortlistEdge.includes('const savedDocument = resuming && priorDocument?.complete === false ? priorDocument : null'),
  'a resumed run must not adopt a completed document from an earlier run',
)
// A stage's model choice is only accepted where an executor honours it.
//
// One model call answers a host: the reply prompt owns the request and the
// nudge prompt is appended to it. So inbox_reply is selectable and inbox_nudges
// is not, and the two halves have to stay in step — accepting a model for
// inbox_reply while inboxSdr still hardcoded the default is exactly the
// "saved, but changes nothing" setting this pair exists to prevent.
assert.ok(
  edge.includes('const MODEL_SELECTABLE_PROMPT_IDS = RESEARCH_PROMPT_IDS.filter(')
  && edge.includes('(id) => id !== "inbox_nudges",'),
  'inbox_nudges has no model call of its own, so a choice for it must be refused rather than stored',
)
assert.ok(
  sdrShared.includes(".select('prompt_id, content, model')"),
  'inboxSdr must read the workspace model choice, not only the prompt wording',
)
assert.ok(
  sdrShared.includes('model: replyModel,')
  && sdrShared.includes('const replyModel = resolveInboxModel(workspacePromptRows.data, replyDefault.model)')
  && !sdrShared.includes('model: replyDefault.model,'),
  'the inbox request must run the workspace-chosen model, falling back to the shipped default',
)
// The nudge stage must not quietly acquire a model choice: honouring one means
// a second call, and doubling the tokens and the credit for every host reply.
assert.ok(
  sdrShared.includes("candidate?.prompt_id === 'inbox_reply'")
  && !/inbox_nudges'\s*\)?\s*\?\?/.test(sdrShared),
  'inbox_nudges must not resolve a model of its own — it rides inside the reply call',
)
// The inbox is retired, so the client prompts card no longer edits the inbox
// prompts or offers their model.
const sdrCard = readFileSync('src/components/workspace/ClientSdrPromptsCard.tsx', 'utf8')
assert.ok(
  !sdrCard.includes("'inbox_reply'") && !sdrCard.includes('setWorkspacePromptModel'),
  'the client prompts card must not offer the retired inbox prompts',
)
// Each stage is saved the moment it exists, or there would be nothing to
// resume from and a killed run would start over and die in the same place.
for (const stage of ['podcast_research', 'host_info', 'guest_info', 'find_topics']) {
  assert.ok(
    shortlistEdge.includes(`await saveStage('${stage}'`),
    `${stage} must be saved as it finishes so a resumed run can skip it`,
  )
}
// A resumed run is the SAME run: it keeps the original started_at, which is
// what makes the credit idempotency key match. Without that, making the run
// resumable would have made it billable per attempt.
assert.match(
  shortlistEdge,
  /idempotencyKey: `research:\$\{shortlistPodcastId\}:\$\{startedAt\}`/u,
  'a resumed research run must not be charged a second credit',
)
assert.match(
  shortlistEdge,
  /const startedAt = batchJob\?\.research_run_started_at \?\? \(resuming && typeof existingProgress\?\.started_at === 'string'\s*\n\s*\? existingProgress\.started_at/u,
)
// A completed run is not resumed — asking again there is a request for fresh
// research, which is what keeps Regenerate honest. Every other status is an
// interrupted run that was already charged for, so it continues.
assert.ok(
  shortlistEdge.includes('resumableStatus.includes(String(existingProgress.status))')
  && !shortlistEdge.includes("resumableStatus = ['queued', 'running', 'completed'"),
  'a completed run must start fresh; an interrupted one must continue',
)
// A half-written document holds real research but is not research: the pitch
// must refuse it rather than write from a run that never reached the end.
assert.match(shortlistEdge, /research_document: \{ \.\.\.partialDocument, complete: false \}/u)
assert.match(shortlistEdge, /if \(researchDocument\.complete === false\)/u)

// The no-transcript rule is stated when it is true, not carried permanently.
//
// It used to sit in two shipped prompts, describing a case that may never
// arise for the podcast in hand. Deleting it outright would have been wrong
// while nothing requires a transcript: it is the only thing standing between a
// transcript-less show and an invented episode reference. So it moved, and
// both paths must still emit it.
for (const marker of ['Do NOT invent an episode reference', 'quote bank skipped']) {
  assert.ok(
    shortlistEdge.includes(marker),
    `the run must still tell a transcript-less show: ${marker}`,
  )
}
assert.match(
  shortlistEdge,
  /baseVariables\.episode_transcript\s*\n\s*\?\s*''\s*\n\s*:\s*'No transcript is available/u,
  'the research context must state the rule only when there is no transcript',
)
assert.match(
  shortlistEdge,
  /variables\.episode_transcript\s*\n\s*\?\s*''\s*\n\s*:\s*'No transcript or episode content is available/u,
  'the pitch context must state the rule only when there is no transcript',
)
// ...and the prompts themselves no longer describe the case.
for (const promptId of ['podcast_research', 'write_email']) {
  assert.ok(
    !canonicalPrompts.prompts[promptId].content.includes('If NO transcript'),
    `${promptId} must not carry the no-transcript branch as permanent text`,
  )
}

// The do-not-contact list is about an address, so the gate has to ask about
// the address. The relationship check resolves one from the relationship row,
// the last touch, or a verified direct contact — a podcast whose only address
// is the free published one resolved to nothing, matched no suppression, and
// could be staged to an address sitting on the list.
assert.match(edge, /\.from\("workspace_outreach_suppressions"\)[\s\S]{0,260}\.eq\("contact_email", target\.contact_email\.trim\(\)\.toLowerCase\(\)\)/u)
assert.match(edge, /That address is on the workspace do-not-contact list/u)

// Legacy outreach webhooks answer unexpected failures generically; only
// payload problems the caller can fix are echoed back.
for (const webhook of ['campaign-reply-webhook', 'create-outreach-message']) {
  const source = readFileSync(`supabase/functions/${webhook}/index.ts`, 'utf8')
  assert.match(source, /class WebhookInputError extends Error \{\}/u, webhook)
  assert.match(source, /error: inputError \? error\.message : 'Something went wrong on our side\. Try again in a moment'/u, webhook)
  assert.match(source, /status: inputError \? 400 : 500/u, webhook)
  assert.doesNotMatch(source, /error instanceof Error \? error\.message/u, webhook)
}

// Inbox auto-draft writes are checked: an opt-out the tick could not record,
// or a draft it could not save, must not let the cursor pass the email — and
// a draft that could not be saved gives its charge back.
assert.match(enrollTick, /const \{ error: prefilterError \} = await admin[\s\S]*?if \(prefilterError\) throw prefilterError/u)
assert.match(enrollTick, /const \{ error: suppressionError \} = await admin[\s\S]*?if \(suppressionError\) throw suppressionError/u)
assert.match(
  enrollTick,
  /if \(draftSaveError\) \{[\s\S]*?await refundCredits\(admin, \{[\s\S]*?entryId: pkg\.chargeEntryId,[\s\S]*?throw new HttpError\(500, 'DRAFT_SAVE_FAILED'/u,
)
assert.match(enrollTick, /threadKey,\s+emailId,\s+\}\)/u)
// A throw for one reply is caught per email: the cursor freezes at it, the
// handled prefix is still written, the failure is recorded on the integration
// row, and a reply failing MAX_EMAIL_FAILURES ticks running is skipped.
assert.match(enrollTick, /\} catch \(error\) \{\s*\n\s*cursorFrozen = true\s*\n\s*if \(!emailFailure\) emailFailure = \{ emailId: loopEmailId, detail: failureDetail\(error\) \}\s*\n\s*skipped \+= 1\s*\n\s*break\s*\n\s*\}/u)
assert.ok(
  enrollTick.indexOf('if (!emailFailure) emailFailure = { emailId: loopEmailId') < enrollTick.indexOf('.update({ auto_draft_cursor_ts: cursorHigh })'),
  'the per-email catch must sit before the cursor write so the handled prefix is persisted',
)
assert.match(enrollTick, /const MAX_EMAIL_FAILURES = 3/u)
assert.match(enrollTick, /previousFailure\?\.emailId === loopEmailId &&\s*\n\s*previousFailure\.count >= MAX_EMAIL_FAILURES[\s\S]*?action: 'workspace\.inbox\.auto_draft_skipped'[\s\S]*?advanceCursor\(createdAt\)/u)
assert.match(enrollTick, /\.select\('workspace_id, status, api_key_ciphertext, api_key_iv, auto_draft_cursor_ts, last_error'\)/u)
assert.match(enrollTick, /await recordIntegrationError\(workspaceId, message\)/u)
assert.match(enrollTick, /if \(cursorError\) \{/u)
// The reply-package charge is keyed to the exact reply, with one spelling of
// the host address.
assert.match(sdrShared, /input\.leadEmail\.trim\(\)\.toLowerCase\(\)/u)
assert.match(sdrShared, /'inbox_reply_package',\s+workspaceId,\s+clientId,\s+input\.referenceKind,\s+leadEmail,\s+input\.threadKey \?\? null,\s+input\.emailId \?\? null,/u)
assert.match(sdrShared, /chargeEntryId: charge\.replayed \? null : charge\.entryId/u)

// Outreach providers: switching provider, base URL or provider workspace is
// refused while anything still carries the old provider's ids, including a
// campaign whose create is in flight.
{
  const connect = edge.slice(edge.indexOf('action === "connect-instantly"'))
  assert.match(connect, /connectionKind\(existing\) !== kind[\s\S]*?\(existing\.provider_base_url \?\? null\) !== baseUrl[\s\S]*?provider_sync_state\.in\.\(creating,syncing\)[\s\S]*?client_instantly_campaign_links[\s\S]*?workspace_client_campaign_targets[\s\S]*?\.not\("instantly_lead_id", "is", null\)[\s\S]*?PROVIDER_SWITCH_BLOCKED[\s\S]*?INSTANTLY_WORKSPACE_MISMATCH[\s\S]*?\.eq\("provider", kind\)/u)
}
// Raw Instantly calls (inbox actions) refuse any other provider's key.
assert.match(edge, /function integrationApiKey[\s\S]*?connectionKind\(connection\) !== "instantly"[\s\S]*?unsupportedFeature/u)
assert.match(enrollTick, /\.eq\('provider', 'instantly'\)/u)
// The scheduled sync gives each connection its own budget and runs them side
// by side, so one slow tenant-chosen host cannot starve the rest.
assert.match(edge, /const CRON_CONNECTION_BUDGET_MS = 40_000;/u)
// The sweep must rotate: ordering by last_verified_at (advanced only on
// success) let five always-failing connections starve every other workspace.
assert.match(edge, /\.eq\("status", "connected"\)[\s\S]{0,400}?\.order\("updated_at", \{ ascending: true \}\)/u)
assert.match(edge, /finally \{[\s\S]{0,300}?\.update\(\{ updated_at: new Date\(\)\.toISOString\(\) \}\)/u)
assert.match(edge, /if \(Date\.now\(\) > deadline\) break;[\s\S]*?Promise\.allSettled\([\s\S]*?\.map\(syncConnection\)/u)

console.log('Workspace Client Campaign inbox write-safety checks passed')

// Deleting a client campaign: manager-gated, platform first (so a platform
// failure leaves everything in place), already-gone tolerated, a lead staged
// into a linked campaign removed too, and audited.
{
  const del = edge.slice(edge.indexOf('if (action === "delete")'), edge.indexOf('if (action === "pause" || action === "resume")'))
  assert.ok(del.length > 0, 'delete action exists')
  assert.match(del, /requireOnlyKeys\(body, \["action", "workspace_id", "client_id", "local_only"\]\)[\s\S]*?requireCampaignManager\(access\)/u)
  // A live setup refuses; a dead one (past the reaper's five minutes) does not
  // strand the campaign, and its marker-named platform campaign is recovered.
  assert.match(del, /Date\.now\(\) - DELETE_CLAIM_TTL_MS[\s\S]*?provider_sync_started_at >= staleBefore[\s\S]*?CAMPAIGN_SYNC_IN_PROGRESS/u)
    // The row is claimed before any platform call, and handed back on failure.
  assert.match(del, /provider_sync_state: "syncing", provider_sync_started_at: deleteClaimedAt[\s\S]*?\.eq\("provider_sync_state", campaign\.provider_sync_state\)[\s\S]*?outreach\.deleteCampaign/u)
  assert.match(del, /catch \(error\) \{\s*await releaseClaim\(\);\s*throw error;/u)
  // local_only never touches the platform.
  assert.match(del, /if \(localOnly\) \{\s*providerOutcome = [^;]*"skipped"[^;]*;\s*\} else if/u)
  // Bookings lose only their link, before the cascade that would fail on them.
  assert.match(del, /\.from\("bookings"\)\s*\.update\(\{ campaign_target_id: null \}\)[\s\S]*?\.from\("workspace_client_campaigns"\)\s*\.delete\(\)/u)
  assert.match(del, /outreach\s*\.removeLead\([\s\S]*?outreach\.deleteCampaign\(platformId\)[\s\S]*?\.from\("workspace_client_campaigns"\)\s*\.delete\(\)/u)
  assert.match(del, /error\.status === 404/u)
  assert.match(del, /\.from\("client_instantly_campaign_links"\)\s*\.delete\(\)[\s\S]*?\.eq\("instantly_campaign_id", campaign\.instantly_campaign_id\)/u)
  assert.match(del, /\.eq\("id", campaign\.id\)\s*\.eq\("workspace_id", workspaceId\)\s*\.eq\("client_id", clientId\)/u)
  assert.match(del, /"workspace\.client_campaign\.deleted"/u)
  assert.match(providerCore, /deleteCampaign\(id: string\): Promise<"deleted" \| "paused">/u)
  assert.match(adapter, /async deleteCampaign[\s\S]*?`\/campaigns\/\$\{encodeURIComponent\(id\)\}`,\s*\{ method: "DELETE" \}/u)
}
// The first send time is written once and never moved: last_contact_at
// advances with every follow-up, and the client portal reads the first one.
// Every path that records a send must keep an existing value.
const guardedFirstContact = edge.match(/first_contact_at: target\.first_contact_at \?\?/gu) ?? []
assert.ok(
  guardedFirstContact.length >= 3,
  `every send path must record first_contact_at without overwriting it; found ${guardedFirstContact.length}`,
)
assert.ok(
  !/first_contact_at: lead\./u.test(edge),
  'first_contact_at must never be written straight from the provider, which would move it',
)

console.log('Workspace Client Campaign delete checks passed')
{
  const fix = readFileSync('supabase/migrations/20261112000100_bookings_campaign_target_fk_set_null_column.sql', 'utf8')
  assert.match(fix, /ON DELETE SET NULL \(campaign_target_id\);/u, 'a deleted target nulls only the booking link')
}

// Second review round: the delete's claim is honoured by every path that puts
// a lead on the platform, and a dead claim does not linger.
{
  const del = edge.slice(edge.indexOf('if (action === "delete")'), edge.indexOf('if (action === "pause" || action === "resume")'))
  const fn = (name) => edge.slice(edge.indexOf(`async function ${name}(`), edge.indexOf('\n}\n', edge.indexOf(`async function ${name}(`)))
  // Staging and launch re-read the row right before the platform write.
  assert.match(fn('stageCampaignLead'), /await assertCampaignNotBeingDeleted\(context\.admin, campaign\);\s*const outreach = await integrationProvider\(connection\);/u)
  assert.match(fn('launchTarget'), /await assertCampaignNotBeingDeleted\(context\.admin, campaign\);\s*const outreach = await integrationProvider\(connection\);/u)
  assert.match(fn('assertCampaignNotBeingDeleted'), /provider_sync_state === "syncing" && fresh[\s\S]*?CAMPAIGN_SYNC_IN_PROGRESS/u)
  // A lead added for a target whose campaign vanished meanwhile is taken back.
  assert.match(edge, /if \(action === "prepare-podcast"\)[\s\S]*?\.maybeSingle\(\);\s*if \(error \|\| !data\) \{[\s\S]*?removeLeadForDeletedCampaign\([\s\S]*?staged\.providerCampaignId,\s*staged\.leadId/u)
  // Launch's mapping write and the provider sync never clear a delete claim.
  assert.match(fn('launchTarget'), /provider_sync_state: "idle"[\s\S]*?\.neq\("provider_sync_state", "syncing"\)/u)
  assert.match(fn('syncProviderCampaignOnce'), /provider_sync_state: "idle"[\s\S]*?\.neq\("provider_sync_state", "syncing"\);/u)
  // Dead claims are reaped by cron and by the create path.
  assert.match(edge, /\.eq\("provider_sync_state", "syncing"\)\s*\.lt\("provider_sync_started_at", new Date\(Date\.now\(\) - DELETE_CLAIM_TTL_MS\)/u)
  assert.match(fn('ensureProviderCampaign'), /\.in\("provider_sync_state", \["creating", "syncing"\]\)\s*\.lt\("provider_sync_started_at", staleBefore\)/u)
  // A claim with no timestamp is busy; only an old one is stale.
  assert.match(del, /\(!campaign\.provider_sync_started_at \|\| campaign\.provider_sync_started_at >= staleBefore\)/u)
  // Release restores exactly, guarded on this delete's own claim.
  assert.match(del, /busyBefore\s*\?\s*\{ provider_sync_state: "error", provider_sync_started_at: null \}\s*:\s*\{ provider_sync_state: campaign\.provider_sync_state, provider_sync_started_at: campaign\.provider_sync_started_at \}[\s\S]*?\.eq\("provider_sync_started_at", deleteClaimedAt\)/u)
  assert.match(del, /if \(!claimed\) \{[\s\S]*?CAMPAIGN_SYNC_IN_PROGRESS/u)
  // Removing only here is the owner's call.
  assert.match(del, /if \(localOnly\) requireIntegrationOwner\(access\);/u)
  // A leftover setup campaign: exact name, never one another row maps.
  assert.match(del, /candidate\.name\.endsWith\(suffix\)[\s\S]*?workspace_client_campaigns[\s\S]*?client_instantly_campaign_links[\s\S]*?!taken\.has\(id\)/u)
  assert.match(del, /recoverOrphan = !campaign\.instantly_campaign_id && campaign\.provider_sync_state !== "idle"/u)
  // A second sweep after the platform deletes, and bookings unlinked in
  // workspace- and client-scoped batches.
  assert.match(del, /outreach\.deleteCampaign\(platformId\)[\s\S]*?targets = await readTargets[\s\S]*?removeStrayLeads\(lateStray\)/u)
  assert.match(del, /index \+= 200[\s\S]*?\.from\("bookings"\)[\s\S]*?\.eq\("workspace_id", workspaceId\)\s*\.eq\("client_id", clientId\)\s*\.in\("campaign_target_id", targetIds\.slice\(index, index \+ 200\)\)/u)
  assert.match(del, /local_only: localOnly/u, 'the audit says when the platform was left alone')
}
console.log('Workspace Client Campaign delete race checks passed')

// Creating the platform campaign on request: manager-only, refuses without a
// sender, honours a delete in progress, and goes through the one creator.
{
  const provision = edge.match(/if \(action === "provision"\) \{[\s\S]*?\n    \}\n/u)?.[0] ?? ''
  assert.ok(provision, 'the provision action must exist')
  assert.match(provision, /requireCampaignManager\(access\)/u, 'provisioning must be manager-only')
  assert.match(provision, /"CAMPAIGN_SENDER_REQUIRED"/u, 'provisioning must refuse a campaign with no sender')
  assert.match(provision, /verifySelectedAccounts\(/u, 'provisioning must check the senders are active')
  assert.match(provision, /assertCampaignNotBeingDeleted\(context\.admin, campaign\)/u, 'provisioning must not race a delete')
  assert.match(provision, /ensureProviderCampaign\(context, campaign, outreach\)/u, 'provisioning must use the one campaign creator')
  assert.doesNotMatch(provision, /createCampaign\(/u, 'provisioning must not create a campaign directly')
  assert.doesNotMatch(provision, /ensureLocalCampaign\(/u, 'a refused provision must not leave a local campaign row behind')
}


// A sync matches a target to its lead by email only when the target has been
// sent and the lead is not already another target's. Two shows sharing a host
// email once collided on the one-lead-per-target index and stopped the
// campaign's sync for good.
assert.match(edge, /const claimedLeadIds = new Set\(/u)
assert.match(edge, /if \(!lead \|\| claimedLeadIds\.has\(lead\.id\)\) continue;/u)
assert.doesNotMatch(edge, /leadsByEmail\.get\(target\.contact_email\)\s*\n?\s*:/u)
assert.match(edge, /const SENT_TARGET_STATUSES = new Set\(\[\s*"launching",\s*"in_outreach",\s*"replied",\s*"completed",\s*\]\)/u)
assert.match(edge, /!SENT_TARGET_STATUSES\.has\(target\.status\)\) continue;/u)
// One pitch's failed write is counted, not thrown, so the campaign's totals
// still land; a whole failed sync is written where the page shows it.
assert.match(edge, /if \(error\) \{\s*failedTargets \+= 1;\s*return;\s*\}/u)
assert.match(edge, /async function syncProviderCampaign\([\s\S]*?await syncProviderCampaignOnce\([\s\S]*?last_error: `Sync failed: \$\{safe\.message\}`/u)
// Launching a pitch does not claim the campaign's numbers were synced.
assert.match(edge, /instantly_campaign_id: activeCampaign\.id,[\s\S]{0,400}?No last_synced_at/u)

// Campaign replies: read-only, tenant-scoped, matched to the client's own
// pitches, and never stored or rendered as markup.
{
  const replies = edge.match(/if \(action === "campaign-replies"\) \{[\s\S]*?\n    \}\n/u)?.[0] ?? ''
  assert.ok(replies, 'campaign-replies action exists')
  assert.match(replies, /requireOnlyKeys\(body, \["action", "workspace_id", "client_id"\]\)/u)
  assert.match(replies, /readCampaign\(context\.admin, workspaceId, clientId\)/u)
  assert.match(replies, /!outreach\.capabilities\.replies[\s\S]*?supported: false/u)
  assert.match(replies, /\.eq\("workspace_id", workspaceId\)[\s\S]*?\.eq\("campaign_id", campaign\.id\)[\s\S]*?\.eq\("client_id", clientId\)/u)
  assert.match(replies, /collectProviderReplies\(outreach,/u)
  assert.match(edge, /outreach\.listReplies\(id, \{ limit: limitPerCampaign \}\)/u)
  const workspaceReplies = edge.match(/if \(action === "workspace-replies"\) \{[\s\S]*?\n    \}\n/u)?.[0] ?? ''
  assert.ok(workspaceReplies, 'workspace-replies action exists')
  assert.ok(
    edge.indexOf('action === "workspace-replies"') < edge.indexOf('const clientId = requireUuid(body.client_id, "client_id");'),
    'workspace-replies needs no client id',
  )
  assert.match(workspaceReplies, /requireOnlyKeys\(body, \["action", "workspace_id", "limit"\]\)/u)
  assert.match(workspaceReplies, /Math\.min\(body\.limit, 200\)/u, 'the Replies page limit is capped')
  assert.match(workspaceReplies, /relationship_podcast_id: relationshipFor\(/u)
  const relationshipLookup = edge.slice(edge.indexOf('async function relationshipIndex'), edge.indexOf('function replyTargetIndex'))
  assert.match(relationshipLookup, /\.is\("dismissed_at", null\)/u)
  assert.doesNotMatch(relationshipLookup, /\.(insert|upsert|update|delete)\(/u)
  assert.match(workspaceReplies, /\.from\("workspace_client_campaigns"\)[\s\S]*?\.eq\("workspace_id", workspaceId\)/u)
  assert.match(workspaceReplies, /\.from\("workspace_client_campaign_targets"\)[\s\S]*?\.eq\("workspace_id", workspaceId\)/u)
  assert.match(workspaceReplies, /MAX_WORKSPACE_REPLY_CAMPAIGNS/u)
  assert.doesNotMatch(workspaceReplies, /\.(insert|upsert|update|delete)\(/u, 'reading recent replies writes nothing')
  const recentCard = readFileSync('src/components/workspace/RecentRepliesCard.tsx', 'utf8')
  assert.doesNotMatch(recentCard, /dangerouslySetInnerHTML/u, 'recent reply bodies render as text')
  assert.match(recentCard, /enabled: open && connected/u, 'the platform is read only once the card is opened')
  assert.doesNotMatch(replies, /\.(insert|upsert|update|delete)\(/u, 'reply reading writes nothing')
  assert.match(providerCore, /listReplies\(\s*campaignId: string,/u)
  assert.match(providerCore, /export function plainTextFromHtml/u)
  const panel = readFileSync('src/components/workspace/CampaignRepliesPanel.tsx', 'utf8')
  assert.doesNotMatch(panel, /dangerouslySetInnerHTML/u, 'reply bodies render as text')
  assert.match(campaignDetail, /<TabsTrigger value="replies">/u)
}
