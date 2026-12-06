import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'

import { HttpError } from '../_shared/httpError.ts'
import { hashSourceIp } from '../_shared/sourceIp.ts'
import {
  createAdminClient,
  errorResponse,
  inviteRedirectUrl,
  jsonResponse,
  optionsResponse,
  parseJsonObject,
  requireEmail,
  requireOnlyKeys,
  requireString,
} from '../_shared/workspaceAuth.ts'

const METHODS = ['POST', 'OPTIONS'] as const

// Sign-ups per address per day. Loose enough for an office behind one NAT,
// tight enough that a script cannot mint accounts in bulk. Requests with no
// address header share a stricter bucket, so stripping headers buys nothing.
const MAX_PER_IP_PER_DAY = 5
const UNIDENTIFIED_BUCKET = 'unidentified'
const MAX_UNIDENTIFIED_PER_DAY = 3

const ACCOUNT_EXISTS_MESSAGE =
  'An account with this email already exists. Sign in instead, or use Forgot password if you need a new one.'

function workspaceSlug(name: string): string {
  const base = name
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48) || 'workspace'
  const suffix = crypto.randomUUID().replaceAll('-', '').slice(0, 12)
  return `${base}-${suffix}`
}

/**
 * Self-serve workspace sign-up.
 *
 * Proves the address before anything is usable. The database creates the
 * workspace with a pending ('invited') owner membership, and this sends an Auth
 * invite link to the address — the same link and acceptance path an owner
 * invited by the platform uses. Only someone who can read that inbox opens the
 * link, sets the first password and accepts; nobody else ever knows the
 * password, because the form never asks for one.
 *
 * An address with a pending sign-up gets the link again instead of "account
 * exists", so registering someone else's address blocks nothing: the owner
 * signs up and the link comes to them. The response is the same either way.
 *
 * The workspace opens with billing suspended and no trial; after accepting,
 * the owner is sent to Stripe Checkout and access opens on the first payment.
 */
serve(async (req) => {
  if (req.method === 'OPTIONS') return optionsResponse(req, METHODS)

  try {
    if (req.method !== 'POST') {
      throw new HttpError(405, 'METHOD_NOT_ALLOWED', 'Only POST is allowed')
    }

    const body = await parseJsonObject(req, 4_096)
    requireOnlyKeys(body, ['email', 'fullName', 'workspaceName'])

    const email = requireEmail(body.email)
    const fullName = requireString(body.fullName, 'fullName', { max: 120 })
    const workspaceName = requireString(body.workspaceName, 'workspaceName', { max: 120 })

    // Resolved before anything is created, so a misconfigured deploy fails
    // without leaving a workspace behind.
    const redirectTo = inviteRedirectUrl()
    const admin = createAdminClient()

    // Only well-formed requests use up the caller's allowance.
    const ipHash = await hashSourceIp(req, 'workspace-signup') ?? UNIDENTIFIED_BUCKET
    const ceiling = ipHash === UNIDENTIFIED_BUCKET ? MAX_UNIDENTIFIED_PER_DAY : MAX_PER_IP_PER_DAY
    const { data: slot, error: slotError } = await admin.rpc('claim_workspace_signup_slot_v1', {
      p_source_ip_hash: ipHash,
      p_daily_ceiling: ceiling,
    })
    if (slotError) {
      console.error('[Workspace Self Signup] Rate limit check failed')
      throw new HttpError(503, 'SIGNUP_UNAVAILABLE', 'Sign-up is unavailable right now. Try again in a moment.')
    }
    if (slot === 'rate_limited') {
      throw new HttpError(429, 'TOO_MANY_REQUESTS', 'Too many sign-ups from here today. Try again tomorrow, or email jonathan@getonapod.com.')
    }

    const { data: signup, error: signupError } = await admin.rpc('begin_self_serve_workspace_signup_v1', {
      p_email: email,
      p_full_name: fullName,
      p_workspace_name: workspaceName,
      p_workspace_slug: workspaceSlug(workspaceName),
    })
    if (signupError || typeof signup?.membership_id !== 'string' || typeof signup?.workspace_id !== 'string') {
      const code = (signupError as { code?: string } | null)?.code
      // 23505: another live membership or invitation holds this address.
      // 42501: a platform administrator's address. Neither is said aloud.
      if (code === '23505' || code === '42501') {
        throw new HttpError(409, 'ACCOUNT_EXISTS', ACCOUNT_EXISTS_MESSAGE)
      }
      console.error('[Workspace Self Signup] Workspace creation failed')
      throw new HttpError(500, 'SIGNUP_FAILED', 'Your workspace could not be created. Try again in a moment.')
    }
    const created = signup.outcome === 'created'

    // A link went to this address in the last few minutes. Sending another
    // would only replace it, so nothing is sent, and the answer is the same
    // as a send so the caller learns nothing about the address.
    if (signup.outcome === 'throttled') {
      return jsonResponse(req, METHODS, 202, { success: true, email_sent: true })
    }

    // Auth creates the user unconfirmed (or reuses the unconfirmed one from an
    // earlier sign-up) and emails the link. It refuses an already confirmed
    // account, which therefore never receives a link from here.
    const { data: invited, error: inviteError } = await admin.auth.admin.inviteUserByEmail(email, {
      redirectTo,
      // No names. This email goes to an address nobody has proven yet, so
      // nothing typed by the unauthenticated caller may appear in it; and Auth
      // keeps the first sign-up's metadata on later sends, so whoever reached
      // an address first would otherwise write every email it receives. The
      // acceptance page reads the names from the database instead.
      data: {
        workspace_id: signup.workspace_id,
        workspace_membership_id: signup.membership_id,
        // Lets the auth email workflow use its generic sign-up wording rather
        // than an invitation, and the acceptance page continue to checkout.
        signup_flow: 'self_signup',
      },
    })
    if (inviteError || !invited?.user?.id) {
      const message = (inviteError as { message?: string } | null)?.message ?? ''
      const code = (inviteError as { code?: string } | null)?.code ?? ''
      if (created) {
        const { error: abandonError } = await admin.rpc('abandon_self_serve_workspace_signup_v1', {
          p_membership_id: signup.membership_id,
        })
        if (abandonError) console.error('[Workspace Self Signup] Abandoning the unsent sign-up failed')
      }
      if (code === 'email_exists' || /already (been )?registered/iu.test(message)) {
        throw new HttpError(409, 'ACCOUNT_EXISTS', ACCOUNT_EXISTS_MESSAGE)
      }
      console.error(`[Workspace Self Signup] Invite link could not be sent: ${code || 'unknown'}`)
      throw new HttpError(503, 'SIGNUP_EMAIL_FAILED', 'We could not send your sign-in link. Try again in a moment.')
    }

    return jsonResponse(req, METHODS, 202, { success: true, email_sent: true })
  } catch (error) {
    return errorResponse(req, METHODS, error)
  }
})
