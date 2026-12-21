// Every transactional email the platform sends leaves through one n8n webhook.
//
// The edge functions say what happened and hand over the facts; n8n owns the
// copy, the layout and the mailbox (Google Workspace). So this module carries
// data, never markup: escaping and rendering happen in the workflow, and a
// copy change is an n8n edit rather than a deploy.
//
// The contract with the workflow, which it answers in under two seconds:
//   200 {status:'sent', provider_message_id}  the mailbox took it (or already
//                                              had, for this idempotency key)
//   503 DELIVERY_NOT_ATTEMPTED + retryable:true  no claim/send was attempted
//   409 DELIVERY_UNCONFIRMED                  delivery unknown; hold, do not resend
//   409 IDEMPOTENCY_CONFLICT                  key reused with different content
//   400 / 401 / 502                           final; retrying will not help
//
// Fail-soft by design: an unset webhook is a 'skipped' send, not an error, so
// a missing setting can never fail the request that triggered the email.
//
// A workspace that connected its own Gmail sends client-facing email from it
// (see gmailConnection.ts). The short-lived access token and the address ride
// in two request headers, never the body: the body is what the workflow
// compares for idempotency, and a replay carries a different token. With
// those headers the workflow sends through the Gmail API as that address, and
// when Gmail definitively refuses it sends from the platform mailbox in the
// same run, answering:
//   200 {status:'sent', sent_via:'workspace_gmail'|'platform', gmail_error?}
// where gmail_error is the HTTP status Gmail refused with. A workflow that
// knows nothing of the headers ignores them and sends as it always has.
//
// A workspace that connected a mailbox of another kind sends through that
// mailbox's own server, from the edge function (see smtpConnection.ts), so
// its password never leaves Supabase. The copy still lives in the workflow,
// so the function asks for the finished email instead of a send, with the
// `x-email-render-only: true` header and the same body:
//   200 {status:'rendered', subject, html, text?}
// A render claims nothing and sends nothing. A workflow that knows nothing of
// the header sends from the platform mailbox and says so, which is read here
// as exactly that.

// A hung workflow must not hold the calling request open.
const APP_EMAIL_TIMEOUT_MS = 8_000

const EMAIL_PATTERN = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/u

export type AppEmailEvent =
  | 'portal.invite'
  | 'portal.password_reset'
  | 'portal.addon_request'
  | 'onboarding.invitation'
  | 'onboarding.changes_requested'
  | 'client.shortlist_ready'
  | 'client.booking_confirmed'
  | 'client.episode_published'
  | 'workspace.client_approved'
  | 'workspace.gmail_test'
  | 'workspace.gmail_reconnect_needed'
  | 'workspace.mailbox_reconnect_needed'
  | 'billing.auto_refill_paused'
  | 'billing.checkout_link'
  | 'clips.lead_alert'
  | 'clips.lead_confirmation'

export interface AppEmailResult {
  status: 'sent' | 'failed' | 'skipped' | 'unknown'
  providerMessageId: string | null
  error: string | null
  /**
   * The workflow said the message definitely did not go out, so a later
   * attempt cannot produce a second copy. A timeout is never retryable: the
   * email may have left.
   */
  retryable: boolean
  reason?: 'not_configured'
  code?: 'DELIVERY_UNCONFIRMED' | 'IDEMPOTENCY_CONFLICT'
  /** Set only when a workspace mailbox was offered: which mailbox sent it. */
  sentVia?: 'workspace_gmail' | 'workspace_smtp' | 'platform'
  /** The HTTP status Gmail refused with, when the platform mailbox sent instead. */
  gmailError?: number
}

/** A workspace's own mailbox, offered to the workflow for one send. */
export interface AppEmailGmailSender {
  address: string
  /** Short-lived, send-only. Never logged and never part of the payload. */
  accessToken: string
}

/** Header-safe, or nothing: a malformed token must not become a header injection. */
function gmailSenderHeaders(sender: AppEmailGmailSender | null | undefined): Record<string, string> | null {
  const address = validEmailAddress(sender?.address)
  const token = typeof sender?.accessToken === 'string' ? sender.accessToken : ''
  if (!address || !/^[\x21-\x7e]{20,4096}$/u.test(token)) return null
  return { 'x-gmail-access-token': token, 'x-gmail-send-as': address }
}

function webhookSettings(): { url: string; secret: string } | null {
  const url = Deno.env.get('N8N_EMAIL_WEBHOOK_URL')?.trim() ?? ''
  const secret = Deno.env.get('N8N_EMAIL_WEBHOOK_SECRET')?.trim() ?? ''
  if (!url || !secret) return null
  try {
    if (new URL(url).protocol !== 'https:') return null
  } catch {
    return null
  }
  return { url, secret }
}

/** Whether email can leave at all, so a page can say so before the first send. */
export function appEmailConfigured(): boolean {
  return webhookSettings() !== null
}

export function validEmailAddress(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  return trimmed.length <= 254 && EMAIL_PATTERN.test(trimmed) ? trimmed : null
}

/** A From display name: one line, no quoting characters, bounded. */
function senderDisplayName(value: string | null | undefined): string | null {
  const cleaned = (value ?? '').replace(/[\r\n]/gu, ' ').replace(/["\\]/gu, '').trim().slice(0, 120)
  return cleaned || null
}

/** The finished email, as the workflow would have sent it. */
export interface RenderedAppEmail {
  subject: string
  html: string
  text: string | null
}

export type AppEmailRender =
  | { status: 'rendered'; email: RenderedAppEmail }
  // The workflow did something other than render: sent it (an older workflow
  // does), refused it, or left the outcome unknown. Read like any send.
  | { status: 'not_rendered'; result: AppEmailResult }

const MAX_RENDERED_SUBJECT = 500
const MAX_RENDERED_BODY = 500_000

function renderedEmail(result: unknown): RenderedAppEmail | null {
  const reply = result as { status?: unknown; subject?: unknown; html?: unknown; text?: unknown } | null
  if (reply?.status !== 'rendered') return null
  const subject = typeof reply.subject === 'string' ? reply.subject.replace(/[\r\n]+/gu, ' ').trim() : ''
  const html = typeof reply.html === 'string' ? reply.html : ''
  if (!subject || subject.length > MAX_RENDERED_SUBJECT || !html.trim() || html.length > MAX_RENDERED_BODY) return null
  const text = typeof reply.text === 'string' && reply.text.trim() && reply.text.length <= MAX_RENDERED_BODY
    ? reply.text
    : null
  return { subject, html, text }
}

export interface AppEmailInput {
  event: AppEmailEvent
  to: string[]
  data: Record<string, unknown>
  /** The display name on the From line; null signs it as Get On A Pod. */
  senderName?: string | null
  replyTo?: string | null
  /**
   * Stable business-operation key. Replays must reuse it; changed content is rejected.
   * Without one, identical semantic payloads share a content-derived key. A new
   * intentional message needs a new operation identity, not an automatic retry.
   */
  idempotencyKey?: string
  /** Send as this workspace mailbox when the workflow can; the platform mailbox otherwise. */
  gmail?: AppEmailGmailSender | null
}

/** Canonical JSON: the same content always produces the same text. */
function canonical(value: unknown): string {
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']'
  if (value !== null && typeof value === 'object') return '{' + Object.entries(value)
    .sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)
    .map(([key, item]) => JSON.stringify(key) + ':' + canonical(item)).join(',') + '}'
  return JSON.stringify(value)
}

function appEmailPayload(input: AppEmailInput, to: string[]) {
  return {
    event: input.event, to, reply_to: validEmailAddress(input.replyTo),
    sender_name: senderDisplayName(input.senderName), data: input.data,
  }
}

const validRecipients = (to: string[]): string[] =>
  [...new Set(to.map(validEmailAddress).filter((email): email is string => Boolean(email)))].slice(0, 10)

/** Throws when the payload cannot be serialized. */
async function operationKey(input: AppEmailInput, payload: unknown): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(canonical(JSON.parse(JSON.stringify(payload)))))
  return input.idempotencyKey ?? `${input.event}:${Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('')}`
}

/**
 * The key this email is sent under: the caller's, or one derived from its
 * content. The same email always has the same key, wherever it is sent from.
 * Null when it has no valid recipient or no usable key.
 */
export async function appEmailOperationKey(input: AppEmailInput): Promise<string | null> {
  try {
    const to = validRecipients(input.to)
    if (to.length === 0) return null
    const key = await operationKey(input, appEmailPayload(input, to))
    return !key || key.length > 500 || key.trim() !== key ? null : key
  } catch {
    return null
  }
}

export async function sendAppEmail(input: AppEmailInput): Promise<AppEmailResult> {
  const delivered = await deliverAppEmail(input, false)
  return delivered.status === 'not_rendered' ? delivered.result : {
    // Unreachable: a send never asks for a render. Not a delivery either way.
    status: 'unknown', providerMessageId: null, retryable: false, code: 'DELIVERY_UNCONFIRMED',
    error: 'Email delivery is unknown. Check delivery before sending another message.',
  }
}

/**
 * Ask the workflow for the finished email without sending it. Anything other
 * than a rendered email comes back as the send result it amounts to.
 */
export async function renderAppEmail(input: Omit<AppEmailInput, 'gmail'>): Promise<AppEmailRender> {
  return await deliverAppEmail(input, true)
}

async function deliverAppEmail(input: AppEmailInput, renderOnly: boolean): Promise<AppEmailRender> {
  const outcome = await postAppEmail(input, renderOnly)
  return 'email' in outcome ? { status: 'rendered', email: outcome.email } : { status: 'not_rendered', result: outcome }
}

async function postAppEmail(
  input: AppEmailInput,
  renderOnly: boolean,
): Promise<AppEmailResult | { email: RenderedAppEmail }> {
  const settings = webhookSettings()
  if (!settings) {
    return { status: 'skipped', providerMessageId: null, error: null, retryable: false, reason: 'not_configured' }
  }

  const to = validRecipients(input.to)
  if (to.length === 0) {
    return { status: 'failed', providerMessageId: null, error: 'No valid recipient', retryable: false }
  }

  const payload = appEmailPayload(input, to)
  // A render never carries a mailbox: nothing is being sent.
  const gmailHeaders = renderOnly ? null : gmailSenderHeaders(input.gmail)
  const unknown = (): AppEmailResult => ({ status: 'unknown', providerMessageId: null,
    error: 'Email delivery is unknown. Check delivery before sending another message.',
    retryable: false, code: 'DELIVERY_UNCONFIRMED' })
  try {
    // No random fallback and no truncation: retries of the same content retain
    // their key, and distinct long keys cannot silently collapse into one.
    const key = await operationKey(input, payload)
    if (!key || key.length > 500 || key.trim() !== key) {
      return { status: 'failed', providerMessageId: null, error: 'Invalid email operation key', retryable: false }
    }
    const response = await fetch(settings.url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json', 'x-webhook-secret': settings.secret, ...(gmailHeaders ?? {}),
        ...(renderOnly ? { 'x-email-render-only': 'true' } : {}),
      },
      body: JSON.stringify({ ...payload, idempotency_key: key }),
      signal: AbortSignal.timeout(APP_EMAIL_TIMEOUT_MS),
    })
    const result = await response.json().catch(() => null) as
      | { status?: unknown; provider_message_id?: unknown; error?: unknown; code?: unknown; retryable?: unknown; success?: unknown }
      | null
    // Inspect application codes before HTTP status, including misleading HTTP 2xx.
    if (result?.code === 'IDEMPOTENCY_CONFLICT') {
      return { status: 'failed', providerMessageId: null, retryable: false,
        code: 'IDEMPOTENCY_CONFLICT', error: 'This email operation key was used with different content. Review the original attempt.' }
    }
    if (renderOnly && response.ok) {
      const email = renderedEmail(result)
      if (email) return { email }
      // A render that cannot be used sent nothing, so the caller may send it
      // the ordinary way.
      if ((result as { status?: unknown } | null)?.status === 'rendered') {
        return { status: 'failed', providerMessageId: null, error: 'The email could not be prepared', retryable: false }
      }
    }
    if (result?.status === 'unknown' || ['DELIVERY_UNCONFIRMED', 'DELIVERY_IN_PROGRESS'].includes(String(result?.code))
      || response.status === 409) return unknown()
    if (response.ok && result?.status === 'sent' && !result.error && !result.code && result.success !== false
      && typeof result.provider_message_id === 'string' && result.provider_message_id.trim()) {
      const sent: AppEmailResult = { status: 'sent', providerMessageId: result.provider_message_id.slice(0, 255), error: null, retryable: false }
      // An older workflow answered a render by sending: the platform mailbox did.
      if (renderOnly) return { ...sent, sentVia: 'platform' }
      if (!gmailHeaders) return sent
      // Anything but an explicit claim is the platform mailbox: a workflow
      // that ignored the headers says nothing, and sent from there.
      const reply = result as { sent_via?: unknown; gmail_error?: unknown }
      const gmailError = Number(reply.gmail_error)
      return {
        ...sent,
        sentVia: reply.sent_via === 'workspace_gmail' ? 'workspace_gmail' : 'platform',
        ...(reply.sent_via !== 'workspace_gmail' && Number.isInteger(gmailError) && gmailError >= 400 && gmailError <= 599
          ? { gmailError }
          : {}),
      }
    }
    if (response.status === 503 && result?.code === 'DELIVERY_NOT_ATTEMPTED' && result.retryable === true) {
      return { status: 'failed', providerMessageId: null, error: 'Email delivery was not attempted', retryable: true }
    }
    if ([400, 401, 410, 422].includes(response.status)
      || (response.status === 502 && result?.code === 'DELIVERY_REJECTED')) {
      return { status: 'failed', providerMessageId: null, error: 'Email delivery was rejected', retryable: false }
    }
    return unknown()
  } catch {
    // A transport failure does not establish whether Gmail accepted the message.
    return unknown()
  }
}
