// Contract for the remote MCP server that lets agents (grok.com connectors,
// ChatGPT, Claude) drive a workspace.
//
// 1. The `mcp` edge function authenticates like every workspace function and
//    never reaches the database or the service-role key on its own: every tool
//    forwards the caller's token to an existing, deployed workspace function.
// 2. The production server serves the OAuth discovery document and proxies
//    /mcp, adding the sign-in challenge the Supabase gateway's 401 lacks.
import assert from 'node:assert/strict'
import { execSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { once } from 'node:events'

import { createProductionServer, mcpResourceMetadata } from './serve-production.mjs'

const read = (path) => readFileSync(path, 'utf8')

// ---- edge function source -------------------------------------------------
const handler = read('supabase/functions/mcp/index.ts')
const tools = read('supabase/functions/_shared/agentTools.ts')
const protocol = read('supabase/functions/_shared/mcpProtocol.ts')

assert.match(handler, /requireAuthenticatedUser\(req\b/u, 'mcp must authenticate every request with requireAuthenticatedUser')
assert.match(handler, /'WWW-Authenticate'/u, 'mcp must answer a missing or bad token with a WWW-Authenticate challenge')
assert.match(handler, /resource_metadata=/u, 'the challenge must point at the protected-resource metadata')
assert.match(handler, /ALLOWED_ORIGINS\.has\(origin\)/u, 'mcp must refuse browser origins outside the allowlist')
assert.match(handler, /optionsResponse\(req, METHODS\)/u, 'mcp must answer OPTIONS through the shared helper')
for (const [label, source] of [['mcp/index.ts', handler], ['agentTools.ts', tools], ['mcpProtocol.ts', protocol]]) {
  assert.doesNotMatch(source, /SUPABASE_SERVICE_ROLE_KEY|createAdminClient|\.from\(['"`]|\.rpc\(/u, `${label} must not touch the database or the service-role key`)
  assert.doesNotMatch(source, /Access-Control-Allow-Origin['"]?\s*:\s*['"]\*/u, `${label} must not use wildcard CORS`)
}
assert.match(handler, /Authorization: authorization/u, 'tools must forward the caller\'s own bearer token')

// Agent tokens are confined: refused everywhere but MCP and its forwarded calls.
const workspaceAuth = read('supabase/functions/_shared/workspaceAuth.ts')
assert.match(workspaceAuth, /assertAgentTokenAllowed\(\{/u, 'requireAuthenticatedUser must confine agent tokens')
assert.match(workspaceAuth, /secretsMatch\(presented, secret\)/u, 'the forward header must be checked in constant time')
assert.match(workspaceAuth, /MIN_FORWARD_SECRET_LENGTH = 32/u, 'a short forward secret must not count')
assert.match(handler, /requireAuthenticatedUser\(req, \{ allowAgentToken: true \}\)/u, 'only mcp accepts agent tokens directly')
assert.match(handler, /\[MCP_FORWARD_HEADER\]: forwardSecret/u, 'mcp must sign the calls it forwards')
for (const source of [tools, protocol]) {
  assert.doesNotMatch(source, /allowAgentToken/u, 'no other module may accept agent tokens')
}
const allowers = execSync("grep -rl 'allowAgentToken: true' supabase/functions --include=*.ts --exclude=*.test.ts || true").toString().trim().split('\n').filter(Boolean)
assert.deepEqual(allowers, ['supabase/functions/mcp/index.ts'], 'mcp must be the only function that accepts agent tokens directly')

const confinement = read('supabase/migrations/20261130000100_confine_agent_tokens.sql')
assert.match(confinement, /ALTER ROLE authenticator SET pgrst\.db_pre_request = 'public\.refuse_agent_tokens_v1'/u, 'the Data API must refuse agent tokens')
assert.match(confinement, /ON storage\.objects\s+AS RESTRICTIVE/u, 'Storage must refuse agent tokens')
const laterPreRequest = execSync("grep -l 'db_pre_request' supabase/migrations/*.sql || true").toString().trim().split('\n').filter(Boolean)
assert.deepEqual(laterPreRequest, ['supabase/migrations/20261130000100_confine_agent_tokens.sql'], 'a later migration must not replace the agent pre-request check')

// The consent page refuses platform administrators too.
assert.match(read('src/pages/account/OAuthConsent.tsx'), /if \(isPlatformAdmin\)/u, 'consent must refuse platform administrators')

// Every tool target is a live, JWT-verified workspace function.
const config = read('supabase/config.toml')
const manifest = JSON.parse(read('docs/invite-only-edge-manifest.json'))
const retired = new Set(manifest.retired_http_410_functions)
const targets = new Set()
for (const match of tools.matchAll(/targets:\s*\[([^\]]*)\]/gu)) {
  for (const name of match[1].matchAll(/'([a-z0-9-]+)'/gu)) targets.add(name[1])
}
assert.ok(targets.size > 0, 'agent tools must declare their target functions')
for (const target of [...targets, 'mcp']) {
  assert.ok(existsSync(`supabase/functions/${target}/index.ts`), `${target} must exist`)
  assert.ok(!retired.has(target), `${target} must not be a retired function`)
  assert.match(
    config,
    new RegExp(`\\[functions\\.${target}\\]\\s*\\nverify_jwt = true`, 'u'),
    `${target} must keep verify_jwt = true`,
  )
}
assert.ok(
  manifest.phases['3_after_migrations_and_verifier'].includes('mcp'),
  'mcp must be deployed in the after-migrations phase',
)

// The local OAuth server must point the consent step at the app's page.
assert.match(config, /\[auth\.oauth_server\]\s*\nenabled = true/u, 'the local OAuth 2.1 server must be enabled')
assert.match(config, /authorization_url_path = "\/oauth\/consent"/u, 'consent must happen at /oauth/consent')

// ---- production server ----------------------------------------------------
assert.equal(mcpResourceMetadata({ origin: 'https://getonapod.com', supabaseUrl: 'http://insecure.example' }), null)
assert.deepEqual(
  mcpResourceMetadata({ origin: 'https://getonapod.com', supabaseUrl: 'https://project.supabase.co/' }),
  {
    resource: 'https://getonapod.com/mcp',
    authorization_servers: ['https://project.supabase.co/auth/v1'],
    bearer_methods_supported: ['header'],
    resource_name: 'Get On A Pod',
    resource_documentation: 'https://getonapod.com/platform',
  },
)

const upstreamCalls = []
let upstreamAnswer = () => new Response('{"jsonrpc":"2.0","id":1,"result":{}}', {
  status: 200,
  headers: { 'Content-Type': 'application/json', 'X-Internal': 'leak' },
})
const server = createProductionServer({
  publicDirectory: '/nonexistent',
  supabaseUrl: 'https://project.supabase.co',
  applicationOrigin: 'https://getonapod.com',
  supabaseAnonKey: 'anon-key',
  sentryDsn: '',
  fetchImpl: async (url, options) => {
    upstreamCalls.push({ url, options })
    return upstreamAnswer()
  },
})
server.listen(0, '127.0.0.1')
await once(server, 'listening')
const base = `http://127.0.0.1:${server.address().port}`
const challenge = 'Bearer resource_metadata="https://getonapod.com/.well-known/oauth-protected-resource/mcp"'

try {
  for (const path of ['/.well-known/oauth-protected-resource/mcp', '/.well-known/oauth-protected-resource']) {
    // A white-label Host header must not change the resource identifier.
    const response = await fetch(`${base}${path}`, { headers: { Host: 'pods.agency.example' } })
    assert.equal(response.status, 200)
    assert.equal(response.headers.get('content-type'), 'application/json')
    assert.equal(response.headers.get('access-control-allow-origin'), null, 'discovery needs no CORS, and never a wildcard')
    const body = await response.json()
    assert.equal(body.resource, 'https://getonapod.com/mcp')
    assert.deepEqual(body.authorization_servers, ['https://project.supabase.co/auth/v1'])
  }

  const anonymous = await fetch(`${base}/mcp`, { method: 'POST', body: '{}' })
  assert.equal(anonymous.status, 401)
  assert.equal(anonymous.headers.get('www-authenticate'), challenge)
  assert.equal(upstreamCalls.length, 0, 'a request with no token must not reach Supabase')

  const getStream = await fetch(`${base}/mcp`)
  assert.equal(getStream.status, 405)
  assert.equal(getStream.headers.get('allow'), 'POST')

  const message = '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'
  const forwarded = await fetch(`${base}/mcp`, {
    method: 'POST',
    headers: {
      Authorization: 'Bearer user.jwt.token',
      'Content-Type': 'application/json',
      Accept: 'application/json, text/event-stream',
      'MCP-Protocol-Version': '2026-07-28',
      'Mcp-Method': 'tools/list',
      Cookie: 'sb-session=should-not-forward',
      'x-goap-mcp-forward': 'client-supplied-must-not-pass',
    },
    body: message,
  })
  assert.equal(forwarded.status, 200)
  assert.equal(forwarded.headers.get('x-internal'), null, 'only allowlisted upstream headers are returned')
  assert.equal(upstreamCalls.length, 1)
  const call = upstreamCalls[0]
  assert.equal(call.url, 'https://project.supabase.co/functions/v1/mcp')
  assert.equal(call.options.redirect, 'error')
  assert.equal(Buffer.from(call.options.body).toString('utf8'), message)
  assert.deepEqual(call.options.headers, {
    authorization: 'Bearer user.jwt.token',
    'content-type': 'application/json',
    accept: 'application/json, text/event-stream',
    'mcp-protocol-version': '2026-07-28',
    'mcp-method': 'tools/list',
    apikey: 'anon-key',
  })

  upstreamAnswer = () => new Response('{"msg":"Invalid JWT"}', { status: 401 })
  const expired = await fetch(`${base}/mcp`, { method: 'POST', headers: { Authorization: 'Bearer expired' }, body: message })
  assert.equal(expired.status, 401)
  assert.equal(expired.headers.get('www-authenticate'), `${challenge}, error="invalid_token"`)

  upstreamAnswer = () => { throw new Error('network down') }
  const down = await fetch(`${base}/mcp`, { method: 'POST', headers: { Authorization: 'Bearer t' }, body: message })
  assert.equal(down.status, 502)

  const tooLarge = await fetch(`${base}/mcp`, {
    method: 'POST',
    headers: { Authorization: 'Bearer t' },
    body: 'x'.repeat(256 * 1024 + 1),
  })
  assert.equal(tooLarge.status, 413)
} finally {
  server.close()
}

console.log('mcp edge contract: ok')
