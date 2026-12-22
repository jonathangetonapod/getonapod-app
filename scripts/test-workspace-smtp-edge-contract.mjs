import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const fn = readFileSync('supabase/functions/workspace-smtp-connection/index.ts', 'utf8')
const shared = readFileSync('supabase/functions/_shared/smtpConnection.ts', 'utf8')
const client = readFileSync('supabase/functions/_shared/smtpClient.ts', 'utf8')
const appEmail = readFileSync('supabase/functions/_shared/appEmail.ts', 'utf8')
const gmailShared = readFileSync('supabase/functions/_shared/gmailConnection.ts', 'utf8')
const gmailFn = readFileSync('supabase/functions/workspace-gmail-connection/index.ts', 'utf8')
const migration = readFileSync('supabase/migrations/20261221000100_workspace_smtp_connections.sql', 'utf8')
const config = readFileSync('supabase/config.toml', 'utf8')
const service = readFileSync('src/services/workspaceMailbox.ts', 'utf8')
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
assert.match(config, /\[functions\.workspace-smtp-connection\]\s+verify_jwt = true/u)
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
assert.match(fn, /access\.role === 'member' && action !== 'disconnect'/u)

const statusBlock = block(fn, "if (action === 'status')", "if (action === 'connect')")
const connectBlock = block(fn, "if (action === 'connect')", "if (action === 'test')")
const testBlock = block(fn, "if (action === 'test')", "requireOnlyKeys(body, ['action', 'workspace_id'])\n    if (action !== 'disconnect')")
const disconnectBlock = block(fn, "if (action !== 'disconnect')")
for (const [name, source] of [['connect', connectBlock], ['test', testBlock]]) {
  assert.match(source, /requireManager\(access\)/u, `${name} must be owner-only`)
}
// Disconnecting: the owner, or the person whose mailbox it is.
assert.match(
  disconnectBlock,
  /if \(!canManage\(access\) && !\(connection && connection\.connected_by === user\.id\)\) \{\s+throw new HttpError\(403/u,
)

// The password goes in once and never comes back out. The function never
// even reads the columns that hold it.
assert.doesNotMatch(fn, /password_ciphertext,|password_iv,|decryptSmtpPassword/u, 'the function never reads the stored password')
for (const response of fn.match(/jsonResponse\(req, METHODS, 200, \{[\s\S]*?\n {4,6}\}\)/gu) ?? []) {
  assert.doesNotMatch(response, /password|ciphertext/iu, 'no response carries a credential')
}
for (const audit of fn.match(/writeAudit\(admin, \{[\s\S]*?\n {4,8}\}\)/gu) ?? []) {
  assert.doesNotMatch(audit, /password|username/iu, 'the audit log carries no credential')
}
assert.match(connectBlock, /encryptSmtpPassword\(settings\.password\)/u)
assert.doesNotMatch(connectBlock, /password_ciphertext: settings/u)
// Signed in to for real before anything is stored.
assert.ok(
  connectBlock.indexOf('await checkSmtpMailbox(settings)') < connectBlock.indexOf('.upsert('),
  'the mailbox is checked before the connection is saved',
)
assert.ok(
  connectBlock.indexOf('requireManager(access)') < connectBlock.indexOf('checkSmtpMailbox('),
  'nobody but the owner can make this platform sign in to a mail server',
)
assert.match(connectBlock, /requireOnlyKeys\(body, \['action', 'workspace_id', 'host', 'username', 'password', 'from_email'\]\)/u)

// Nothing here logs a password, a host, an address or a server's reply.
for (const [name, source] of [['function', fn], ['shared module', shared], ['SMTP client', client]]) {
  assert.doesNotMatch(source, /console\.(log|info|debug|warn)\(/u, `${name} must not log`)
  for (const line of source.match(/console\.error\([^\n]*/gu) ?? []) {
    assert.match(line, /^console\.error\('[^'$]*'\)$/u, `${name} logs only fixed text: ${line}`)
  }
}

// TLS from the first byte, on one port, to a public hostname only. This is
// the whole of what stops the platform being pointed at a private network.
assert.match(shared, /export const SMTP_PORT = 465/u)
// The checked address is dialled, not the name looked up again, and TLS
// starts on the bare connection before anything is written to it.
const dialer = block(client, 'export const dialSmtpTls: SmtpDialer', 'export interface SmtpServer')
assert.match(dialer, /if \(!address\) return await Deno\.connectTls\(\{ hostname, port \}\)/u)
assert.match(dialer, /const tcp = await Deno\.connect\(\{ hostname: address, port \}\)[\s\S]*?try \{\s+const tls = await Deno\.startTls\(tcp, \{ hostname \}\)[\s\S]*?await tls\.handshake\(\)\s+return tls/u, 'TLS before any byte, the certificate checked against the name')
assert.doesNotMatch(dialer, /\.write\(/u, 'nothing is ever said in the clear')
assert.equal((client.match(/Deno\.connect\(/gu) ?? []).length, 1, 'no other plain connection is opened')
assert.match(client, /dial\(server\.host, server\.port, server\.address \?\? null\)/u)
assert.doesNotMatch(`${shared}${client}${fn}`, /caCerts|unsafelyIgnoreCertificateErrors|rejectUnauthorized/u, 'the server certificate is always checked')
const hostRules = block(shared, 'export function normalizeSmtpHost(', 'export function normalizeSmtpSettings(')
assert.match(hostRules, /Number\(port\[1\]\) !== SMTP_PORT/u, 'no other port can be named')
assert.match(hostRules, /PRIVATE_SUFFIXES\.some\(\(suffix\) => host\.endsWith\(suffix\)\)/u)
assert.match(hostRules, /!\/\^\[a-z\]\[a-z0-9-\]\*\$\/u\.test\(labels\[labels\.length - 1\]\)/u, 'an IP address is not a hostname')
const check = block(shared, 'export async function checkSmtpMailbox(', 'export async function encryptSmtpPassword(')
assert.ok(check.indexOf('resolveSmtpHost(') < check.indexOf('verifySmtpLogin('), 'where the name leads is checked before connecting')
assert.match(check, /verifySmtpLogin\(\{ \.\.\.serverOf\(settings\), address \}/u, 'and the checked address is the one dialled')
assert.match(check, /if \(reach === 'unknown'\) \{\s+throw new HttpError\(503/u, 'an unverifiable name is not connected to')
const hand = block(shared, 'async function handToServer(', 'async function sha256Hex(')
assert.match(hand, /if \(reach !== 'public' \|\| !address\) \{\s+return \{ ok: false, kind: 'unreachable', stage: 'connect', code: null, notSent: true \}/u, 'anything short of a public answer is refused at send time')
assert.ok(hand.indexOf('resolveSmtpHost(') < hand.indexOf('sendSmtpMessage('), 'and checked again at every send')
assert.match(hand, /sendSmtpMessage\(\s+\{ \.\.\.sender\.server, address \}/u, 'dialling the address just checked')
const reachFn = block(shared, 'export async function resolveSmtpHost(', 'export async function smtpHostReach(')
assert.match(reachFn, /if \(reading\.addresses\.some\(isPrivateAddress\)\) return \{ reach: 'private', address: null \}/u, 'one private answer refuses the name')

// Closing a workspace forgets the mailbox password, as it hands back Gmail.
const deletion = readFileSync('supabase/functions/workspace-deletion/index.ts', 'utf8')
const mailboxStep = block(deletion, 'let mailboxConnection', 'await writeAudit(admin, {')
assert.ok(deletion.indexOf("rpc('begin_workspace_deletion_v1'") < deletion.indexOf('let mailboxConnection'), 'only once the workspace is closed')
assert.match(mailboxStep, /\.from\('workspace_smtp_connections'\)\s+\.delete\(\)\s+\.eq\('workspace_id', workspaceId\)/u)
assert.match(deletion, /mailbox_connection: mailboxConnection,/u, 'and the audit says whether it went')
// Stored settings are re-validated before use, and the port is not taken on trust.
const resolve = block(shared, 'export async function resolveWorkspaceSmtpSender(', 'const ERROR_FOR')
assert.match(resolve, /row\.port !== SMTP_PORT\) return null/u)
assert.match(resolve, /host = normalizeSmtpHost\(row\.host\)/u)
assert.match(resolve, /port: SMTP_PORT,/u)

// A connection is one person's permission. It is used only while the person
// who made it still owns the workspace, and forgotten once they do not.
assert.ok(
  resolve.indexOf('retireSmtpConnectionIfOrphaned(') < resolve.indexOf('decryptSmtpPassword('),
  'ownership is checked before the password is decrypted',
)
assert.match(resolve, /if \(standing !== 'kept' \|\| row\.status !== 'connected'\) return null/u)
assert.match(resolve, /\} catch \{\s+return null\s+\}\s+\}\s*$/u, 'resolving a sender never throws')
const retire = block(shared, 'export async function retireSmtpConnectionIfOrphaned(', 'interface ResolvedSmtpSender')
assert.match(retire, /if \(owns === null\) return 'unknown'/u, 'a failed read neither uses nor discards the connection')
assert.match(statusBlock, /retireSmtpConnectionIfOrphaned\(admin, row\)/u)

// The password never leaves Supabase. The workflow is asked for the finished
// email, in a request that carries no mailbox at all.
assert.match(appEmail, /\.\.\.\(renderOnly \? \{ 'x-email-render-only': 'true' \} : \{\}\)/u)
assert.match(appEmail, /const gmailHeaders = renderOnly \? null : gmailSenderHeaders\(input\.gmail\)/u)
assert.doesNotMatch(
  block(appEmail, 'const APP_EMAIL_TIMEOUT_MS'),
  /password(?!_reset)|x-smtp|smtp[_-]?(host|user)/iu,
  'the workflow transport knows nothing of the mailbox',
)
const send = block(shared, 'export async function sendWorkspaceSmtpEmail(', 'export interface SmtpTestResult')
assert.match(send, /const rendered = await renderAppEmail\(input\)/u)
// An older workflow answers a render by sending. That is read as a platform
// send, and the mailbox is not asked to send it as well.
assert.match(appEmail, /if \(renderOnly\) return \{ \.\.\.sent, sentVia: 'platform' \}/u)
assert.match(send, /return rendered\.result\.status === 'failed' \? await fromPlatform\(input\) : rendered\.result/u)

// Never twice. The operation is claimed before anything is sent, a replay
// reads what became of the first attempt, and a message that may have left is
// reported as unknown instead of being handed to the platform mailbox.
assert.ok(send.indexOf('.insert({ workspace_id: workspaceId, operation_key_hash: hash })') < send.indexOf('renderAppEmail('), 'claimed first')
assert.match(send, /if \(claimError\.code !== '23505'\) return await fromPlatform\(input\)/u, 'a claim that cannot be made does not cost the email')
assert.match(send, /if \(outcome\.notSent === false\) return unconfirmed\(\)\s+await settle\('platform'\)\s+return await fromPlatform\(input\)/u)
assert.match(send, /const key = await appEmailOperationKey\(input\)/u, 'the same key the workflow would use')
assert.doesNotMatch(migration, /^\s+(operation_key|recipient\w*|to_email|subject|body)\s+TEXT/mu, 'only the hash of the key is kept')
// The client decides "may have left" in exactly one place: once the server
// has agreed to receive the body.
assert.match(client, /stage = 'body'\s+handedOver = true/u)
assert.match(client, /return handedOver\s+\? \{ ok: false, kind: 'unknown', stage, code: null, notSent: false \}\s+: \{ ok: false, kind: 'unreachable', stage, code: null, notSent: true \}/u)
// Addresses are checked before they are written into a command.
assert.match(client, /function commandAddress\(value: string\): string \| null \{\s+return \/\^\[\^\\s<>@\]\+@\[\^\\s<>@\]\+\$\/u\.test\(value\)/u)

// The owner hears about a refused password once, when it is first refused,
// and only a refused sign-in takes the mailbox out of service.
const mark = block(shared, 'async function markSmtpConnection(', 'async function notifyReconnectNeeded(')
assert.match(mark, /\.eq\('status', 'connected'\)/u, 'only a connection that was working can flip')
assert.match(mark, /\.eq\('connected_at', connectedAt\)/u, 'a newer connection does not inherit an older one\'s failure')
const record = block(shared, 'async function recordSmtpOutcome(', 'async function handToServer(')
assert.equal(record.match(/status: 'reconnect_needed'/gu).length, 1)
assert.ok(record.indexOf("if (outcome.kind === 'auth')") < record.indexOf("status: 'reconnect_needed'"))
const notice = block(shared, 'async function notifyReconnectNeeded(', 'export async function resolveWorkspaceSmtpSender(')
assert.match(notice, /event: 'workspace\.mailbox_reconnect_needed'/u)
assert.match(notice, /mailbox-reconnect:\$\{workspaceId\}:/u)

// The test email: the owner's to send, and only ever to the mailbox they
// connected. A caller cannot name a recipient.
assert.match(testBlock, /requireOnlyKeys\(body, \['action', 'workspace_id'\]\)\s+requireManager\(access\)\s+const test = await sendSmtpTestEmail\(admin, workspaceId\)/u)
const testEmail = block(shared, 'export async function sendSmtpTestEmail(')
assert.match(testEmail, /to: \[sender\.address\],/u)
assert.match(testEmail, /handToServer\(sender, \{ to: \[sender\.address\], message \}, deps\)/u)

// One mailbox per workspace: each kind refuses while the other is connected,
// and Gmail goes first if both rows ever exist.
assert.match(connectBlock, /\.from\('workspace_gmail_connections'\)[\s\S]*?throw new HttpError\(409, 'GMAIL_CONNECTED'/u)
const gmailStart = block(gmailFn, "if (action === 'start')", "if (action === 'complete')")
assert.match(gmailStart, /\.from\('workspace_smtp_connections'\)[\s\S]*?throw new HttpError\(409, 'MAILBOX_CONNECTED'/u)
const dispatch = block(gmailShared, 'export async function sendWorkspaceEmail(', 'export interface GmailTestResult')
assert.ok(
  dispatch.indexOf('resolveWorkspaceGmailSender(') < dispatch.indexOf('resolveWorkspaceSmtpSender('),
  'Gmail is asked first',
)
// Only client-facing events reach either mailbox.
assert.ok(dispatch.indexOf('!GMAIL_SENDER_EVENTS.has(input.event)') < dispatch.indexOf('resolveWorkspaceSmtpSender('))

// Storage: service role only, one connection per workspace, a status that
// cannot disagree with itself, and no port but the encrypted one.
for (const table of ['workspace_smtp_connections', 'workspace_smtp_deliveries']) {
  assert.ok(migration.includes(`ALTER TABLE public.${table} ENABLE ROW LEVEL SECURITY;`), `${table} has RLS on`)
  assert.ok(
    migration.includes(`REVOKE ALL PRIVILEGES ON TABLE public.${table} FROM PUBLIC, anon, authenticated;`),
    `${table} is closed to tenants`,
  )
  assert.doesNotMatch(migration, new RegExp(`CREATE POLICY[^;]*${table}`, 'u'), `${table} has no tenant policy`)
}
assert.match(migration, /workspace_id UUID PRIMARY KEY\s+REFERENCES public\.workspaces\(id\) ON DELETE CASCADE/u)
assert.match(migration, /CHECK \(port = 465\)/u)
assert.match(migration, /CHECK \(status IN \('connected', 'reconnect_needed'\)\)/u)
assert.match(migration, /CHECK \(status = 'connected' OR COALESCE\(last_error = 'auth_refused', false\)\)/u)
assert.match(migration, /PRIMARY KEY \(workspace_id, operation_key_hash\)/u)
assert.match(migration, /CHECK \(operation_key_hash ~ '\^\[0-9a-f\]\{64\}\$'\)/u)

// The browser side: one function, the workspace named on every call, and the
// password sent only when connecting.
assert.match(service, /supabase\.functions\.invoke\('workspace-smtp-connection', \{ body \}\)/u)
for (const action of ['status', 'test', 'disconnect']) {
  assert.match(service, new RegExp(`\\{ action: '${action}', workspace_id: workspaceId \\}`, 'u'))
}
assert.equal(service.match(/password: settings\.password/gu).length, 1)

// The policy says what is kept and what it is used for.
assert.match(privacy, /heading: 'Connecting another mailbox'/u)

console.log('workspace smtp connection edge contract verified')
