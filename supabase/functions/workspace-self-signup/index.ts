import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'

import { HttpError } from '../_shared/httpError.ts'
import { hashSourceIp } from '../_shared/sourceIp.ts'
import {
  createAdminClient,
  errorResponse,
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

const TEMPORARY_PASSWORD_PREFIX = 'Tmp-'

const ACCOUNT_EXISTS_MESSAGE =
  'An account with this email already exists. Sign in instead, or use Forgot password if you need a new one.'

/** The same rule the app's password forms enforce, checked again here. */
function requirePassword(value: unknown): string {
  if (typeof value !== 'string') throw new HttpError(400, 'INVALID_FIELD', 'password must be a string')
  if (value.length < 12) throw new HttpError(400, 'WEAK_PASSWORD', 'Passwords need at least 12 characters.')
  if (new TextEncoder().encode(value).length > 72) {
    throw new HttpError(400, 'WEAK_PASSWORD', 'Passwords can be at most 72 characters.')
  }
  if (value.startsWith(TEMPORARY_PASSWORD_PREFIX)) {
    throw new HttpError(400, 'WEAK_PASSWORD', 'Choose a password that does not start with Tmp-.')
  }
  if (!/[a-z]/.test(value) || !/[A-Z]/.test(value) || !/[0-9]/.test(value) || !/[^a-zA-Z0-9]/.test(value)) {
    throw new HttpError(400, 'WEAK_PASSWORD', 'Include a capital letter, a lowercase letter, a number and a symbol.')
  }
  return value
}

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
 * Creates a confirmed Auth user with the admin API (public Auth sign-up stays
 * off, so this is the only way in) and binds it, in one database transaction,
 * to a new workspace as its active owner. The workspace opens with billing
 * suspended and no trial: every feature is refused until Stripe confirms the
 * first payment, so payment is the gate rather than review. The caller signs in
 * with the same password afterwards and is sent to Stripe Checkout.
 */
serve(async (req) => {
  if (req.method === 'OPTIONS') return optionsResponse(req, METHODS)

  try {
    if (req.method !== 'POST') {
      throw new HttpError(405, 'METHOD_NOT_ALLOWED', 'Only POST is allowed')
    }

    const body = await parseJsonObject(req, 4_096)
    requireOnlyKeys(body, ['email', 'password', 'fullName', 'workspaceName'])

    const email = requireEmail(body.email)
    const password = requirePassword(body.password)
    const fullName = requireString(body.fullName, 'fullName', { max: 120 })
    const workspaceName = requireString(body.workspaceName, 'workspaceName', { max: 120 })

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

    const { data: created, error: createError } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { full_name: fullName },
    })
    if (createError || !created?.user?.id) {
      const code = (createError as { code?: string } | null)?.code ?? ''
      const status = (createError as { status?: number } | null)?.status ?? 0
      const message = (createError as { message?: string } | null)?.message ?? ''
      if (code === 'email_exists' || code === 'user_already_exists' || /already (been )?registered/iu.test(message)) {
        throw new HttpError(409, 'ACCOUNT_EXISTS', ACCOUNT_EXISTS_MESSAGE)
      }
      if (code === 'weak_password') {
        throw new HttpError(400, 'WEAK_PASSWORD', 'Choose a stronger password.')
      }
      console.error(`[Workspace Self Signup] Auth user creation failed: ${code || status || 'unknown'}`)
      throw new HttpError(500, 'SIGNUP_FAILED', 'Your account could not be created. Try again in a moment.')
    }
    const userId = created.user.id

    const { data: workspace, error: workspaceError } = await admin.rpc('create_self_serve_workspace_v1', {
      p_user_id: userId,
      p_full_name: fullName,
      p_workspace_name: workspaceName,
      p_workspace_slug: workspaceSlug(workspaceName),
    })
    if (workspaceError || typeof workspace?.workspace_id !== 'string') {
      // The Auth user was created a moment ago by this request and owns
      // nothing; leaving it would block this address from signing up again.
      const { error: cleanupError } = await admin.auth.admin.deleteUser(userId)
      if (cleanupError) console.error('[Workspace Self Signup] Cleanup of the new Auth user failed')
      if ((workspaceError as { code?: string } | null)?.code === '23505') {
        // An invitation or membership already exists for this address.
        throw new HttpError(409, 'ACCOUNT_EXISTS', ACCOUNT_EXISTS_MESSAGE)
      }
      console.error('[Workspace Self Signup] Workspace creation failed')
      throw new HttpError(500, 'SIGNUP_FAILED', 'Your workspace could not be created. Try again in a moment.')
    }

    return jsonResponse(req, METHODS, 201, { success: true, workspace_id: workspace.workspace_id })
  } catch (error) {
    return errorResponse(req, METHODS, error)
  }
})
