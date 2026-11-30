
import { AgentSession, AGENT_TOOLS, findAgentTool, type ForwardResult } from './agentTools.ts'
import {
  decodeMcpHeaderValue,
  handleMcpMessage,
  LEGACY_PROTOCOL_VERSIONS,
  MCP_HEADER_MISMATCH,
  MCP_UNSUPPORTED_PROTOCOL_VERSION,
  MODERN_PROTOCOL_VERSION,
  type McpServerDefinition,
} from './mcpProtocol.ts'

function assert(condition: unknown, message = 'assertion failed'): asserts condition {
  if (!condition) throw new Error(message)
}

function canonical(value: unknown): string {
  return JSON.stringify(value, (_key, inner) =>
    inner && typeof inner === 'object' && !Array.isArray(inner)
      ? Object.fromEntries(Object.entries(inner).sort(([a], [b]) => a.localeCompare(b)))
      : inner)
}

function assertEquals(actual: unknown, expected: unknown): void {
  if (canonical(actual) !== canonical(expected)) {
    throw new Error(`expected ${canonical(expected)}\n     got ${canonical(actual)}`)
  }
}

const calls: Array<{ name: string; args: Record<string, unknown> }> = []

const definition: McpServerDefinition = {
  info: { name: 'get-on-a-pod', title: 'Get On A Pod', version: 'test' },
  instructions: 'test instructions',
  tools: [{
    name: 'echo',
    title: 'Echo',
    description: 'Echo arguments',
    inputSchema: { type: 'object' },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, {
    name: 'explode',
    title: 'Explode',
    description: 'Throws',
    inputSchema: { type: 'object' },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }],
  async callTool(name, args) {
    calls.push({ name, args })
    if (name === 'explode') throw new Error('secret internal detail')
    return { data: { echoed: args } }
  },
}

function modernHeaders(method: string, name?: string): Headers {
  const headers = new Headers({ 'MCP-Protocol-Version': MODERN_PROTOCOL_VERSION, 'Mcp-Method': method })
  if (name !== undefined) headers.set('Mcp-Name', name)
  return headers
}

function modernMessage(method: string, params: Record<string, unknown> = {}, id: number | undefined = 1) {
  return {
    jsonrpc: '2.0',
    ...(id === undefined ? {} : { id }),
    method,
    params: {
      ...params,
      _meta: {
        'io.modelcontextprotocol/protocolVersion': MODERN_PROTOCOL_VERSION,
        'io.modelcontextprotocol/clientCapabilities': {},
      },
    },
  }
}

Deno.test('legacy initialize echoes a supported version and advertises tools', async () => {
  const reply = await handleMcpMessage(definition, new Headers(), {
    jsonrpc: '2.0',
    id: 1,
    method: 'initialize',
    params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'grok', version: '1' } },
  })
  assertEquals(reply.status, 200)
  const result = (reply.body as { result: Record<string, unknown> }).result
  assertEquals(result.protocolVersion, '2025-06-18')
  assertEquals(result.capabilities, { tools: { listChanged: false } })
  assertEquals(result.instructions, 'test instructions')
})

Deno.test('legacy initialize with an unknown version offers the latest legacy one', async () => {
  const reply = await handleMcpMessage(definition, new Headers(), {
    jsonrpc: '2.0', id: 'a', method: 'initialize', params: { protocolVersion: '2024-11-05' },
  })
  assertEquals((reply.body as { result: { protocolVersion: string } }).result.protocolVersion, LEGACY_PROTOCOL_VERSIONS[0])
})

Deno.test('notifications are accepted with an empty 202', async () => {
  const reply = await handleMcpMessage(definition, new Headers(), { jsonrpc: '2.0', method: 'notifications/initialized' })
  assertEquals(reply, { status: 202, body: null })
})

Deno.test('legacy tools/list and tools/call', async () => {
  const list = await handleMcpMessage(definition, new Headers({ 'MCP-Protocol-Version': '2025-06-18' }), {
    jsonrpc: '2.0', id: 2, method: 'tools/list',
  })
  assertEquals((list.body as { result: { tools: unknown[] } }).result.tools.length, 2)

  const call = await handleMcpMessage(definition, new Headers(), {
    jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'echo', arguments: { x: 1 } },
  })
  const result = (call.body as { result: Record<string, unknown> }).result
  assertEquals(result.structuredContent, { echoed: { x: 1 } })
  assertEquals(result.content, [{ type: 'text', text: '{"echoed":{"x":1}}' }])
  assertEquals(result.isError, false)
  assert(!('resultType' in result))
})

Deno.test('a throwing tool becomes an isError result without leaking details', async () => {
  const reply = await handleMcpMessage(definition, new Headers(), {
    jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'explode' },
  })
  const result = (reply.body as { result: Record<string, unknown> }).result
  assertEquals(result.isError, true)
  assert(!JSON.stringify(result).includes('secret internal detail'))
})

Deno.test('unknown tools and bad arguments are protocol errors', async () => {
  const unknown = await handleMcpMessage(definition, new Headers(), {
    jsonrpc: '2.0', id: 5, method: 'tools/call', params: { name: 'nope' },
  })
  assertEquals((unknown.body as { error: { code: number } }).error.code, -32602)
  const badArgs = await handleMcpMessage(definition, new Headers(), {
    jsonrpc: '2.0', id: 6, method: 'tools/call', params: { name: 'echo', arguments: [1] },
  })
  assertEquals((badArgs.body as { error: { code: number } }).error.code, -32602)
})

Deno.test('batches and malformed messages are refused', async () => {
  for (const message of [[{ jsonrpc: '2.0', id: 1, method: 'ping' }], { id: 1, method: 'ping' }, { jsonrpc: '2.0', id: {}, method: 'ping' }, null]) {
    const reply = await handleMcpMessage(definition, new Headers(), message)
    assertEquals(reply.status, 400)
    assertEquals((reply.body as { error: { code: number } }).error.code, -32600)
  }
})

Deno.test('legacy requests with an unsupported version header are refused', async () => {
  const reply = await handleMcpMessage(definition, new Headers({ 'MCP-Protocol-Version': '1999-01-01' }), {
    jsonrpc: '2.0', id: 7, method: 'tools/list',
  })
  assertEquals(reply.status, 400)
})

Deno.test('modern server/discover', async () => {
  const reply = await handleMcpMessage(definition, modernHeaders('server/discover'), modernMessage('server/discover'))
  assertEquals(reply.status, 200)
  const result = (reply.body as { result: Record<string, unknown> }).result
  assertEquals(result.resultType, 'complete')
  assertEquals(result.supportedVersions, [MODERN_PROTOCOL_VERSION])
  assertEquals(result.capabilities, { tools: {} })
  assertEquals(result.cacheScope, 'public')
  assertEquals((result._meta as Record<string, unknown>)['io.modelcontextprotocol/serverInfo'], definition.info)
})

Deno.test('modern tools/list is private and cacheable', async () => {
  const reply = await handleMcpMessage(definition, modernHeaders('tools/list'), modernMessage('tools/list'))
  const result = (reply.body as { result: Record<string, unknown> }).result
  assertEquals(result.resultType, 'complete')
  assertEquals(result.cacheScope, 'private')
  assert(typeof result.ttlMs === 'number' && result.ttlMs > 0)
})

Deno.test('modern tools/call checks Mcp-Name, including base64 form', async () => {
  const plain = await handleMcpMessage(definition, modernHeaders('tools/call', 'echo'), modernMessage('tools/call', { name: 'echo', arguments: {} }))
  assertEquals(plain.status, 200)
  assertEquals((plain.body as { result: Record<string, unknown> }).result.resultType, 'complete')

  const encoded = await handleMcpMessage(
    definition,
    modernHeaders('tools/call', `=?base64?${btoa('echo')}?=`),
    modernMessage('tools/call', { name: 'echo' }),
  )
  assertEquals(encoded.status, 200)

  const mismatched = await handleMcpMessage(definition, modernHeaders('tools/call', 'explode'), modernMessage('tools/call', { name: 'echo' }))
  assertEquals(mismatched.status, 400)
  assertEquals((mismatched.body as { error: { code: number } }).error.code, MCP_HEADER_MISMATCH)
})

Deno.test('modern requests refuse missing or mismatched headers', async () => {
  const missing = await handleMcpMessage(definition, new Headers(), modernMessage('tools/list'))
  assertEquals(missing.status, 400)
  assertEquals((missing.body as { error: { code: number } }).error.code, MCP_HEADER_MISMATCH)

  const wrongMethod = await handleMcpMessage(definition, modernHeaders('tools/call'), modernMessage('tools/list'))
  assertEquals((wrongMethod.body as { error: { code: number } }).error.code, MCP_HEADER_MISMATCH)
})

Deno.test('modern requests for an unknown version list what is supported', async () => {
  const message = modernMessage('tools/list')
  ;(message.params._meta as Record<string, unknown>)['io.modelcontextprotocol/protocolVersion'] = '2099-01-01'
  const reply = await handleMcpMessage(definition, modernHeaders('tools/list'), message)
  assertEquals(reply.status, 400)
  const error = (reply.body as { error: { code: number; data: { supported: string[] } } }).error
  assertEquals(error.code, MCP_UNSUPPORTED_PROTOCOL_VERSION)
  assert(error.data.supported.includes(MODERN_PROTOCOL_VERSION))
})

Deno.test('modern unknown methods are 404, ping is gone', async () => {
  const reply = await handleMcpMessage(definition, modernHeaders('ping'), modernMessage('ping'))
  assertEquals(reply.status, 404)
})

Deno.test('decodeMcpHeaderValue', () => {
  assertEquals(decodeMcpHeaderValue(null), null)
  assertEquals(decodeMcpHeaderValue('list_clients'), 'list_clients')
  assertEquals(decodeMcpHeaderValue(`=?base64?${btoa('list_clients')}?=`), 'list_clients')
  assertEquals(decodeMcpHeaderValue('=?base64?!!!?='), '=?base64?!!!?=')
})

// ---- agent tools ---------------------------------------------------------

const WORKSPACE_ID = '11111111-1111-4111-8111-111111111111'

function fakeForward(responses: Record<string, ForwardResult>) {
  const seen: Array<{ name: string; body: Record<string, unknown> }> = []
  const forward = async (name: string, body: Record<string, unknown>) => {
    seen.push({ name, body })
    const response = responses[`${name}:${String(body.action ?? '')}`] ?? responses[name]
    if (!response) throw new Error(`unexpected forward ${name}`)
    return response
  }
  return { forward, seen }
}

const ACTIVE_ACCOUNT: ForwardResult = {
  status: 200,
  data: {
    platform_admin: false,
    state: 'active',
    membership: { id: 'm', workspace_id: WORKSPACE_ID, full_name: 'Pat', role: 'admin', status: 'active' },
    workspace: { id: WORKSPACE_ID, name: 'Acme Agency', status: 'active' },
  },
}

Deno.test('every agent tool has a unique name, schema and target', () => {
  const names = AGENT_TOOLS.map((tool) => tool.definition.name)
  assertEquals(new Set(names).size, names.length)
  for (const tool of AGENT_TOOLS) {
    assert(/^[a-z][a-z0-9_]{0,63}$/.test(tool.definition.name))
    assertEquals(tool.definition.inputSchema.type, 'object')
    assert(tool.targets.length > 0)
    assertEquals(tool.definition.annotations.readOnlyHint, tool.risk === 'read')
  }
})

Deno.test('get_account reports the workspace and the verified email', async () => {
  const { forward } = fakeForward({ 'account-context': ACTIVE_ACCOUNT })
  const outcome = await findAgentTool('get_account')!.run({}, new AgentSession(forward, 'pat@example.com'))
  assertEquals(outcome.isError, undefined)
  assertEquals(outcome.data, {
    state: 'active',
    email: 'pat@example.com',
    name: 'Pat',
    platform_admin: false,
    role: 'admin',
    workspace: { id: WORKSPACE_ID, name: 'Acme Agency', status: 'active' },
  })
})

Deno.test('list_clients forwards the exact workspace-clients payload and trims fields', async () => {
  const { forward, seen } = fakeForward({
    'account-context': ACTIVE_ACCOUNT,
    'workspace-clients:list': {
      status: 200,
      data: { clients: [{ id: 'c1', name: 'Jane', status: 'active', ai_sdr_profile_ready: true, email: 'j@x.com' }] },
    },
  })
  const outcome = await findAgentTool('list_clients')!.run({}, new AgentSession(forward, 'pat@example.com'))
  assertEquals(seen[1], { name: 'workspace-clients', body: { action: 'list', workspace_id: WORKSPACE_ID } })
  const data = outcome.data as { count: number; clients: Array<Record<string, unknown>> }
  assertEquals(data.count, 1)
  assertEquals(data.clients[0].name, 'Jane')
  assert(!('ai_sdr_profile_ready' in data.clients[0]))
})

Deno.test('list_clients surfaces workspace-function errors to the model', async () => {
  const { forward } = fakeForward({
    'account-context': ACTIVE_ACCOUNT,
    'workspace-clients:list': { status: 402, data: { error: 'Your workspace needs an active subscription.', code: 'SUBSCRIPTION_REQUIRED' } },
  })
  const outcome = await findAgentTool('list_clients')!.run({}, new AgentSession(forward, 'pat@example.com'))
  assertEquals(outcome, { data: { error: 'Your workspace needs an active subscription.', code: 'SUBSCRIPTION_REQUIRED' }, isError: true })
})

Deno.test('tools refuse an account without an active workspace', async () => {
  const { forward, seen } = fakeForward({
    'account-context': { status: 200, data: { platform_admin: false, state: 'suspended', membership: null, workspace: null } },
  })
  const outcome = await findAgentTool('list_clients')!.run({}, new AgentSession(forward, 'pat@example.com'))
  assertEquals(outcome.isError, true)
  assertEquals((outcome.data as { code: string }).code, 'WORKSPACE_UNAVAILABLE')
  assertEquals(seen.length, 1)
})

// ---- agent token confinement (workspaceAuth) ------------------------------

import { assertAgentTokenAllowed, HttpError } from './workspaceAuth.ts'

function refusal(input: Parameters<typeof assertAgentTokenAllowed>[0]): string | null {
  try {
    assertAgentTokenAllowed(input)
    return null
  } catch (error) {
    assert(error instanceof HttpError)
    assertEquals(error.status, 403)
    return error.message
  }
}

Deno.test('ordinary sign-ins are never affected by agent confinement', () => {
  for (const platformAdmin of [true, false]) {
    for (const allowAgentToken of [true, false]) {
      assertEquals(refusal({ agentClientId: null, platformAdmin, allowAgentToken, forwardedByMcp: false }), null)
    }
  }
})

Deno.test('agent tokens work only at the MCP server or on a call it forwarded', () => {
  const agent = { agentClientId: 'client-1', platformAdmin: false }
  assertEquals(refusal({ ...agent, allowAgentToken: true, forwardedByMcp: false }), null)
  assertEquals(refusal({ ...agent, allowAgentToken: false, forwardedByMcp: true }), null)
  assert(refusal({ ...agent, allowAgentToken: false, forwardedByMcp: false })?.includes('MCP server'))
})

Deno.test('no app can act as a platform administrator, even through MCP', () => {
  for (const allowAgentToken of [true, false]) {
    for (const forwardedByMcp of [true, false]) {
      assert(refusal({ agentClientId: 'client-1', platformAdmin: true, allowAgentToken, forwardedByMcp })?.includes('Platform administrator'))
    }
  }
})
