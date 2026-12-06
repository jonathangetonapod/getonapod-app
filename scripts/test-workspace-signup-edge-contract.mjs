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
const sql = stripSqlComments(readFileSync('supabase/migrations/20261206000100_self_serve_workspace_signup.sql', 'utf8'))
const config = readFileSync('supabase/config.toml', 'utf8')
const service = stripComments(readFileSync('src/services/workspaceSignup.ts', 'utf8'))
const page = stripComments(readFileSync('src/pages/account/SignUp.tsx', 'utf8'))
const app = readFileSync('src/App.tsx', 'utf8')
const webhook = stripComments(readFileSync('supabase/functions/workspace-subscription-webhook/index.ts', 'utf8'))

// No session exists before sign-up, so there is no JWT to verify. Public Auth
// sign-up stays off: this function, with its checks, is the only way in.
assert.match(config, /\[functions\.workspace-self-signup\]\nverify_jwt = false/u)
assert.match(config, /\[auth\][\s\S]*?enable_signup = false/u)

// Shared toolkit, size-capped body, closed key set, server-side password rule.
assert.match(fn, /parseJsonObject\(req, 4_096\)/u)
assert.match(fn, /requireOnlyKeys\(body, \['email', 'password', 'fullName', 'workspaceName'\]\)/u)
assert.match(fn, /function requirePassword/u)
assert.match(fn, /value\.length < 12/u)

// Rate limit before any account is created, inside one locked RPC.
const slotAt = fn.indexOf("rpc('claim_workspace_signup_slot_v1'")
const createAt = fn.indexOf('auth.admin.createUser(')
assert.ok(slotAt > 0 && createAt > slotAt, 'the rate limit must be claimed before the Auth user is created')
assert.match(sql, /pg_advisory_xact_lock\(hashtextextended\('workspace_signup:'/u)

// The new user is confirmed by the admin API (no email link) and removed again
// if the workspace cannot be created, so the address is not stranded.
assert.match(fn, /email_confirm: true/u)
assert.match(fn, /auth\.admin\.deleteUser\(userId\)/u)

// The database refuses an address with any live membership or pending
// invitation: with no email confirmation, a stranger must not be able to
// register an invited address and inherit the invitation.
assert.match(sql, /status IN \('provisioning', 'invited', 'active', 'suspended'\)/u)
assert.match(sql, /workspace_invite_delivery_claims/u)
assert.match(sql, /auth_created_at < now\(\) - interval '10 minutes'/u)
assert.match(sql, /is_platform_admin_email\(auth_email\)/u)

// Payment is the gate: no trial, billing suspended until Stripe says active.
assert.match(sql, /'standard',\s*'suspended',/u)
assert.doesNotMatch(sql, /'trialing'/u)

// Both RPCs are service-role only.
for (const name of ['claim_workspace_signup_slot_v1\\(TEXT, INTEGER\\)', 'create_self_serve_workspace_v1\\(UUID, TEXT, TEXT, TEXT\\)']) {
  assert.match(sql, new RegExp(`REVOKE ALL ON FUNCTION public\\.${name} FROM PUBLIC, anon, authenticated`, 'u'))
  assert.match(sql, new RegExp(`GRANT EXECUTE ON FUNCTION public\\.${name} TO service_role`, 'u'))
}
assert.match(sql, /ALTER TABLE public\.workspace_signup_attempts ENABLE ROW LEVEL SECURITY/u)

// The browser sends exactly the four fields and never trims the password.
assert.match(service, /invoke\('workspace-self-signup'/u)
assert.match(service, /password: input\.password,/u)

// The page goes to Stripe through the signed-in billing function, never by
// marking anything paid itself, and /register now lands on it.
assert.match(page, /createWorkspaceSubscriptionCheckout\(workspaceId, 'standard'\)/u)
assert.match(app, /<Route path="\/signup" element=\{<SignUp \/>\} \/>/u)
assert.match(app, /<Route path="\/register" element=\{<Navigate to="\/signup" replace \/>\} \/>/u)

// A just-paid workspace must not be put back on past_due by a late
// `created` event: the webhook re-reads the subscription before writing.
assert.match(webhook, /fetchCurrentSubscription\(subscriptionId\)/u)
assert.match(webhook, /api\.stripe\.com\/v1\/subscriptions\//u)

console.log('workspace signup edge contract OK')
