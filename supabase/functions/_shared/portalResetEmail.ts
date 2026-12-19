// White-labeled client portal invite and password reset emails. Mirrors the
// onboarding email's fail-soft delivery semantics: missing delivery config
// skips the send instead of failing the reset request. The wording lives in
// the n8n email workflow; these functions hand over the facts.

import { sendWorkspaceEmail } from './gmailConnection.ts'
import { platformOrigin } from './workspaceOrigin.ts'

export interface PortalResetEmailResult {
  status: 'sent' | 'failed' | 'skipped' | 'unknown'
  providerMessageId: string | null
  error: string | null
}

export function portalResetUrl(token: string, origin?: string): string {
  const url = new URL('/portal/reset', origin ?? platformOrigin())
  url.searchParams.set('token', token)
  return url.toString()
}

// A persisted recovery capability is the operation identity. Branding edits
// must not create a second send for the same capability; never put the bearer
// token itself into the durable mail receipt key.
async function capabilityEmailKey(kind: string, url: string): Promise<string> {
  const token = new URL(url).searchParams.get('token')
  if (!token) throw new Error('A portal email requires a recovery capability')
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token))
  return `${kind}:${Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('')}`
}

/**
 * The workspace an email is sent for, so it can leave from that workspace's
 * connected Gmail. Omitted, the platform mailbox sends, as it always has.
 */
export interface PortalEmailWorkspace {
  // deno-lint-ignore no-explicit-any
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  admin: any
  workspaceId: string | null | undefined
}

export async function sendPortalInviteEmail(input: {
  workspaceName: string
  recipientName: string
  recipientEmail: string
  url: string
  loginUrl: string
  /** Where the client's reply should land: the agency, not the sending mailbox. */
  replyTo?: string | null
  workspace?: PortalEmailWorkspace
}): Promise<PortalResetEmailResult> {
  const delivery = await sendWorkspaceEmail(input.workspace?.admin, input.workspace?.workspaceId, {
    event: 'portal.invite',
    idempotencyKey: await capabilityEmailKey('portal-invite', input.url),
    to: [input.recipientEmail],
    senderName: input.workspaceName,
    replyTo: input.replyTo,
    data: {
      workspace_name: input.workspaceName,
      recipient_name: input.recipientName,
      setup_url: input.url,
      login_url: input.loginUrl,
    },
  })
  return { status: delivery.status, providerMessageId: delivery.providerMessageId, error: delivery.error }
}

export function portalLoginUrl(brandingSlug: string | null, origin?: string): string {
  const url = new URL('/portal/login', origin ?? platformOrigin())
  if (brandingSlug) url.searchParams.set('b', brandingSlug)
  return url.toString()
}

export async function sendPortalResetEmail(input: {
  workspaceName: string
  recipientName: string
  recipientEmail: string
  url: string
  /** Where the client's reply should land: the agency, not the sending mailbox. */
  replyTo?: string | null
  workspace?: PortalEmailWorkspace
}): Promise<PortalResetEmailResult> {
  const delivery = await sendWorkspaceEmail(input.workspace?.admin, input.workspace?.workspaceId, {
    event: 'portal.password_reset',
    idempotencyKey: await capabilityEmailKey('portal-reset', input.url),
    to: [input.recipientEmail],
    senderName: input.workspaceName,
    replyTo: input.replyTo,
    data: {
      workspace_name: input.workspaceName,
      recipient_name: input.recipientName,
      reset_url: input.url,
    },
  })
  return { status: delivery.status, providerMessageId: delivery.providerMessageId, error: delivery.error }
}
