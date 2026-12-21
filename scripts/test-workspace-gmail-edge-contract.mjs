import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const fn = readFileSync('supabase/functions/workspace-gmail-connection/index.ts', 'utf8')
const shared = readFileSync('supabase/functions/_shared/gmailConnection.ts', 'utf8')
const appEmail = readFileSync('supabase/functions/_shared/appEmail.ts', 'utf8')
const clientNotify = readFileSync('supabase/functions/_shared/clientNotify.ts', 'utf8')
const portalEmail = readFileSync('supabase/functions/_shared/portalResetEmail.ts', 'utf8')
const onboarding = readFileSync('supabase/functions/_shared/workspaceOnboarding.ts', 'utf8')
const deletion = readFileSync('supabase/functions/workspace-deletion/index.ts', 'utf8')
const migration = readFileSync('supabase/migrations/20261219000100_workspace_gmail_connections.sql', 'utf8')
const config = readFileSync('supabase/config.toml', 'utf8')
const main = readFileSync('src/main.tsx', 'utf8')
const routes = readFileSync('src/App.tsx', 'utf8')
const privacy = readFileSync('src/pages/Privacy.tsx', 'utf8')

const block = (source, from, to) => {
  const start = source.indexOf(from)
  assert.ok(start >= 0, `missing block start: ${from}`)
  const end = to ? source.indexOf(to, start + from.length) : source.length
  assert.ok(end > start, `missing block end: ${to}`)
  return source.slice(start, end)
}

// A signed-in workspace member, never an anonymous caller and never a
// platform administrator acting as somebody else's owner.
assert.match(config, /\[functions\.workspace-gmail-connection\]\s+verify_jwt = true/u)
assert.match(fn, /requireAuthenticatedUser\(req\)/u)
assert.match(fn, /requireWorkspaceFeatureAccess\(context, workspaceId, \{/u)
// Seeing and removing a connection outlives the subscription; making one does not.
assert.match(fn, /billingRecovery: action === 'status' \|\| action === 'disconnect',/u)
assert.doesNotMatch(fn, /requirePlatformAdmin/u)
assert.doesNotMatch(fn, /allowAgentToken/u, 'a connected AI app must not be able to attach a mailbox')
assert.match(
  fn,
  /access\.role === 'owner' \|\| \(access\.role === 'platform_admin' && access\.workspace\.is_default === true\)/u,
  'only the owner (or the platform on its own default workspace) manages the connection',
)

// Every action that changes anything is owner-only. Status is the one read.
const startBlock = block(fn, "if (action === 'start')", "if (action === 'complete')")
const completeBlock = block(fn, "if (action === 'complete')", "requireOnlyKeys(body, ['action', 'workspace_id'])\n    if (action !== 'disconnect')")
const disconnectBlock = block(fn, "if (action !== 'disconnect')")
for (const [name, source] of [['start', startBlock], ['complete', completeBlock]]) {
  assert.match(source, /requireManager\(access\)/u, `${name} must be owner-only`)
}
// Disconnecting: the owner, or the person whose mailbox it is.
assert.match(
  disconnectBlock,
  /if \(!canManage\(access\) && !\(connection && connection\.connected_by === user\.id\)\) \{\s+throw new HttpError\(403/u,
)
assert.match(fn, /access\.role === 'member' && action !== 'disconnect'/u)

// A connection is one person's permission. It is used only while the person
// who made it still owns the workspace, and handed back once they do not.
const resolveSender = block(shared, 'export async function resolveWorkspaceGmailSender(', 'async function recordGmailOutcome(')
assert.ok(
  resolveSender.indexOf('retireGmailConnectionIfOrphaned(') < resolveSender.indexOf('decryptGmailRefreshToken('),
  'ownership is checked before the credential is decrypted',
)
assert.match(resolveSender, /if \(standing !== 'kept' \|\| row\.status !== 'connected'\) return null/u)
const retire = block(shared, 'export async function retireGmailConnectionIfOrphaned(', 'interface ResolvedGmailSender')
assert.match(retire, /if \(owns === null\) return 'unknown'/u, 'a failed read neither uses nor discards the connection')
assert.ok(retire.indexOf('releaseGmailGrant(admin, connection)') < retire.indexOf('.delete()'), 'the grant is released before the row goes')
const statusBlock = block(fn, "if (action === 'status')", "if (action === 'start')")
assert.match(statusBlock, /retireGmailConnectionIfOrphaned\(admin, row\)/u)

// Send only. Reading mail is never requested, so it can never be granted.
assert.match(
  shared,
  /GMAIL_OAUTH_SCOPES = \['openid', 'email', GMAIL_SEND_SCOPE\] as const/u,
)
assert.match(shared, /GMAIL_SEND_SCOPE = 'https:\/\/www\.googleapis\.com\/auth\/gmail\.send'/u)
assert.doesNotMatch(shared, /gmail\.(readonly|modify|compose|metadata)|mail\.google\.com/u)
// offline + consent is what yields a refresh token on every connect.
assert.match(shared, /searchParams\.set\('access_type', 'offline'\)/u)
assert.match(shared, /searchParams\.set\('prompt', 'consent'\)/u)
// A grant that cannot send is refused rather than stored looking connected.
assert.match(shared, /!granted\.includes\(GMAIL_SEND_SCOPE\)/u)

// The state is single-use and bound to the person and workspace that started
// it; only its hash is stored.
assert.match(startBlock, /state_hash: hash/u)
assert.doesNotMatch(startBlock, /state_hash: state\b/u)
const claim = block(completeBlock, ".from('workspace_gmail_oauth_states')", '.maybeSingle()')
for (const filter of [
  '.delete()',
  ".eq('state_hash', await gmailOAuthStateHash(state))",
  ".eq('workspace_id', workspaceId)",
  ".eq('user_id', user.id)",
  ".gt('expires_at',",
]) {
  assert.ok(claim.includes(filter), `the state claim must include ${filter}`)
}
assert.ok(
  completeBlock.indexOf(".from('workspace_gmail_oauth_states')") < completeBlock.indexOf('exchangeGmailAuthorizationCode('),
  'the state must be claimed before the code is exchanged',
)

// The refresh token is encrypted before it is stored and never returned.
assert.match(completeBlock, /encryptGmailRefreshToken\(grant\.refreshToken\)/u)
assert.doesNotMatch(completeBlock, /refresh_token_ciphertext: grant/u)
for (const response of fn.match(/jsonResponse\(req, METHODS, 200, \{[\s\S]*?\n {4,6}\}\)/gu) ?? []) {
  assert.doesNotMatch(response, /refresh|ciphertext|access_token/iu, 'no response carries a credential')
}

// Nothing here logs a token, a code, an address or a provider's reply.
for (const [name, source] of [['function', fn], ['shared module', shared]]) {
  assert.doesNotMatch(source, /console\.(log|info|debug|warn)\(/u, `${name} must not log`)
  for (const line of source.match(/console\.error\([^\n]*/gu) ?? []) {
    assert.match(line, /^console\.error\('[^'$]*'\)$/u, `${name} logs only fixed text: ${line}`)
  }
}

// Disconnecting revokes while the token is still ours to present, and removes
// the row whatever Google answered.
assert.ok(
  disconnectBlock.indexOf('releaseGmailGrant(admin, connection)') < disconnectBlock.indexOf('.delete()'),
  'revoke before the row is deleted',
)
// One Google account can serve two workspaces; revoking it for one must not
// silence the other.
const release = block(shared, 'export async function releaseGmailGrant(', 'interface ResolvedGmailSender')
assert.match(release, /\.eq\('google_subject', connection\.google_subject\)\s+\.neq\('workspace_id', connection\.workspace_id\)/u)
assert.ok(release.indexOf("return 'shared'") < release.indexOf('revokeGoogleToken('), 'a shared grant is never revoked')
// A closed workspace hands the grant back, and only once it is closed.
assert.ok(
  deletion.indexOf("rpc('begin_workspace_deletion_v1'") < deletion.indexOf('releaseGmailGrant(admin, gmail)'),
  'the Gmail grant is released after the workspace is marked deleted',
)

// Exactly the client-facing events change sender.
const events = block(shared, 'export const GMAIL_SENDER_EVENTS', '])')
assert.deepEqual(
  [...events.matchAll(/'([a-z_.]+)'/gu)].map((match) => match[1]).sort(),
  [
    'client.booking_confirmed',
    'client.episode_published',
    'client.shortlist_ready',
    'onboarding.changes_requested',
    'onboarding.invitation',
    'portal.invite',
    'portal.password_reset',
  ],
)
// Each of those is sent through the workspace-aware path.
assert.match(clientNotify, /sendWorkspaceEmail\(admin, input\.workspaceId, \{/u)
assert.match(onboarding, /sendWorkspaceEmail\(workspace\?\.admin, workspace\?\.workspaceId, \{/u)
assert.equal((portalEmail.match(/sendWorkspaceEmail\(input\.workspace\?\.admin, input\.workspace\?\.workspaceId, \{/gu) ?? []).length, 2)
for (const [name, source] of [['clientNotify', clientNotify], ['workspaceOnboarding', onboarding], ['portalResetEmail', portalEmail]]) {
  assert.doesNotMatch(source, /\bsendAppEmail\(/u, `${name} must not bypass the workspace sender`)
}

// The feature can only change which mailbox sends: every failure to resolve a
// sender ends in a plain send, and the lookup never throws.
const send = block(shared, 'export async function sendWorkspaceEmail(')
// Without Gmail it is a mailbox of another kind when one is connected (see
// test-workspace-smtp-edge-contract.mjs), and the platform mailbox otherwise.
assert.match(send, /if \(!sender\) \{[\s\S]*?const mailbox = await resolveWorkspaceSmtpSender\(admin, workspaceId\)\s+if \(!mailbox\) return await sendAppEmail\(input\)/u)
const resolve = block(shared, 'export async function resolveWorkspaceGmailSender(', 'async function recordGmailOutcome(')
assert.match(resolve, /\} catch \{\s+return null\s+\}\s+\}\s*$/u, 'resolving a sender never throws')
// Only Google's own "never again" asks the owner to reconnect.
assert.match(shared, /reply\.body\?\.error === 'invalid_grant'\) return \{ ok: false, reason: 'refused' \}/u)

// The token rides in a header, outside the body the workflow hashes, and is
// validated before it becomes one.
assert.match(appEmail, /'x-gmail-access-token': token, 'x-gmail-send-as': address/u)
const payload = block(appEmail, 'function appEmailPayload(', '\n}\n')
assert.doesNotMatch(payload, /gmail|token/iu, 'the payload must not carry the sender or its token')
assert.match(appEmail, /\/\^\[\\x21-\\x7e\]\{20,4096\}\$\/u\.test\(token\)/u)

// Storage: service role only, one row per workspace, a status that cannot
// disagree with itself.
for (const table of ['workspace_gmail_connections', 'workspace_gmail_oauth_states']) {
  assert.ok(migration.includes(`ALTER TABLE public.${table} ENABLE ROW LEVEL SECURITY;`), `${table} has RLS on`)
  assert.ok(
    migration.includes(`REVOKE ALL PRIVILEGES ON TABLE public.${table} FROM PUBLIC, anon, authenticated;`),
    `${table} is closed to tenants`,
  )
  assert.doesNotMatch(migration, new RegExp(`CREATE POLICY[^;]*${table}`, 'u'), `${table} has no tenant policy`)
}
assert.match(migration, /workspace_id UUID PRIMARY KEY\s+REFERENCES public\.workspaces\(id\) ON DELETE CASCADE/u)
assert.match(migration, /CHECK \(status IN \('connected', 'reconnect_needed'\)\)/u)
assert.match(migration, /status = 'connected'\s+OR last_error IN \('token_refused', 'gmail_unauthorized'\)/u)
assert.match(migration, /CHECK \(state_hash ~ '\^\[0-9a-f\]\{64\}\$'\)/u)

// Every client email names the agency's reply address, the portal ones
// included: without it a reply went to whichever mailbox happened to send.
assert.equal(portalEmail.match(/replyTo: input\.replyTo,/gu).length, 2, 'both portal emails pass the reply address on')
for (const name of ['manage-client-portal-password', 'portal-password-reset']) {
  const source = readFileSync(`supabase/functions/${name}/index.ts`, 'utf8')
  assert.match(source, /replyTo: [^\n]*await workspaceReplyTo\(admin, /u, `${name} resolves the reply address`)
}

// The test email: the owner's to send, and only ever to the mailbox they
// connected. A caller cannot name a recipient, so it cannot be used to send
// mail from the owner's address to anyone else.
const testBlock = block(fn, "if (action === 'test')", "requireOnlyKeys(body, ['action', 'workspace_id'])\n    if (action !== 'disconnect')")
assert.match(testBlock, /requireOnlyKeys\(body, \['action', 'workspace_id'\]\)\s+requireManager\(access\)\s+const test = await sendGmailTestEmail\(admin, workspaceId\)/u)
const testEmail = block(shared, 'export async function sendGmailTestEmail(')
assert.match(testEmail, /if \(!sender\) return \{ status: 'not_connected', sentVia: null \}/u)
assert.match(testEmail, /to: \[sender\.address\],/u)
assert.equal(testEmail.match(/\bto:/gu).length, 1, 'the test has one recipient list')
assert.match(testEmail, /sentVia: result\.status === 'sent' \? \(result\.sentVia === 'workspace_gmail' \? 'workspace_gmail' : 'platform'\) : null/u, 'a test is only called the owner\'s when n8n says so')

// The owner hears about a broken connection once, when it breaks: the update
// that flips the status is the one that decides whether to write.
const mark = block(shared, 'async function markGmailConnection(', 'async function notifyReconnectNeeded(')
assert.match(mark, /\.eq\('status', 'connected'\)/u, 'only a connection that was working can flip')
const notice = block(shared, 'async function notifyReconnectNeeded(', 'async function recordGmailOutcome(')
assert.match(notice, /event: 'workspace\.gmail_reconnect_needed'/u)
assert.match(notice, /gmail-reconnect:\$\{workspaceId\}:/u)
assert.doesNotMatch(notice, /gmail:/u, 'the notice leaves from the platform mailbox, not the broken one')

const lastSent = readFileSync('supabase/migrations/20261219000200_workspace_gmail_last_sent.sql', 'utf8')
assert.match(lastSent, /ALTER TABLE public\.workspace_gmail_connections\s+ADD COLUMN last_sent_at TIMESTAMPTZ;/u)
assert.match(statusBlock, /last_sent_at:/u)
assert.match(statusBlock, /google_verified: Deno\.env\.get\('GOOGLE_OAUTH_APP_VERIFIED'\)\?\.trim\(\) === 'true'/u)

// The browser side. Startup strips every `code` parameter for Supabase Auth;
// Google's has to be taken first or the callback page never sees it.
assert.ok(
  main.indexOf('captureGmailOAuthCallback();') > main.indexOf('const suppressTelemetry = isSensitiveTelemetryLocation();'),
  'telemetry is decided while the code is still in the URL',
)
assert.ok(
  main.indexOf('captureGmailOAuthCallback();') < main.indexOf('if (hasSensitiveAuthParameters())'),
  'the Google code is captured before startup scrubs it',
)
assert.match(
  routes,
  /path="\/app\/settings\/gmail\/callback"\s+element=\{\s+<ProtectedRoute>\s+<GmailConnectionCallback \/>\s+<\/ProtectedRoute>/u,
)
assert.match(shared, /GMAIL_OAUTH_CALLBACK_PATH = '\/app\/settings\/gmail\/callback'/u)

// Google's verification requires the policy to say what the permission is for.
assert.match(privacy, /heading: 'Connecting a Gmail account'/u)
assert.match(privacy, /Google API Services User Data Policy, including the Limited Use requirements/u)

console.log('workspace gmail connection edge contract verified')
