// A workspace's own Gmail, for the emails its clients receive.
//
// Client-facing email used to leave from the platform mailbox under the
// agency's name. A workspace that connects a Gmail account sends those emails
// from it instead: the edge function mints a short-lived access token from the
// stored refresh token and hands it to the email workflow with the message
// (see appEmail.ts). The refresh token is AES-GCM encrypted at rest and never
// leaves Supabase; nothing here logs a token, a code or an address.
//
// The rule every path below keeps: this feature can only ever change which
// mailbox sends. A missing connection, a refused token, a slow Google, an
// unreadable row — each one ends in the platform mailbox, exactly as before.

import {
  type AppEmailEvent,
  type AppEmailGmailSender,
  type AppEmailResult,
  appEmailConfigured,
  sendAppEmail,
  validEmailAddress,
} from './appEmail.ts'
import { HttpError } from './httpError.ts'
import { decryptInstantlyApiKey, encryptInstantlyApiKey } from './instantly.ts'
import { platformOrigin } from './workspaceOrigin.ts'

// deno-lint-ignore no-explicit-any
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AdminClient = any

const GOOGLE_AUTHORIZE_URL = 'https://accounts.google.com/o/oauth2/v2/auth'
const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token'
const GOOGLE_REVOKE_URL = 'https://oauth2.googleapis.com/revoke'

export const GMAIL_SEND_SCOPE = 'https://www.googleapis.com/auth/gmail.send'
/** Send only, plus the two that say which address was connected. */
export const GMAIL_OAUTH_SCOPES = ['openid', 'email', GMAIL_SEND_SCOPE] as const
export const GMAIL_OAUTH_CALLBACK_PATH = '/app/settings/gmail/callback'
export const GMAIL_OAUTH_STATE_TTL_MS = 10 * 60 * 1000

// Minting sits in front of every client-facing send, so it gets a short leash:
// a slow Google costs three seconds and then the platform mailbox sends.
const MINT_TIMEOUT_MS = 3_000
const EXCHANGE_TIMEOUT_MS = 8_000
const REVOKE_TIMEOUT_MS = 5_000

/**
 * The events addressed to an agency's client. Only these change sender.
 * Everything addressed to the agency itself (approvals, add-on requests,
 * billing) and everything the platform sends for itself (clips) stays on the
 * platform mailbox whatever the workspace has connected.
 */
export const GMAIL_SENDER_EVENTS: ReadonlySet<AppEmailEvent> = new Set<AppEmailEvent>([
  'onboarding.invitation',
  'onboarding.changes_requested',
  'client.shortlist_ready',
  'client.booking_confirmed',
  'client.episode_published',
  'portal.invite',
  'portal.password_reset',
])

export type GmailConnectionStatus = 'connected' | 'reconnect_needed'
export type GmailConnectionError = 'token_refused' | 'gmail_unauthorized' | 'gmail_refused'

export interface GoogleOAuthSettings {
  clientId: string
  clientSecret: string
}

/** The Google OAuth client, or null when the platform has not set one up. */
export function googleOAuthSettings(): GoogleOAuthSettings | null {
  const clientId = Deno.env.get('GOOGLE_OAUTH_CLIENT_ID')?.trim() ?? ''
  const clientSecret = Deno.env.get('GOOGLE_OAUTH_CLIENT_SECRET')?.trim() ?? ''
  return clientId && clientSecret ? { clientId, clientSecret } : null
}

/**
 * Where Google sends the browser back to. Always the platform origin: Google
 * only redirects to addresses registered on the OAuth client, and a tenant's
 * custom domain is not one of them.
 */
export function gmailOAuthRedirectUri(): string {
  return `${platformOrigin()}${GMAIL_OAUTH_CALLBACK_PATH}`
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary).replace(/\+/gu, '-').replace(/\//gu, '_').replace(/=+$/u, '')
}

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('')
}

/** A fresh single-use state value and the hash that is stored in its place. */
export async function newGmailOAuthState(): Promise<{ state: string; hash: string }> {
  const state = bytesToBase64Url(crypto.getRandomValues(new Uint8Array(32)))
  return { state, hash: await sha256Hex(state) }
}

export async function gmailOAuthStateHash(state: string): Promise<string> {
  return await sha256Hex(state)
}

export function gmailAuthorizationUrl(settings: GoogleOAuthSettings, state: string): string {
  const url = new URL(GOOGLE_AUTHORIZE_URL)
  url.searchParams.set('client_id', settings.clientId)
  url.searchParams.set('redirect_uri', gmailOAuthRedirectUri())
  url.searchParams.set('response_type', 'code')
  url.searchParams.set('scope', GMAIL_OAUTH_SCOPES.join(' '))
  // offline + consent is what makes Google issue a refresh token every time,
  // including for an account that connected before.
  url.searchParams.set('access_type', 'offline')
  url.searchParams.set('prompt', 'consent')
  url.searchParams.set('include_granted_scopes', 'false')
  url.searchParams.set('state', state)
  return url.toString()
}

async function googleForm(
  url: string,
  fields: Record<string, string>,
  timeoutMs: number,
): Promise<{ status: number; body: Record<string, unknown> | null }> {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
    body: new URLSearchParams(fields).toString(),
    redirect: 'error',
    signal: AbortSignal.timeout(timeoutMs),
  })
  const body = await response.json().catch(() => null)
  return {
    status: response.status,
    body: body !== null && typeof body === 'object' && !Array.isArray(body) ? body as Record<string, unknown> : null,
  }
}

function base64UrlJson(segment: string): Record<string, unknown> | null {
  try {
    const padded = segment.replace(/-/gu, '+').replace(/_/gu, '/').padEnd(Math.ceil(segment.length / 4) * 4, '=')
    const bytes = Uint8Array.from(atob(padded), (char) => char.charCodeAt(0))
    const parsed = JSON.parse(new TextDecoder().decode(bytes))
    return parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null
  } catch {
    return null
  }
}

/**
 * Who Google says signed in. The ID token arrives straight from Google's token
 * endpoint over TLS in exchange for our client secret, so its claims are read
 * without re-verifying the signature; the audience and issuer are still
 * checked, because a token minted for another app is not an answer to ours.
 */
export function googleIdentityFromIdToken(
  idToken: unknown,
  clientId: string,
): { email: string; subject: string } | null {
  if (typeof idToken !== 'string') return null
  const segments = idToken.split('.')
  if (segments.length !== 3) return null
  const claims = base64UrlJson(segments[1])
  if (!claims) return null
  const issuer = claims.iss
  if (issuer !== 'https://accounts.google.com' && issuer !== 'accounts.google.com') return null
  if (claims.aud !== clientId) return null
  if (claims.email_verified !== true && claims.email_verified !== 'true') return null
  const subject = typeof claims.sub === 'string' ? claims.sub.trim() : ''
  const email = validEmailAddress(claims.email)?.toLowerCase() ?? null
  if (!email || !subject || subject.length > 255) return null
  return { email, subject }
}

export interface GmailGrant {
  email: string
  subject: string
  refreshToken: string
}

/**
 * Trade the authorization code for a grant this workspace can keep. Refuses
 * anything short of a refresh token with permission to send: Google lets a
 * person untick individual permissions, and a connection that cannot send is
 * worse than none, because it would look connected.
 */
export async function exchangeGmailAuthorizationCode(
  settings: GoogleOAuthSettings,
  code: string,
): Promise<GmailGrant> {
  let reply: { status: number; body: Record<string, unknown> | null }
  try {
    reply = await googleForm(GOOGLE_TOKEN_URL, {
      grant_type: 'authorization_code',
      code,
      client_id: settings.clientId,
      client_secret: settings.clientSecret,
      redirect_uri: gmailOAuthRedirectUri(),
    }, EXCHANGE_TIMEOUT_MS)
  } catch {
    throw new HttpError(502, 'GOOGLE_UNAVAILABLE', 'Google did not answer. Try connecting again in a moment')
  }
  if (reply.status === 401) {
    // Google refused us, not the owner: the platform's OAuth client is wrong.
    throw new HttpError(503, 'GMAIL_NOT_CONFIGURED', 'Connecting Gmail is not set up correctly yet. Contact support')
  }
  if (reply.status === 400) {
    throw new HttpError(400, 'GMAIL_CODE_REJECTED', 'Google did not accept that sign-in. Start again from Connect Gmail')
  }
  if (reply.status !== 200 || !reply.body) {
    throw new HttpError(502, 'GOOGLE_UNAVAILABLE', 'Google did not answer. Try connecting again in a moment')
  }

  const refreshToken = typeof reply.body.refresh_token === 'string' ? reply.body.refresh_token : ''
  const accessToken = typeof reply.body.access_token === 'string' ? reply.body.access_token : ''
  const granted = typeof reply.body.scope === 'string' ? reply.body.scope.split(/\s+/u) : []
  const identity = googleIdentityFromIdToken(reply.body.id_token, settings.clientId)

  // Whatever is wrong from here on, Google has issued a grant we are about to
  // walk away from. Hand it back rather than leave it standing.
  const abandon = async (error: HttpError): Promise<never> => {
    const token = refreshToken || accessToken
    if (token) await revokeGoogleToken(token)
    throw error
  }
  if (!granted.includes(GMAIL_SEND_SCOPE)) {
    return await abandon(new HttpError(
      409,
      'GMAIL_SEND_NOT_GRANTED',
      'Google did not grant permission to send email. Connect again and leave the send permission ticked',
    ))
  }
  if (!refreshToken) {
    return await abandon(new HttpError(
      409,
      'GMAIL_OFFLINE_ACCESS_MISSING',
      'Google did not return a lasting connection. Start again from Connect Gmail',
    ))
  }
  if (!identity) {
    return await abandon(new HttpError(
      409,
      'GMAIL_IDENTITY_UNVERIFIED',
      'Google did not confirm which address was connected. Start again from Connect Gmail',
    ))
  }
  return { email: identity.email, subject: identity.subject, refreshToken }
}

/** Best effort. True when Google confirmed the grant is gone (or already was). */
export async function revokeGoogleToken(token: string): Promise<boolean> {
  try {
    const reply = await googleForm(GOOGLE_REVOKE_URL, { token }, REVOKE_TIMEOUT_MS)
    // 400 invalid_token is Google saying there is nothing left to revoke.
    return reply.status === 200 || (reply.status === 400 && reply.body?.error === 'invalid_token')
  } catch {
    return false
  }
}

export type GmailAccessTokenResult =
  | { ok: true; accessToken: string }
  // 'refused': Google will never honour this refresh token again.
  // 'unavailable': anything else, including our own misconfiguration. Not the
  // workspace's fault, so it must not be told to reconnect.
  | { ok: false; reason: 'refused' | 'unavailable' }

export async function mintGmailAccessToken(
  settings: GoogleOAuthSettings,
  refreshToken: string,
): Promise<GmailAccessTokenResult> {
  try {
    const reply = await googleForm(GOOGLE_TOKEN_URL, {
      grant_type: 'refresh_token',
      refresh_token: refreshToken,
      client_id: settings.clientId,
      client_secret: settings.clientSecret,
    }, MINT_TIMEOUT_MS)
    if (reply.status === 200 && typeof reply.body?.access_token === 'string' && reply.body.access_token) {
      return { ok: true, accessToken: reply.body.access_token }
    }
    if (reply.status === 400 && reply.body?.error === 'invalid_grant') return { ok: false, reason: 'refused' }
    return { ok: false, reason: 'unavailable' }
  } catch {
    return { ok: false, reason: 'unavailable' }
  }
}

export async function encryptGmailRefreshToken(refreshToken: string): Promise<{ ciphertext: string; iv: string }> {
  return await encryptInstantlyApiKey(refreshToken)
}

export async function decryptGmailRefreshToken(encrypted: { ciphertext: string; iv: string }): Promise<string> {
  return await decryptInstantlyApiKey(encrypted)
}

/**
 * Revoke a workspace's grant at Google, unless another workspace sends from
 * the same Google account. Revoking any one token ends the whole grant for
 * that account, so an owner who runs two workspaces from one mailbox would
 * otherwise silence the second by disconnecting the first.
 *
 * Returns whether the grant is known to be gone from this workspace's point of
 * view: revoked, or deliberately left standing for the other workspace.
 */
export async function releaseGmailGrant(
  admin: AdminClient,
  connection: {
    workspace_id: string
    google_subject: string
    refresh_token_ciphertext: string
    refresh_token_iv: string
  },
): Promise<'revoked' | 'shared' | 'unconfirmed'> {
  const { data: others, error } = await admin
    .from('workspace_gmail_connections')
    .select('workspace_id')
    .eq('google_subject', connection.google_subject)
    .neq('workspace_id', connection.workspace_id)
    .limit(1)
  // Unknown is not "nobody else": leave the grant alone rather than risk
  // cutting off a workspace that still depends on it.
  if (error) return 'unconfirmed'
  if (Array.isArray(others) && others.length > 0) return 'shared'
  try {
    const refreshToken = await decryptGmailRefreshToken({
      ciphertext: connection.refresh_token_ciphertext,
      iv: connection.refresh_token_iv,
    })
    return await revokeGoogleToken(refreshToken) ? 'revoked' : 'unconfirmed'
  } catch {
    return 'unconfirmed'
  }
}

function embeddedRow(value: unknown): Record<string, unknown> | null {
  const row = Array.isArray(value) ? value[0] : value
  return row !== null && typeof row === 'object' ? row as Record<string, unknown> : null
}

/**
 * Whether the person who connected the mailbox still owns the workspace.
 * null when that could not be read, which is not the same as no.
 *
 * On the platform's own default workspace an administrator holds the owner's
 * settings, so an active owner or admin there counts.
 */
async function connectorStillOwnsWorkspace(
  admin: AdminClient,
  workspaceId: string,
  connectedBy: unknown,
): Promise<boolean | null> {
  // The account was deleted: nobody stands behind this connection any more.
  if (typeof connectedBy !== 'string' || !connectedBy) return false
  const { data, error } = await admin
    .from('workspace_memberships')
    .select('role,status,workspaces!inner(is_default)')
    .eq('workspace_id', workspaceId)
    .eq('user_id', connectedBy)
    .eq('status', 'active')
    .limit(2)
  if (error || !Array.isArray(data)) return null
  return data.some((row: { role?: unknown; workspaces?: unknown }) =>
    row.role === 'owner' || (row.role === 'admin' && embeddedRow(row.workspaces)?.is_default === true))
}

/**
 * A connection is one person's permission to send from their own mailbox. It
 * does not pass to whoever owns the workspace next: once the person who
 * connected it has handed ownership over, been removed or been suspended, the
 * grant is handed back to Google and forgotten, and the platform mailbox
 * sends until the current owner connects their own.
 *
 * 'unknown' keeps the row and sends from the platform mailbox this once: a
 * failed read must neither use the mailbox nor throw the connection away.
 */
export async function retireGmailConnectionIfOrphaned(
  admin: AdminClient,
  connection: {
    workspace_id: string
    connected_by: unknown
    google_subject: string
    refresh_token_ciphertext: string
    refresh_token_iv: string
  },
): Promise<'kept' | 'retired' | 'unknown'> {
  const owns = await connectorStillOwnsWorkspace(admin, connection.workspace_id, connection.connected_by)
  if (owns === null) return 'unknown'
  if (owns) return 'kept'
  await releaseGmailGrant(admin, connection)
  const { error } = await admin
    .from('workspace_gmail_connections')
    .delete()
    .eq('workspace_id', connection.workspace_id)
    .eq('google_subject', connection.google_subject)
  if (error) {
    console.error('[Gmail Connection] An orphaned connection could not be removed')
    return 'unknown'
  }
  return 'retired'
}

interface ResolvedGmailSender extends AppEmailGmailSender {
  subject: string
  /** The row carries a note from an earlier refusal that a clean send clears. */
  hadError: boolean
}

async function markGmailConnection(
  admin: AdminClient,
  workspaceId: string,
  subject: string,
  change: {
    status?: GmailConnectionStatus
    /** Omitted leaves the note as it is; null clears it. */
    last_error?: GmailConnectionError | null
    /** The workspace mailbox sent a message just now. */
    sent?: boolean
  },
): Promise<void> {
  const now = new Date().toISOString()
  let update = admin
    .from('workspace_gmail_connections')
    .update({
      ...(change.status ? { status: change.status } : {}),
      ...(change.last_error !== undefined
        ? { last_error: change.last_error, last_error_at: change.last_error ? now : null }
        : {}),
      ...(change.sent ? { last_sent_at: now } : {}),
    })
    .eq('workspace_id', workspaceId)
    // The account this outcome is about. A reconnect to another account in the
    // meantime must not inherit the old one's failure.
    .eq('google_subject', subject)
  // Only the write that takes a working connection out of service returns a
  // row, so the owner is told once and not on every email that follows.
  if (change.status === 'reconnect_needed') update = update.eq('status', 'connected')
  const { data, error } = await update.select('google_email,connected_by')
  if (error) {
    console.error('[Gmail Connection] Connection state could not be recorded')
    return
  }
  if (change.status === 'reconnect_needed' && Array.isArray(data) && data.length > 0) {
    await notifyReconnectNeeded(admin, workspaceId, data[0])
  }
}

/**
 * Tell the owner their mailbox stopped being used. Without this the only sign
 * was a badge in settings, and the emails this feature exists to change went
 * back to the platform address with nobody the wiser. Best effort: it is sent
 * from the platform mailbox, and a failure here changes nothing else.
 */
async function notifyReconnectNeeded(
  admin: AdminClient,
  workspaceId: string,
  connection: { google_email?: unknown; connected_by?: unknown },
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
      event: 'workspace.gmail_reconnect_needed',
      to: [to],
      // One a day at most, however many emails find the connection refused.
      idempotencyKey: `gmail-reconnect:${workspaceId}:${new Date().toISOString().slice(0, 10)}`,
      data: {
        workspace_name: String(workspace?.name || 'Your workspace').trim() || 'Your workspace',
        google_email: validEmailAddress(connection.google_email),
        settings_url: `${platformOrigin()}/app/settings?section=integrations`,
      },
    })
  } catch {
    console.error('[Gmail Connection] The owner could not be told to reconnect')
  }
}

/**
 * The mailbox this workspace sends client-facing email from right now, with a
 * fresh access token, or null for the platform mailbox. Never throws.
 */
export async function resolveWorkspaceGmailSender(
  admin: AdminClient,
  workspaceId: string,
): Promise<ResolvedGmailSender | null> {
  try {
    const settings = googleOAuthSettings()
    if (!settings) return null
    const { data: row, error } = await admin
      .from('workspace_gmail_connections')
      .select('google_email,google_subject,refresh_token_ciphertext,refresh_token_iv,status,last_error,connected_by')
      .eq('workspace_id', workspaceId)
      .maybeSingle()
    if (error || !row || typeof row.google_subject !== 'string') return null
    // Before anything is decrypted: the mailbox is used only while the person
    // who connected it still owns this workspace.
    const standing = await retireGmailConnectionIfOrphaned(admin, { ...row, workspace_id: workspaceId })
    if (standing !== 'kept' || row.status !== 'connected') return null
    const address = validEmailAddress(row.google_email)
    if (!address) return null

    let refreshToken: string
    try {
      refreshToken = await decryptGmailRefreshToken({
        ciphertext: row.refresh_token_ciphertext,
        iv: row.refresh_token_iv,
      })
    } catch {
      console.error('[Gmail Connection] Stored connection could not be read')
      return null
    }

    const minted = await mintGmailAccessToken(settings, refreshToken)
    if (minted.ok === false) {
      if (minted.reason === 'refused') {
        // Revoked, expired, or the password changed. Nothing we hold will work
        // again, so stop trying on every email and ask the owner to reconnect.
        await markGmailConnection(admin, workspaceId, row.google_subject, {
          status: 'reconnect_needed',
          last_error: 'token_refused',
        })
      }
      return null
    }
    return {
      address,
      accessToken: minted.accessToken,
      subject: row.google_subject,
      hadError: row.last_error !== null && row.last_error !== undefined,
    }
  } catch {
    return null
  }
}

async function recordGmailOutcome(
  admin: AdminClient,
  workspaceId: string,
  sender: ResolvedGmailSender,
  result: AppEmailResult,
): Promise<void> {
  if (result.status !== 'sent') return
  if (result.sentVia === 'workspace_gmail') {
    // The proof the settings card shows: this mailbox really did send. An
    // earlier refusal is cleared with it.
    await markGmailConnection(admin, workspaceId, sender.subject, {
      sent: true,
      ...(sender.hadError ? { last_error: null } : {}),
    })
    return
  }
  if (result.gmailError === undefined) return
  if (result.gmailError === 401) {
    // Gmail turned away a token minted seconds ago: the grant itself is gone.
    await markGmailConnection(admin, workspaceId, sender.subject, {
      status: 'reconnect_needed',
      last_error: 'gmail_unauthorized',
    })
    return
  }
  // A sending limit or a policy refusal. The connection stands; the owner is
  // shown that the last message went out from the platform mailbox instead.
  await markGmailConnection(admin, workspaceId, sender.subject, { last_error: 'gmail_refused' })
}

/**
 * sendAppEmail for an email a workspace sends: from the workspace's connected
 * Gmail when it has one and the event is client-facing, from the platform
 * mailbox in every other case. Same result, same failure modes, and no new
 * way to fail.
 */
export async function sendWorkspaceEmail(
  admin: AdminClient | null | undefined,
  workspaceId: string | null | undefined,
  input: Omit<Parameters<typeof sendAppEmail>[0], 'gmail'>,
): Promise<AppEmailResult> {
  if (!admin || !workspaceId || !GMAIL_SENDER_EVENTS.has(input.event) || !appEmailConfigured()) {
    return await sendAppEmail(input)
  }
  const sender = await resolveWorkspaceGmailSender(admin, workspaceId)
  if (!sender) return await sendAppEmail(input)

  const result = await sendAppEmail({
    ...input,
    gmail: { address: sender.address, accessToken: sender.accessToken },
  })
  try {
    await recordGmailOutcome(admin, workspaceId, sender, result)
  } catch {
    console.error('[Gmail Connection] Send outcome could not be recorded')
  }
  return result
}

export interface GmailTestResult {
  /** 'not_connected' when there was no working mailbox to send the test from. */
  status: AppEmailResult['status'] | 'not_connected'
  sentVia: 'workspace_gmail' | 'platform' | null
}

/**
 * Send the owner one email from their connected mailbox, to that mailbox, so
 * they can see the connection work before a client does. It can only ever be
 * addressed to the connected address, so it cannot be pointed at anybody else,
 * and it is keyed by the minute so a double click sends one.
 */
export async function sendGmailTestEmail(admin: AdminClient, workspaceId: string): Promise<GmailTestResult> {
  const sender = await resolveWorkspaceGmailSender(admin, workspaceId)
  if (!sender) return { status: 'not_connected', sentVia: null }
  let workspaceName = 'Your workspace'
  try {
    const { data: workspace } = await admin.from('workspaces').select('name').eq('id', workspaceId).maybeSingle()
    workspaceName = String(workspace?.name || workspaceName).trim() || workspaceName
  } catch {
    // The name is decoration; the test is the point.
  }
  const result = await sendAppEmail({
    event: 'workspace.gmail_test',
    to: [sender.address],
    senderName: workspaceName,
    idempotencyKey: `gmail-test:${workspaceId}:${Math.floor(Date.now() / 60_000)}`,
    data: { workspace_name: workspaceName, google_email: sender.address },
    gmail: { address: sender.address, accessToken: sender.accessToken },
  })
  try {
    await recordGmailOutcome(admin, workspaceId, sender, result)
  } catch {
    console.error('[Gmail Connection] Send outcome could not be recorded')
  }
  return { status: result.status, sentVia: result.status === 'sent' ? result.sentVia ?? 'platform' : null }
}
