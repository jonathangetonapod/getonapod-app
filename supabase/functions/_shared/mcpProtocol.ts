/**
 * Model Context Protocol message handling for the `mcp` edge function.
 *
 * Pure: it takes the parsed body and headers of one HTTP POST and returns the
 * status and JSON body to answer with. Authentication, transport and the tools
 * themselves live with the caller, so this module can be tested without a
 * network or a database.
 *
 * The server is stateless and speaks both protocol eras on one endpoint, as
 * the 2026-07-28 versioning rules allow a dual-era server to:
 *
 * - Modern (2026-07-28): no handshake. Every request carries its version in
 *   `params._meta["io.modelcontextprotocol/protocolVersion"]`, mirrored in the
 *   `MCP-Protocol-Version`, `Mcp-Method` and (for tools/call) `Mcp-Name`
 *   headers, which must agree with the body. Results carry `resultType`.
 * - Legacy (2025-03-26 … 2025-11-25): opened by `initialize`. Sessions were
 *   optional in those revisions, so no `Mcp-Session-Id` is ever issued and
 *   every request is answered on its own.
 *
 * Grok, ChatGPT and Claude do not all move to a new revision at once, so both
 * are served until the legacy era is retired by the clients themselves.
 */

export const MODERN_PROTOCOL_VERSION = '2026-07-28'
export const LEGACY_PROTOCOL_VERSIONS = Object.freeze(['2025-11-25', '2025-06-18', '2025-03-26'])
export const SUPPORTED_PROTOCOL_VERSIONS = Object.freeze([MODERN_PROTOCOL_VERSION, ...LEGACY_PROTOCOL_VERSIONS])

const META_PROTOCOL_VERSION = 'io.modelcontextprotocol/protocolVersion'
const META_SERVER_INFO = 'io.modelcontextprotocol/serverInfo'

export const JSON_RPC_INVALID_REQUEST = -32600
export const JSON_RPC_METHOD_NOT_FOUND = -32601
export const JSON_RPC_INVALID_PARAMS = -32602
export const MCP_HEADER_MISMATCH = -32020
export const MCP_UNSUPPORTED_PROTOCOL_VERSION = -32022

/** How long a modern client may reuse a tools/list answer before asking again. */
export const TOOL_LIST_TTL_MS = 300_000

export interface McpServerInfo {
  name: string
  title: string
  version: string
}

export interface McpToolDefinition {
  name: string
  title: string
  description: string
  inputSchema: Record<string, unknown>
  annotations: {
    readOnlyHint: boolean
    destructiveHint: boolean
    idempotentHint: boolean
    openWorldHint: boolean
  }
}

export interface McpToolOutcome {
  /** Returned as structuredContent and, serialized, as the text block. */
  data: Record<string, unknown>
  isError?: boolean
}

export interface McpServerDefinition {
  info: McpServerInfo
  instructions: string
  tools: readonly McpToolDefinition[]
  callTool(name: string, args: Record<string, unknown>): Promise<McpToolOutcome>
}

export interface McpReply {
  status: number
  /** null means an empty body (202 Accepted for a notification). */
  body: Record<string, unknown> | null
}

type JsonRpcId = string | number | null

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function validId(value: unknown): value is string | number {
  return typeof value === 'string' || (typeof value === 'number' && Number.isFinite(value))
}

function errorReply(
  status: number,
  id: JsonRpcId,
  code: number,
  message: string,
  data?: Record<string, unknown>,
): McpReply {
  return {
    status,
    body: {
      jsonrpc: '2.0',
      id,
      error: data ? { code, message, data } : { code, message },
    },
  }
}

function resultReply(id: JsonRpcId, result: Record<string, unknown>): McpReply {
  return { status: 200, body: { jsonrpc: '2.0', id, result } }
}

/** `Mcp-Name` may arrive as `=?base64?…?=` so non-ASCII names survive HTTP. */
export function decodeMcpHeaderValue(value: string | null): string | null {
  if (value === null) return null
  const encoded = value.match(/^=\?base64\?([A-Za-z0-9+/]*={0,2})\?=$/u)
  if (!encoded) return value
  try {
    const bytes = Uint8Array.from(atob(encoded[1]), (character) => character.charCodeAt(0))
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    return null
  }
}

async function toolCallResult(
  definition: McpServerDefinition,
  params: Record<string, unknown>,
): Promise<Record<string, unknown> | { invalid: string }> {
  const name = params.name
  if (typeof name !== 'string' || !definition.tools.some((tool) => tool.name === name)) {
    return { invalid: `Unknown tool: ${typeof name === 'string' ? name : '(missing name)'}` }
  }
  const args = params.arguments === undefined ? {} : params.arguments
  if (!isRecord(args)) return { invalid: 'Tool arguments must be an object' }

  let outcome: McpToolOutcome
  try {
    outcome = await definition.callTool(name, args)
  } catch {
    // A tool that throws is a tool failure, not a protocol failure: the model
    // should see it and can decide what to do. Details stay in server logs.
    outcome = { data: { error: 'The tool failed unexpectedly. Try again shortly.' }, isError: true }
  }
  return {
    content: [{ type: 'text', text: JSON.stringify(outcome.data) }],
    structuredContent: outcome.data,
    isError: outcome.isError === true,
  }
}

async function handleModern(
  definition: McpServerDefinition,
  headers: Headers,
  id: JsonRpcId,
  isNotification: boolean,
  method: string,
  params: Record<string, unknown>,
  version: string,
): Promise<McpReply> {
  if (version !== MODERN_PROTOCOL_VERSION) {
    return errorReply(400, id, MCP_UNSUPPORTED_PROTOCOL_VERSION, 'Unsupported protocol version', {
      supported: [...SUPPORTED_PROTOCOL_VERSIONS],
      requested: version,
    })
  }

  // The headers exist so gateways can route without parsing bodies; a body
  // that disagrees with them is refused rather than trusted.
  if (headers.get('mcp-protocol-version') !== version) {
    return errorReply(400, id, MCP_HEADER_MISMATCH, 'Header mismatch: MCP-Protocol-Version')
  }
  if (headers.get('mcp-method') !== method) {
    return errorReply(400, id, MCP_HEADER_MISMATCH, 'Header mismatch: Mcp-Method')
  }
  if (method === 'tools/call' && decodeMcpHeaderValue(headers.get('mcp-name')) !== params.name) {
    return errorReply(400, id, MCP_HEADER_MISMATCH, 'Header mismatch: Mcp-Name')
  }

  if (isNotification) return { status: 202, body: null }

  const meta = { [META_SERVER_INFO]: definition.info }
  if (method === 'server/discover') {
    return resultReply(id, {
      resultType: 'complete',
      supportedVersions: [MODERN_PROTOCOL_VERSION],
      capabilities: { tools: {} },
      instructions: definition.instructions,
      ttlMs: TOOL_LIST_TTL_MS,
      cacheScope: 'public',
      _meta: meta,
    })
  }
  if (method === 'tools/list') {
    return resultReply(id, {
      resultType: 'complete',
      tools: definition.tools,
      ttlMs: TOOL_LIST_TTL_MS,
      // Tool visibility will follow the caller's role, so never share it.
      cacheScope: 'private',
      _meta: meta,
    })
  }
  if (method === 'tools/call') {
    const result = await toolCallResult(definition, params)
    if ('invalid' in result) return errorReply(400, id, JSON_RPC_INVALID_PARAMS, String(result.invalid))
    return resultReply(id, { resultType: 'complete', ...result, _meta: meta })
  }
  return errorReply(404, id, JSON_RPC_METHOD_NOT_FOUND, `Method not found: ${method}`)
}

async function handleLegacy(
  definition: McpServerDefinition,
  headers: Headers,
  id: JsonRpcId,
  isNotification: boolean,
  method: string,
  params: Record<string, unknown>,
): Promise<McpReply> {
  const headerVersion = headers.get('mcp-protocol-version')
  if (method !== 'initialize' && headerVersion !== null && !LEGACY_PROTOCOL_VERSIONS.includes(headerVersion)) {
    return errorReply(400, id, JSON_RPC_INVALID_REQUEST, 'Unsupported MCP-Protocol-Version header', {
      supported: [...SUPPORTED_PROTOCOL_VERSIONS],
      requested: headerVersion,
    })
  }

  if (isNotification) return { status: 202, body: null }

  if (method === 'initialize') {
    const requested = typeof params.protocolVersion === 'string' ? params.protocolVersion : ''
    const protocolVersion = LEGACY_PROTOCOL_VERSIONS.includes(requested) ? requested : LEGACY_PROTOCOL_VERSIONS[0]
    return resultReply(id, {
      protocolVersion,
      capabilities: { tools: { listChanged: false } },
      serverInfo: definition.info,
      instructions: definition.instructions,
    })
  }
  if (method === 'ping') return resultReply(id, {})
  if (method === 'tools/list') return resultReply(id, { tools: definition.tools })
  if (method === 'tools/call') {
    const result = await toolCallResult(definition, params)
    if ('invalid' in result) return errorReply(200, id, JSON_RPC_INVALID_PARAMS, String(result.invalid))
    return resultReply(id, result)
  }
  return errorReply(200, id, JSON_RPC_METHOD_NOT_FOUND, `Method not found: ${method}`)
}

/** Answer one JSON-RPC message posted to the MCP endpoint. */
export async function handleMcpMessage(
  definition: McpServerDefinition,
  headers: Headers,
  message: unknown,
): Promise<McpReply> {
  // Batches were removed in 2025-06-18 and stay removed; one message per POST.
  if (!isRecord(message) || message.jsonrpc !== '2.0' || typeof message.method !== 'string') {
    return errorReply(400, null, JSON_RPC_INVALID_REQUEST, 'Invalid Request')
  }
  const isNotification = !('id' in message)
  if (!isNotification && !validId(message.id)) {
    return errorReply(400, null, JSON_RPC_INVALID_REQUEST, 'Invalid Request')
  }
  const id: JsonRpcId = isNotification ? null : message.id as string | number
  if (message.params !== undefined && !isRecord(message.params)) {
    return errorReply(400, id, JSON_RPC_INVALID_PARAMS, 'params must be an object')
  }
  const params = (message.params ?? {}) as Record<string, unknown>
  const method = message.method

  const meta = isRecord(params._meta) ? params._meta : null
  const modernVersion = meta && typeof meta[META_PROTOCOL_VERSION] === 'string'
    ? meta[META_PROTOCOL_VERSION] as string
    : null

  if (method !== 'initialize' && modernVersion !== null) {
    return await handleModern(definition, headers, id, isNotification, method, params, modernVersion)
  }
  return await handleLegacy(definition, headers, id, isNotification, method, params)
}
