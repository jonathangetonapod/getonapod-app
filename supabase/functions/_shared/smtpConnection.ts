// A workspace's own mailbox when it is not Gmail, for the emails its clients
// receive.
//
// Connect Gmail (gmailConnection.ts) covers an owner whose address lives at
// Google. This covers the rest: the owner gives their outgoing mail server,
// username, password and address, and client-facing email is handed to that
// server from here. The password is AES-GCM encrypted at rest, decrypted for
// the length of one SMTP session, and never leaves Supabase: the email
// workflow is asked only for the finished email (see appEmail.ts), and this
// module sends it. Nothing here logs a password, a host or an address.
//
// The same rule as Gmail: this can only ever change which mailbox sends. A
// missing connection, a refused sign-in, an unreachable server, an unreadable
// row — each one ends in the platform mailbox, exactly as before. The one
// thing it never does is send twice: a message that may already have left is
// reported as unknown, not sent again.

import {
  type AppEmailInput,
  appEmailOperationKey,
  type AppEmailResult,
  renderAppEmail,
  sendAppEmail,
  validEmailAddress,
} from './appEmail.ts'
import { readHostname } from './domainDns.ts'
import { HttpError } from './httpError.ts'
import { decryptInstantlyApiKey, encryptInstantlyApiKey } from './instantly.ts'
import { isPrivateAddress } from './providerHttp.ts'
import { connectorStillOwnsWorkspace } from './senderOwnership.ts'
import {
  buildMimeMessage,
  sendSmtpMessage,
  type SmtpDialer,
  type SmtpFailure,
  type SmtpOutcome,
  type SmtpServer,
  verifySmtpLogin,
} from './smtpClient.ts'
import { platformOrigin } from './workspaceOrigin.ts'

// deno-lint-ignore no-explicit-any
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AdminClient = any

/** TLS from the first byte. The only port this feature ever connects to. */
export const SMTP_PORT = 465

// Sending sits in front of a client-facing email, so the server gets a short
// leash; signing in for the first time is the owner waiting on a form.
const SEND_TIMEOUT_MS = 10_000
const VERIFY_TIMEOUT_MS = 12_000

export type SmtpConnectionStatus = 'connected' | 'reconnect_needed'
export type SmtpConnectionError = 'auth_refused' | 'smtp_refused' | 'smtp_unreachable'

/** Injected in tests. */
export interface SmtpDeps {
  dial?: SmtpDialer
  fetcher?: typeof fetch
}

export interface SmtpSettings {
  host: string
  port: number
  username: string
  password: string
  fromEmail: string
}

const HOSTNAME = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/u
// Names that only mean something inside a private network.
const PRIVATE_SUFFIXES = ['.internal', '.local', '.localhost', '.lan', '.home', '.corp', '.intranet', '.test', '.invalid', '.example']
// deno-lint-ignore no-control-regex
const CONTROL = /[\u0000-\u001f\u007f]/u

const invalid = (message: string) => new HttpError(400, 'INVALID_FIELD', message)

/**
 * The outgoing server's name as it will be connected to. Accepts what people
 * paste (`ssl://mail.agency.com:465`) and refuses anything that is not a
 * public hostname: an IP address, a single label, a private-network name.
 */
export function normalizeSmtpHost(value: unknown): string {
  if (typeof value !== 'string') throw invalid('host must be a string')
  let host = value.trim().toLowerCase().replace(/^[a-z]+:\/\//u, '').replace(/\/.*$/u, '').replace(/\.$/u, '')
  const port = /:(\d{1,5})$/u.exec(host)
  if (port) {
    if (Number(port[1]) !== SMTP_PORT) {
      throw new HttpError(
        400,
        'SMTP_PORT_UNSUPPORTED',
        `Only the SSL port, ${SMTP_PORT}, is supported. Your mail provider's settings list it as SSL or SMTPS`,
      )
    }
    host = host.slice(0, -port[0].length)
  }
  const labels = host.split('.')
  if (
    host.length < 4 || host.length > 253 || !HOSTNAME.test(host)
    || labels.some((label) => label.length > 63)
    // A numeric last label is an IP address, whatever the rest looks like.
    || !/^[a-z][a-z0-9-]*$/u.test(labels[labels.length - 1])
    || PRIVATE_SUFFIXES.some((suffix) => host.endsWith(suffix))
  ) {
    throw new HttpError(400, 'SMTP_HOST_INVALID', 'Enter the outgoing mail server as a name, like mail.youragency.com')
  }
  return host
}

export function normalizeSmtpSettings(raw: {
  host: unknown
  username: unknown
  password: unknown
  from_email?: unknown
}): SmtpSettings {
  const host = normalizeSmtpHost(raw.host)
  const username = typeof raw.username === 'string' ? raw.username.trim() : ''
  if (!username || username.length > 320 || CONTROL.test(username)) {
    throw invalid('username must be between 1 and 320 characters')
  }
  // Pasted passwords pick up stray spaces at the ends; none belong to them.
  const password = typeof raw.password === 'string' ? raw.password.trim() : ''
  if (!password || password.length > 1024 || CONTROL.test(password)) {
    throw invalid('password must be between 1 and 1024 characters')
  }
  // Most mailboxes sign in with their own address, so that is the default.
  const fromSource = raw.from_email === undefined || raw.from_email === null || raw.from_email === ''
    ? username
    : raw.from_email
  const fromEmail = validEmailAddress(fromSource)?.toLowerCase() ?? null
  if (!fromEmail) {
    throw new HttpError(400, 'SMTP_FROM_INVALID', 'Enter the email address your clients should see these emails come from')
  }
  return { host, port: SMTP_PORT, username, password, fromEmail }
}

/**
 * Where the name leads. 'private' is a server inside somebody's network,
 * which this platform must never be made to knock on. 'unknown' is the
 * resolver failing, which proves nothing either way.
 */
export type SmtpHostReach = 'public' | 'private' | 'missing' | 'unknown'

/**
 * Where the name leads, and the one address to dial when that is somewhere
 * public. Only 'public' carries an address: the connection goes to what was
 * checked, never to a fresh lookup of the name.
 */
export async function resolveSmtpHost(
  host: string,
  fetcher: typeof fetch = fetch,
): Promise<{ reach: SmtpHostReach; address: string | null }> {
  try {
    const reading = await readHostname(host, fetcher)
    if (reading.addresses.length === 0) return { reach: 'missing', address: null }
    if (reading.addresses.some(isPrivateAddress)) return { reach: 'private', address: null }
    // IPv4 first: not every runtime has a route out over IPv6.
    const address = reading.addresses.find((candidate) => !candidate.includes(':')) ?? reading.addresses[0]
    return { reach: 'public', address }
  } catch {
    return { reach: 'unknown', address: null }
  }
}

export async function smtpHostReach(host: string, fetcher: typeof fetch = fetch): Promise<SmtpHostReach> {
  return (await resolveSmtpHost(host, fetcher)).reach
}

const serverOf = (settings: SmtpSettings): SmtpServer => ({
  host: settings.host,
  port: settings.port,
  username: settings.username,
  password: settings.password,
})

/**
 * Sign in to the mailbox once, before anything is stored, so a wrong password
 * or a mistyped server is the owner's to fix now rather than a client's
 * missing email later. Throws what the owner should be told.
 */
export async function checkSmtpMailbox(settings: SmtpSettings, deps: SmtpDeps = {}): Promise<void> {
  const { reach, address } = await resolveSmtpHost(settings.host, deps.fetcher)
  if (reach === 'private' || reach === 'missing') {
    throw new HttpError(
      400,
      'SMTP_HOST_INVALID',
      reach === 'missing'
        ? 'That mail server name does not exist. Check it against your mail provider\'s settings'
        : 'That mail server is not reachable from the internet',
    )
  }
  if (reach === 'unknown') {
    throw new HttpError(503, 'SMTP_HOST_UNVERIFIABLE', 'The mail server could not be looked up just now. Try again in a moment')
  }
  const outcome = await verifySmtpLogin({ ...serverOf(settings), address }, { dial: deps.dial, timeoutMs: VERIFY_TIMEOUT_MS })
  if (outcome.ok) return
  if (outcome.kind === 'auth') {
    throw new HttpError(
      400,
      'SMTP_LOGIN_REFUSED',
      'The mail server did not accept that username and password. Check both, and if your provider uses app passwords, use one of those',
    )
  }
  if (outcome.kind === 'rejected') {
    throw new HttpError(
      400,
      'SMTP_SIGN_IN_UNAVAILABLE',
      'The mail server answered but would not let us sign in right now. Try again in a few minutes',
    )
  }
  throw new HttpError(
    400,
    'SMTP_UNREACHABLE',
    `We could not reach that mail server on port ${SMTP_PORT} with SSL. Check the server name; it is listed as the outgoing or SMTP server in your mail provider's settings`,
  )
}

export async function encryptSmtpPassword(password: string): Promise<{ ciphertext: string; iv: string }> {
  return await encryptInstantlyApiKey(password)
}

export async function decryptSmtpPassword(encrypted: { ciphertext: string; iv: string }): Promise<string> {
  return await decryptInstantlyApiKey(encrypted)
}

/**
 * A connection is one person's permission to send from their own mailbox. It
 * does not pass to whoever owns the workspace next: once the person who
 * connected it has handed ownership over, been removed or been suspended, the
 * password is forgotten and the platform mailbox sends until the current
 * owner connects their own.
 *
 * 'unknown' keeps the row and sends from the platform mailbox this once.
 */
export async function retireSmtpConnectionIfOrphaned(
  admin: AdminClient,
  connection: { workspace_id: string; connected_by: unknown; connected_at: unknown },
): Promise<'kept' | 'retired' | 'unknown'> {
  const owns = await connectorStillOwnsWorkspace(admin, connection.workspace_id, connection.connected_by)
  if (owns === null) return 'unknown'
  if (owns) return 'kept'
  const { error } = await admin
    .from('workspace_smtp_connections')
    .delete()
    .eq('workspace_id', connection.workspace_id)
    .eq('connected_at', connection.connected_at)
  if (error) {
    console.error('[Mailbox Connection] An orphaned connection could not be removed')
    return 'unknown'
  }
  return 'retired'
}

interface ResolvedSmtpSender {
  server: SmtpServer
  address: string
  /** Which connection this is: a reconnect in the meantime is a different one. */
  connectedAt: string
  /** The row carries a note from an earlier refusal that a clean send clears. */
  hadError: boolean
}

async function markSmtpConnection(
  admin: AdminClient,
  workspaceId: string,
  connectedAt: string,
  change: {
    status?: SmtpConnectionStatus
    /** Omitted leaves the note as it is; null clears it. */
    last_error?: SmtpConnectionError | null
    /** The workspace mailbox sent a message just now. */
    sent?: boolean
  },
): Promise<void> {
  const now = new Date().toISOString()
  let update = admin
    .from('workspace_smtp_connections')
    .update({
      ...(change.status ? { status: change.status } : {}),
      ...(change.last_error !== undefined
        ? { last_error: change.last_error, last_error_at: change.last_error ? now : null }
        : {}),
      ...(change.sent ? { last_sent_at: now } : {}),
    })
    .eq('workspace_id', workspaceId)
    // The connection this outcome is about. One made since must not inherit
    // the old one's failure.
    .eq('connected_at', connectedAt)
  // Only the write that takes a working connection out of service returns a
  // row, so the owner is told once and not on every email that follows.
  if (change.status === 'reconnect_needed') update = update.eq('status', 'connected')
  const { data, error } = await update.select('from_email,connected_by')
  if (error) {
    console.error('[Mailbox Connection] Connection state could not be recorded')
    return
  }
  if (change.status === 'reconnect_needed' && Array.isArray(data) && data.length > 0) {
    await notifyReconnectNeeded(admin, workspaceId, data[0])
  }
}

/**
 * Tell the owner their mailbox stopped being used. Best effort: it is sent
 * from the platform mailbox, and a failure here changes nothing else.
 */
async function notifyReconnectNeeded(
  admin: AdminClient,
  workspaceId: string,
  connection: { from_email?: unknown; connected_by?: unknown },
): Promise<void> {
  try {
    if (typeof connection.connected_by !== 'string') return
    const [{ data: members }, { data: workspace }] = await Promise.all([
      admin
        .from('workspace_memberships')
        .select('email_normalized')
        .eq('workspace_id', workspaceId)
        .eq('user_id', connection.connected_by)
        .eq('status', 'active')
        .limit(1),
      admin.from('workspaces').select('name').eq('id', workspaceId).maybeSingle(),
    ])
    const to = validEmailAddress(Array.isArray(members) ? members[0]?.email_normalized : null)
    if (!to) return
    await sendAppEmail({
      event: 'workspace.mailbox_reconnect_needed',
      to: [to],
      // One a day at most, however many emails find the sign-in refused.
      idempotencyKey: `mailbox-reconnect:${workspaceId}:${new Date().toISOString().slice(0, 10)}`,
      data: {
        workspace_name: String(workspace?.name || 'Your workspace').trim() || 'Your workspace',
        mailbox_email: validEmailAddress(connection.from_email),
        settings_url: `${platformOrigin()}/app/settings?section=email`,
      },
    })
  } catch {
    console.error('[Mailbox Connection] The owner could not be told to reconnect')
  }
}

/**
 * The mailbox this workspace sends client-facing email from right now, or
 * null for the platform mailbox. Never throws.
 */
export async function resolveWorkspaceSmtpSender(
  admin: AdminClient,
  workspaceId: string,
): Promise<ResolvedSmtpSender | null> {
  try {
    const { data: row, error } = await admin
      .from('workspace_smtp_connections')
      .select('host,port,username,from_email,password_ciphertext,password_iv,status,last_error,connected_by,connected_at')
      .eq('workspace_id', workspaceId)
      .maybeSingle()
    if (error || !row || typeof row.connected_at !== 'string') return null
    // Before anything is decrypted: the mailbox is used only while the person
    // who connected it still owns this workspace.
    const standing = await retireSmtpConnectionIfOrphaned(admin, { ...row, workspace_id: workspaceId })
    if (standing !== 'kept' || row.status !== 'connected') return null
    const address = validEmailAddress(row.from_email)
    if (!address || row.port !== SMTP_PORT) return null
    let host: string
    try {
      host = normalizeSmtpHost(row.host)
    } catch {
      return null
    }

    let password: string
    try {
      password = await decryptSmtpPassword({ ciphertext: row.password_ciphertext, iv: row.password_iv })
    } catch {
      console.error('[Mailbox Connection] Stored connection could not be read')
      return null
    }
    return {
      server: { host, port: SMTP_PORT, username: String(row.username), password },
      address,
      connectedAt: row.connected_at,
      hadError: row.last_error !== null && row.last_error !== undefined,
    }
  } catch {
    return null
  }
}

const ERROR_FOR: Record<Exclude<SmtpFailure, 'unknown'>, SmtpConnectionError> = {
  auth: 'auth_refused',
  rejected: 'smtp_refused',
  unreachable: 'smtp_unreachable',
}

async function recordSmtpOutcome(
  admin: AdminClient,
  workspaceId: string,
  sender: ResolvedSmtpSender,
  outcome: SmtpOutcome,
): Promise<void> {
  try {
    if (outcome.ok) {
      // The proof the settings card shows: this mailbox really did send.
      await markSmtpConnection(admin, workspaceId, sender.connectedAt, {
        sent: true,
        ...(sender.hadError ? { last_error: null } : {}),
      })
      return
    }
    if (outcome.kind === 'unknown') return
    if (outcome.kind === 'auth') {
      // The password was changed or the mailbox closed. Nothing we hold will
      // work again, so stop trying on every email and ask the owner.
      await markSmtpConnection(admin, workspaceId, sender.connectedAt, {
        status: 'reconnect_needed',
        last_error: 'auth_refused',
      })
      return
    }
    // A limit, a policy, or a server having a bad minute. The connection
    // stands; the owner is shown that the last message went out from the
    // platform mailbox instead.
    await markSmtpConnection(admin, workspaceId, sender.connectedAt, { last_error: ERROR_FOR[outcome.kind] })
  } catch {
    console.error('[Mailbox Connection] Send outcome could not be recorded')
  }
}

/** One SMTP conversation, to an address checked just now and found public. */
async function handToServer(
  sender: ResolvedSmtpSender,
  envelope: { to: string[]; message: string },
  deps: SmtpDeps,
): Promise<SmtpOutcome> {
  // Checked again at every send: a name can be pointed elsewhere after it was
  // connected. Anything short of a public answer, a resolver that cannot be
  // asked included, is refused before a connection is opened; the email goes
  // from the platform mailbox instead.
  const { reach, address } = await resolveSmtpHost(sender.server.host, deps.fetcher)
  if (reach !== 'public' || !address) {
    return { ok: false, kind: 'unreachable', stage: 'connect', code: null, notSent: true }
  }
  return await sendSmtpMessage(
    { ...sender.server, address },
    { from: sender.address, to: envelope.to, message: envelope.message },
    { dial: deps.dial, timeoutMs: SEND_TIMEOUT_MS },
  )
}

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('')
}

const unconfirmed = (): AppEmailResult => ({
  status: 'unknown',
  providerMessageId: null,
  error: 'Email delivery is unknown. Check delivery before sending another message.',
  retryable: false,
  code: 'DELIVERY_UNCONFIRMED',
})

/** The platform mailbox, asked the ordinary way, and labelled as such. */
async function fromPlatform(input: AppEmailInput): Promise<AppEmailResult> {
  const result = await sendAppEmail(input)
  return result.status === 'sent' ? { ...result, sentVia: 'platform' } : result
}

/**
 * Send one client-facing email through the workspace's own mail server.
 *
 * The order is what keeps a replay from sending twice and a failure from
 * sending nothing: claim the operation, ask the workflow for the finished
 * email, hand it to the server, record what happened. Every definite refusal
 * along the way ends with the platform mailbox sending it instead.
 */
export async function sendWorkspaceSmtpEmail(
  admin: AdminClient,
  workspaceId: string,
  sender: ResolvedSmtpSender,
  input: Omit<AppEmailInput, 'gmail'>,
  deps: SmtpDeps = {},
): Promise<AppEmailResult> {
  const key = await appEmailOperationKey(input)
  // No recipient or no usable key: the ordinary path says so in its own words.
  if (!key) return await sendAppEmail(input)
  const hash = await sha256Hex(key)
  const { error: claimError } = await admin
    .from('workspace_smtp_deliveries')
    .insert({ workspace_id: workspaceId, operation_key_hash: hash })
  if (claimError) {
    // Anything but "already claimed" is this path being unavailable, which
    // must not cost the email.
    if (claimError.code !== '23505') return await fromPlatform(input)
    const { data: earlier, error: readError } = await admin
      .from('workspace_smtp_deliveries')
      .select('status,provider_message_id')
      .eq('workspace_id', workspaceId)
      .eq('operation_key_hash', hash)
      .maybeSingle()
    if (readError || !earlier) return unconfirmed()
    if (earlier.status === 'sent') {
      return {
        status: 'sent',
        providerMessageId: typeof earlier.provider_message_id === 'string' ? earlier.provider_message_id : null,
        error: null,
        retryable: false,
        sentVia: 'workspace_smtp',
      }
    }
    // The first attempt stood down; the workflow remembers what it did next.
    if (earlier.status === 'platform') return await fromPlatform(input)
    // Still 'sending': the first attempt never learned whether it went out.
    return unconfirmed()
  }

  const settle = async (status: 'sent' | 'platform', providerMessageId?: string): Promise<boolean> => {
    const { error } = await admin
      .from('workspace_smtp_deliveries')
      .update({ status, ...(providerMessageId ? { provider_message_id: providerMessageId } : {}) })
      .eq('workspace_id', workspaceId)
      .eq('operation_key_hash', hash)
    if (error) console.error('[Mailbox Connection] A delivery could not be recorded')
    return !error
  }

  const rendered = await renderAppEmail(input)
  if (rendered.status !== 'rendered') {
    await settle('platform')
    // Refused outright means nothing went out, so it is sent the ordinary
    // way. Anything else is already an answer: an older workflow sent it from
    // the platform mailbox, or its fate is not known.
    return rendered.result.status === 'failed' ? await fromPlatform(input) : rendered.result
  }

  const to = [...new Set(input.to.map(validEmailAddress).filter((email): email is string => Boolean(email)))].slice(0, 10)
  const { message, messageId } = buildMimeMessage({
    from: sender.address,
    fromName: input.senderName,
    to,
    replyTo: validEmailAddress(input.replyTo),
    subject: rendered.email.subject,
    html: rendered.email.html,
    text: rendered.email.text,
  })
  const outcome = await handToServer(sender, { to, message }, deps)
  if (outcome.ok) {
    await settle('sent', messageId.slice(0, 255))
    await recordSmtpOutcome(admin, workspaceId, sender, outcome)
    return { status: 'sent', providerMessageId: messageId.slice(0, 255), error: null, retryable: false, sentVia: 'workspace_smtp' }
  }
  await recordSmtpOutcome(admin, workspaceId, sender, outcome)
  // It may have left. The claim stays as it is, so nothing sends it again.
  if (outcome.notSent === false) return unconfirmed()
  await settle('platform')
  return await fromPlatform(input)
}

export interface SmtpTestResult {
  /** 'not_connected' when there was no working mailbox to send the test from. */
  status: 'sent' | 'failed' | 'unknown' | 'not_connected'
  /** Why it failed, in the vocabulary the settings card explains. */
  reason: SmtpConnectionError | null
}

/**
 * Send the owner one email from their connected mailbox, to that mailbox, so
 * they can see it work before a client does. It can only ever be addressed to
 * the connected address. The message is written here rather than by the email
 * workflow: a test of the mailbox should not depend on anything else.
 */
export async function sendSmtpTestEmail(
  admin: AdminClient,
  workspaceId: string,
  deps: SmtpDeps = {},
): Promise<SmtpTestResult> {
  const sender = await resolveWorkspaceSmtpSender(admin, workspaceId)
  if (!sender) return { status: 'not_connected', reason: null }
  let workspaceName = 'Your workspace'
  try {
    const { data: workspace } = await admin.from('workspaces').select('name').eq('id', workspaceId).maybeSingle()
    workspaceName = String(workspace?.name || workspaceName).trim() || workspaceName
  } catch {
    // The name is decoration; the test is the point.
  }
  const { message } = buildMimeMessage({
    from: sender.address,
    fromName: workspaceName,
    to: [sender.address],
    subject: `Test email from ${workspaceName}`,
    text: [
      `This is a test from Get On A Pod, sent through your own mailbox, ${sender.address}.`,
      '',
      `Emails to ${workspaceName}'s clients are now sent from this address: onboarding invitations, portal invites and password resets, and shortlist, booking and episode updates.`,
      '',
      'Nothing else needs to be done.',
    ].join('\r\n'),
  })
  const outcome = await handToServer(sender, { to: [sender.address], message }, deps)
  await recordSmtpOutcome(admin, workspaceId, sender, outcome)
  if (outcome.ok) return { status: 'sent', reason: null }
  if (outcome.kind === 'unknown') return { status: 'unknown', reason: null }
  return { status: 'failed', reason: ERROR_FOR[outcome.kind] }
}
