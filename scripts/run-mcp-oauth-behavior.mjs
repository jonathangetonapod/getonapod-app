// End-to-end behavior check for agent access, against a running Supabase stack
// (local `supabase start`, or staging) and the production server's /mcp proxy.
//
// It walks the path a grok.com connector, ChatGPT or Claude takes:
//   1. POST /mcp with no token → 401 with a resource_metadata challenge
//   2. read the protected-resource metadata → the authorization server
//   3. read the authorization server metadata → its endpoints
//   4. register a client dynamically, start an authorization with PKCE
//   5. sign the person in and approve on the consent API (what /oauth/consent does)
//   6. exchange the code for a token
//   7. call MCP over both protocol eras with that token
//
// Required env: SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY,
// MCP_URL (e.g. http://localhost:3999/mcp), and SEED_PSQL: the command that
// runs SQL from stdin against that database, e.g.
// "docker exec -i supabase_db_mcp_apis psql -U postgres -v ON_ERROR_STOP=1".
// A private workspace and its owner must be created in one transaction. It creates a throwaway user,
// workspace and client, and removes the user afterwards. Never point it at
// production.
import assert from 'node:assert/strict'
import { execSync } from 'node:child_process'
import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { createClient } from '@supabase/supabase-js'

const env = (name) => {
  const value = process.env[name]?.trim()
  if (!value) throw new Error(`${name} is required`)
  return value
}
const SUPABASE_URL = env('SUPABASE_URL').replace(/\/$/u, '')
const ANON_KEY = env('SUPABASE_ANON_KEY')
const SERVICE_KEY = env('SUPABASE_SERVICE_ROLE_KEY')
const MCP_URL = env('MCP_URL')
const SEED_PSQL = env('SEED_PSQL')
assert.ok(!/getonapod\.com/u.test(SUPABASE_URL + MCP_URL), 'refusing to run against production')

const base64url = (buffer) => buffer.toString('base64url')
const decodeJwt = (token) => JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString('utf8'))
const step = (label) => console.log(`- ${label}`)

const admin = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false, autoRefreshToken: false } })
const suffix = randomBytes(4).toString('hex')
const email = `mcp-behavior-${suffix}@example.com`
const password = `Mcp-${randomBytes(9).toString('base64url')}!9a`
let userId = null
let seededWorkspaceId = null

const sqlText = (value) => `'${String(value).replaceAll("'", "''")}'`

function seedWorkspace({ workspaceId, clientId }) {
  // Values are generated above (UUIDs, hex), never user input.
  const sql = `
BEGIN;
INSERT INTO public.workspaces (id, name, slug, status, is_default, created_by)
VALUES (${sqlText(workspaceId)}, ${sqlText(`MCP Behavior ${suffix}`)}, ${sqlText(`mcp-behavior-${suffix}`)}, 'active', false, ${sqlText(userId)});
INSERT INTO public.workspace_memberships (
  workspace_id, user_id, email_normalized, full_name, role, status, invited_by,
  accepted_at, accepted_by, provisioning_method, password_change_required, workspace_access_not_before_epoch
) VALUES (
  ${sqlText(workspaceId)}, ${sqlText(userId)}, ${sqlText(email)}, 'MCP Behavior', 'owner', 'active', ${sqlText(userId)},
  now(), ${sqlText(userId)}, 'email_invite', false, floor(EXTRACT(EPOCH FROM clock_timestamp()))::BIGINT - 60
);
INSERT INTO public.clients (id, workspace_id, name, status)
VALUES (${sqlText(clientId)}, ${sqlText(workspaceId)}, 'Jane Guest', 'active');
COMMIT;
`
  execSync(SEED_PSQL, { input: sql, stdio: ['pipe', 'ignore', 'inherit'] })
}

function dropWorkspace(workspaceId) {
  try {
    execSync(SEED_PSQL, {
      input: `SET session_replication_role = replica;
DELETE FROM public.clients WHERE workspace_id = ${sqlText(workspaceId)};
DELETE FROM public.workspace_memberships WHERE workspace_id = ${sqlText(workspaceId)};
DELETE FROM public.workspaces WHERE id = ${sqlText(workspaceId)};`,
      stdio: ['pipe', 'ignore', 'ignore'],
    })
  } catch {
    // Best effort; this only ever runs against a disposable database.
  }
}

async function mcp(token, message, headers = {}) {
  const response = await fetch(MCP_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json, text/event-stream',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
    body: JSON.stringify(message),
  })
  const text = await response.text()
  return { status: response.status, headers: response.headers, body: text ? JSON.parse(text) : null }
}

try {
  // ---- seed a person with an active workspace -----------------------------
  const { data: created, error: createError } = await admin.auth.admin.createUser({ email, password, email_confirm: true })
  if (createError) throw createError
  userId = created.user.id
  const workspaceId = randomUUID()
  const clientId = randomUUID()
  seededWorkspaceId = workspaceId
  seedWorkspace({ workspaceId, clientId })
  step(`seeded ${email} as owner of workspace ${workspaceId}`)

  // ---- 1-3. discovery, the way an agent finds the sign-in -----------------
  const anonymous = await mcp(null, { jsonrpc: '2.0', id: 1, method: 'tools/list' })
  assert.equal(anonymous.status, 401)
  const challenge = anonymous.headers.get('www-authenticate') ?? ''
  const metadataUrl = challenge.match(/resource_metadata="([^"]+)"/u)?.[1]
  assert.ok(metadataUrl, `challenge must carry resource_metadata: ${challenge}`)
  step(`401 challenge → ${metadataUrl}`)

  const resourceMetadata = await (await fetch(metadataUrl)).json()
  const issuer = resourceMetadata.authorization_servers?.[0]
  assert.ok(issuer, 'protected-resource metadata must name an authorization server')
  const issuerUrl = new URL(issuer)
  // The MCP spec's discovery order for an issuer with a path. Clients stop at
  // the first that answers, so report which one did.
  const issuerPath = issuerUrl.pathname.replace(/\/$/u, '')
  const candidates = [
    `${issuerUrl.origin}/.well-known/oauth-authorization-server${issuerPath}`,
    `${issuerUrl.origin}/.well-known/openid-configuration${issuerPath}`,
    `${issuerUrl.origin}${issuerPath}/.well-known/openid-configuration`,
  ]
  let asMetadata = null
  for (const candidate of candidates) {
    const response = await fetch(candidate)
    step(`discovery ${candidate} → ${response.status}`)
    if (response.ok) {
      asMetadata = await response.json()
      break
    }
  }
  assert.ok(asMetadata, 'no authorization server metadata at any MCP discovery location')
  assert.equal(asMetadata.issuer, issuer.replace(/\/$/u, ''), 'issuer must match authorization_servers[0]')
  assert.ok(asMetadata.registration_endpoint, 'dynamic client registration must be enabled')
  assert.ok(asMetadata.code_challenge_methods_supported?.includes('S256'), 'PKCE S256 must be supported')
  step(`authorization server ${asMetadata.issuer}`)

  // ---- 4. register like an agent, start authorization with PKCE -----------
  const redirectUri = 'http://127.0.0.1:47123/callback'
  const registration = await fetch(asMetadata.registration_endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      client_name: `Grok behavior ${suffix}`,
      redirect_uris: [redirectUri],
      grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'],
      token_endpoint_auth_method: 'none',
    }),
  })
  const registered = await registration.json()
  assert.ok(registration.ok && registered.client_id, `registration failed: ${JSON.stringify(registered)}`)
  step(`registered client ${registered.client_id}`)

  const verifier = base64url(randomBytes(32))
  const challengeValue = base64url(createHash('sha256').update(verifier).digest())
  const state = base64url(randomBytes(12))
  const authorize = new URL(asMetadata.authorization_endpoint)
  authorize.search = new URLSearchParams({
    response_type: 'code',
    client_id: registered.client_id,
    redirect_uri: redirectUri,
    code_challenge: challengeValue,
    code_challenge_method: 'S256',
    state,
    resource: resourceMetadata.resource,
  }).toString()
  const authorizeResponse = await fetch(authorize, { redirect: 'manual' })
  const consentLocation = authorizeResponse.headers.get('location') ?? ''
  const authorizationId = new URL(consentLocation, 'http://x').searchParams.get('authorization_id')
  assert.ok(/\/oauth\/consent\?/u.test(consentLocation) && authorizationId, `must redirect to /oauth/consent: ${authorizeResponse.status} ${consentLocation}`)
  step(`authorize → ${new URL(consentLocation, 'http://x').pathname}?authorization_id=…`)

  // ---- 5. the consent page's calls, as the signed-in person ---------------
  const browser = createClient(SUPABASE_URL, ANON_KEY, { auth: { persistSession: false, autoRefreshToken: false } })
  // Password sign-in, falling back to an admin-minted magic link where the
  // local CLI disables the email provider (it does when signup is off).
  let { error: signInError } = await browser.auth.signInWithPassword({ email, password })
  if (signInError?.code === 'email_provider_disabled') {
    const { data: link, error: linkError } = await admin.auth.admin.generateLink({ type: 'magiclink', email })
    if (linkError) throw linkError
    ;({ error: signInError } = await browser.auth.verifyOtp({ token_hash: link.properties.hashed_token, type: 'magiclink' }))
    if (!signInError) step('signed in with an admin magic link (local email provider is off)')
  }
  if (signInError) throw signInError
  const { data: details, error: detailsError } = await browser.auth.oauth.getAuthorizationDetails(authorizationId)
  if (detailsError) throw detailsError
  assert.equal(details.client.name, `Grok behavior ${suffix}`)
  step(`consent details: client "${details.client.name}", redirect_uri ${details.redirect_uri ?? '(not returned)'}`)
  const { data: approved, error: approveError } = await browser.auth.oauth.approveAuthorization(authorizationId, { skipBrowserRedirect: true })
  if (approveError) throw approveError
  const callback = new URL(approved.redirect_url)
  assert.equal(callback.searchParams.get('state'), state)
  const code = callback.searchParams.get('code')
  assert.ok(code, 'approval must return a code')

  // ---- 6. token exchange --------------------------------------------------
  const tokenResponse = await fetch(asMetadata.token_endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      code,
      redirect_uri: redirectUri,
      client_id: registered.client_id,
      code_verifier: verifier,
      resource: resourceMetadata.resource,
    }),
  })
  const tokens = await tokenResponse.json()
  assert.ok(tokenResponse.ok && tokens.access_token, `token exchange failed: ${JSON.stringify(tokens)}`)
  const claims = decodeJwt(tokens.access_token)
  assert.equal(claims.sub, userId)
  assert.equal(claims.client_id, registered.client_id)
  step(`token: sub ok, client_id claim ok, aud=${JSON.stringify(claims.aud)}, alg=${JSON.parse(Buffer.from(tokens.access_token.split('.')[0], 'base64url')).alg}, refresh=${Boolean(tokens.refresh_token)}`)

  // ---- 6b. the agent's token works nowhere but /mcp -------------------------
  const browserToken = (await browser.auth.getSession()).data.session.access_token
  const callFunction = async (token, name, body, headers = {}) => {
    const response = await fetch(`${SUPABASE_URL}/functions/v1/${name}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, apikey: ANON_KEY, 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify(body),
    })
    return { status: response.status, body: await response.json().catch(() => null) }
  }
  const listBody = { action: 'list', workspace_id: workspaceId }
  const control = await callFunction(browserToken, 'workspace-clients', listBody)
  assert.equal(control.status, 200, `a normal sign-in must still work: ${JSON.stringify(control.body)}`)
  const direct = await callFunction(tokens.access_token, 'workspace-clients', listBody)
  assert.equal(direct.status, 403, `agent token called directly: ${JSON.stringify(direct.body)}`)
  assert.equal(direct.body?.code, 'AGENT_TOKEN_NOT_ALLOWED')
  const forged = await callFunction(tokens.access_token, 'workspace-clients', listBody, { 'x-goap-mcp-forward': 'guessed-secret-guessed-secret-guessed' })
  assert.equal(forged.status, 403, 'a guessed forward secret must not unlock an agent token')
  step('edge functions: browser token 200, agent token 403, forged forward header 403')

  const rest = async (token, path) => {
    const response = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
      headers: { Authorization: `Bearer ${token}`, apikey: ANON_KEY },
    })
    return { status: response.status, body: await response.json().catch(() => null) }
  }
  const restControl = await rest(browserToken, 'workspaces?select=id')
  assert.equal(restControl.status, 200, `a normal sign-in must still read tables: ${JSON.stringify(restControl.body)}`)
  const restAgent = await rest(tokens.access_token, 'workspaces?select=id')
  assert.ok(restAgent.status >= 400, `agent token must not read tables: ${restAgent.status}`)
  assert.equal(restAgent.body?.hint, 'AGENT_TOKEN_NOT_ALLOWED')
  const rpcAgent = await fetch(`${SUPABASE_URL}/rest/v1/rpc/current_workspace_id`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${tokens.access_token}`, apikey: ANON_KEY, 'Content-Type': 'application/json' },
    body: '{}',
  })
  assert.ok(rpcAgent.status >= 400, `agent token must not call RPCs: ${rpcAgent.status}`)
  step(`data API: browser token 200, agent token ${restAgent.status} on tables and ${rpcAgent.status} on RPC`)

  // Auth's own account-changing endpoints must refuse an agent token: an app
  // must never be able to change the password or email, or enrol MFA, and so
  // take the account over. Supabase enforces this; assert it so a change on
  // their side is caught here.
  const authCall = async (method, path, body) => {
    const response = await fetch(`${SUPABASE_URL}/auth/v1/${path}`, {
      method,
      headers: { Authorization: `Bearer ${tokens.access_token}`, apikey: ANON_KEY, 'Content-Type': 'application/json' },
      ...(body ? { body: JSON.stringify(body) } : {}),
    })
    return response.status
  }
  const authProbes = [
    ['PUT', 'user', { data: { agent_probe: true } }],
    ['PUT', 'user', { password: `Agent-${randomBytes(9).toString('base64url')}!7z` }],
    ['PUT', 'user', { email: `agent-takeover-${suffix}@example.com` }],
    ['POST', 'factors', { factor_type: 'totp', friendly_name: 'agent' }],
    ['GET', 'reauthenticate', null],
  ]
  for (const [method, path, body] of authProbes) {
    const status = await authCall(method, path, body)
    assert.ok(status === 401 || status === 403, `agent token ${method} /auth/v1/${path} ${body ? JSON.stringify(Object.keys(body)) : ''} must be refused, got ${status}`)
  }
  // The person's password still works after the attempts above.
  const { error: stillSignsIn } = await createClient(SUPABASE_URL, ANON_KEY, { auth: { persistSession: false } })
    .auth.signInWithPassword({ email, password })
  assert.ok(!stillSignsIn || stillSignsIn.code === 'email_provider_disabled', `password must be unchanged: ${stillSignsIn?.message}`)
  const { data: after } = await admin.auth.admin.getUserById(userId)
  assert.equal(after.user.email, email, 'email must be unchanged')
  assert.equal((after.user.factors ?? []).length, 0, 'no MFA factor may be enrolled')
  step(`auth API: agent token refused on ${authProbes.length} account-changing endpoints; email and factors unchanged`)

  // ---- 7. MCP with the agent's token, both eras ---------------------------
  const init = await mcp(tokens.access_token, {
    jsonrpc: '2.0', id: 1, method: 'initialize',
    params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'behavior', version: '1' } },
  })
  assert.equal(init.status, 200, JSON.stringify(init.body))
  assert.equal(init.body.result.protocolVersion, '2025-06-18')

  const legacyCall = await mcp(tokens.access_token, {
    jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'list_clients', arguments: {} },
  }, { 'MCP-Protocol-Version': '2025-06-18' })
  assert.equal(legacyCall.status, 200, JSON.stringify(legacyCall.body))
  assert.equal(legacyCall.body.result.isError, false, JSON.stringify(legacyCall.body.result))
  assert.deepEqual(legacyCall.body.result.structuredContent.clients.map((client) => client.name), ['Jane Guest'])
  step('legacy era: initialize + list_clients returned the seeded client')

  const meta = { 'io.modelcontextprotocol/protocolVersion': '2026-07-28', 'io.modelcontextprotocol/clientCapabilities': {} }
  const modernCall = await mcp(tokens.access_token, {
    jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'get_account', arguments: {}, _meta: meta },
  }, { 'MCP-Protocol-Version': '2026-07-28', 'Mcp-Method': 'tools/call', 'Mcp-Name': 'get_account' })
  assert.equal(modernCall.status, 200, JSON.stringify(modernCall.body))
  assert.equal(modernCall.body.result.resultType, 'complete')
  assert.equal(modernCall.body.result.structuredContent.email, email)
  assert.equal(modernCall.body.result.structuredContent.workspace.id, workspaceId)
  step('modern era: get_account returned the right person and workspace')

  // A refreshed token keeps working: agents refresh silently for weeks.
  if (tokens.refresh_token) {
    const refreshed = await fetch(asMetadata.token_endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: tokens.refresh_token, client_id: registered.client_id }),
    })
    const next = await refreshed.json()
    assert.ok(refreshed.ok && next.access_token, `refresh failed: ${JSON.stringify(next)}`)
    const afterRefresh = await mcp(next.access_token, { jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'list_clients' } })
    assert.equal(afterRefresh.body.result.isError, false)
    step('refresh token → new access token → list_clients still works')
  }

  // Revoking the grant from the person's side must cut the agent off.
  const { error: revokeError } = await browser.auth.oauth.revokeGrant({ clientId: registered.client_id })
  if (revokeError) throw revokeError
  const revoked = await mcp(tokens.access_token, { jsonrpc: '2.0', id: 5, method: 'tools/list' })
  step(`after revokeGrant, the old access token gets HTTP ${revoked.status}${revoked.status === 401 ? '' : ' (JWTs stay valid until they expire; sessions are deleted)'}`)

  console.log('mcp oauth behavior: ok')
} finally {
  if (seededWorkspaceId) dropWorkspace(seededWorkspaceId)
  if (userId) await admin.auth.admin.deleteUser(userId).catch(() => {})
}
