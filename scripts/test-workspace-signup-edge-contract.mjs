import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

/**
 * Self-serve sign-up is public and creates accounts, so its safety lives in a
 * few lines that are easy to lose in a refactor. These pin them.
 */
const stripComments = (source) =>
  source.replace(/\/\*[\s\S]*?\*\//gu, '').replace(/(^|\s)\/\/[^\n]*/gu, '$1')
const stripSqlComments = (source) => source.replace(/(^|\s)--[^\n]*/gu, '$1')

const fn = stripComments(readFileSync('supabase/functions/workspace-self-signup/index.ts', 'utf8'))
const rateLimitSql = stripSqlComments(readFileSync('supabase/migrations/20261206000100_self_serve_workspace_signup.sql', 'utf8'))
const sql = stripSqlComments(readFileSync('supabase/migrations/20261206000200_self_serve_signup_email_confirmation.sql', 'utf8'))
const resendSql = stripSqlComments(readFileSync('supabase/migrations/20261206000300_self_serve_signup_resend_hardening.sql', 'utf8'))
const config = readFileSync('supabase/config.toml', 'utf8')
const service = stripComments(readFileSync('src/services/workspaceSignup.ts', 'utf8'))
const page = stripComments(readFileSync('src/pages/account/SignUp.tsx', 'utf8'))
const accept = stripComments(readFileSync('src/pages/admin/AcceptInvite.tsx', 'utf8'))
const app = readFileSync('src/App.tsx', 'utf8')
const webhook = stripComments(readFileSync('supabase/functions/workspace-subscription-webhook/index.ts', 'utf8'))

// No session exists before sign-up, so there is no JWT to verify. Public Auth
// sign-up stays off: this function, with its checks, is the only way in.
assert.match(config, /\[functions\.workspace-self-signup\]\nverify_jwt = false/u)
assert.match(config, /\[auth\][\s\S]*?enable_signup = false/u)

// The address is proven before the account is usable. No password is taken
// on the form and no user is created already confirmed: whoever typed the
// form must never know the password of an address they do not own.
assert.match(fn, /parseJsonObject\(req, 4_096\)/u)
assert.match(fn, /requireOnlyKeys\(body, \['email', 'fullName', 'workspaceName'\]\)/u)
// (The refusal message mentions Forgot password; no password is read or set.)
assert.doesNotMatch(fn, /requirePassword|body\.password|\bpassword[,:]/u)
assert.doesNotMatch(fn, /email_confirm/u)
assert.doesNotMatch(fn, /auth\.admin\.createUser\(/u)
assert.match(fn, /auth\.admin\.inviteUserByEmail\(email,/u)
assert.match(fn, /signup_flow: 'self_signup'/u)
// Nothing the unauthenticated caller typed goes into the email.
const inviteData = fn.slice(fn.indexOf('auth.admin.inviteUserByEmail('), fn.indexOf("signup_flow: 'self_signup'"))
assert.doesNotMatch(inviteData, /full_name|workspace_name|fullName|workspaceName/u)
// A throttled resend sends nothing and answers like a send.
assert.ok(fn.indexOf("signup.outcome === 'throttled'") > 0 && fn.indexOf("signup.outcome === 'throttled'") < fn.indexOf('auth.admin.inviteUserByEmail('))
assert.match(fn, /redirectTo = inviteRedirectUrl\(\)/u)

// Rate limit, then the database row, then the email, in that order; a sign-up
// whose link was not sent is closed again.
const slotAt = fn.indexOf("rpc('claim_workspace_signup_slot_v1'")
const beginAt = fn.indexOf("rpc('begin_self_serve_workspace_signup_v1'")
const inviteAt = fn.indexOf('auth.admin.inviteUserByEmail(')
assert.ok(slotAt > 0 && beginAt > slotAt && inviteAt > beginAt, 'rate limit, then workspace, then invite link')
assert.match(fn, /rpc\('abandon_self_serve_workspace_signup_v1'/u)
assert.match(rateLimitSql, /pg_advisory_xact_lock\(hashtextextended\('workspace_signup:'/u)

// The confirmed-identity path is gone from the database too.
assert.match(sql, /DROP FUNCTION IF EXISTS public\.create_self_serve_workspace_v1\(UUID, TEXT, TEXT, TEXT\)/u)

// The owner membership starts pending and unbound, so it can only be taken by
// accept_workspace_invite, which requires a confirmed address and a password.
assert.match(sql, /'owner',\s*'invited',\s*'email_invite',/u)
assert.match(sql, /VALUES \(\s*workspace\.id,\s*NULL,\s*normalized_email,/u)

// Any other live membership or pending invitation refuses the address; a
// pending self-serve sign-up is resent, never re-created or handed over.
assert.match(sql, /status IN \('provisioning', 'invited', 'active', 'suspended'\)/u)
assert.match(sql, /workspace_invite_delivery_claims/u)
assert.match(sql, /is_platform_admin_email\(normalized_email\)/u)
assert.match(sql, /pg_advisory_xact_lock\(hashtextextended\('workspace_self_signup:'/u)
assert.match(sql, /'outcome', 'resent'/u)
// The current definition: a resend edits no names and is rate limited.
const resendPath = resendSql.slice(resendSql.indexOf('IF FOUND THEN'), resendSql.indexOf("'outcome', 'resent'"))
assert.doesNotMatch(resendPath, /full_name =|SET name =/u)
assert.match(resendPath, /last_sent_at > now\(\) - interval '5 minutes'/u)
assert.match(resendSql, /REVOKE ALL ON FUNCTION public\.begin_self_serve_workspace_signup_v1\(TEXT, TEXT, TEXT, TEXT\) FROM PUBLIC, anon, authenticated/u)
assert.match(resendSql, /GRANT EXECUTE ON FUNCTION public\.begin_self_serve_workspace_signup_v1\(TEXT, TEXT, TEXT, TEXT\) TO service_role/u)

// Payment is the gate: no trial, billing suspended until Stripe says active.
assert.match(sql, /'standard',\s*'suspended',/u)
assert.doesNotMatch(sql, /'trialing'/u)

// Every new RPC is service-role only, and the tracking table is closed.
for (const name of ['begin_self_serve_workspace_signup_v1\\(TEXT, TEXT, TEXT, TEXT\\)', 'abandon_self_serve_workspace_signup_v1\\(UUID\\)']) {
  assert.match(sql, new RegExp(`REVOKE ALL ON FUNCTION public\\.${name} FROM PUBLIC, anon, authenticated`, 'u'))
  assert.match(sql, new RegExp(`GRANT EXECUTE ON FUNCTION public\\.${name} TO service_role`, 'u'))
}
assert.match(sql, /ALTER TABLE public\.workspace_self_signups ENABLE ROW LEVEL SECURITY/u)

// The browser sends exactly the three fields; the page has no password and no
// checkout. Checkout opens only after the link is accepted.
assert.match(service, /invoke\('workspace-self-signup'/u)
assert.doesNotMatch(service, /password/u)
assert.doesNotMatch(page, /type=\{showPassword|autoComplete="new-password"|createWorkspaceSubscriptionCheckout/u)
assert.match(accept, /invoke\('accept-workspace-invite'/u)
assert.match(accept, /createWorkspaceSubscriptionCheckout\(membership\.workspace_id, 'standard'\)/u)
assert.match(app, /<Route path="\/signup" element=\{<SignUp \/>\} \/>/u)
assert.match(app, /<Route path="\/register" element=\{<Navigate to="\/signup" replace \/>\} \/>/u)

// A just-paid workspace must not be put back on past_due by a late
// `created` event: the webhook re-reads the subscription before writing.
assert.match(webhook, /fetchCurrentSubscription\(subscriptionId\)/u)
assert.match(webhook, /api\.stripe\.com\/v1\/subscriptions\//u)

console.log('workspace signup edge contract OK')
