/**
 * Remote MCP server: lets a person drive their Get On A Pod workspace from an
 * AI agent (a grok.com connector, ChatGPT, Claude, or any MCP client).
 *
 * Public address: https://getonapod.com/mcp — the production server proxies
 * it here and also serves the OAuth discovery document. Agents sign in through
 * the Supabase Auth OAuth 2.1 server and present the resulting user token,
 * which this function checks with requireAuthenticatedUser exactly as every
 * workspace function does, then forwards to the existing workspace functions.
 *
 * Stateless: one POST is one JSON-RPC message. There is no session to keep,
 * no server-sent-event stream, and nothing held between requests.
 */

import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'

import { AGENT_INSTRUCTIONS, AGENT_TOOLS, AgentSession, type ForwardResult, findAgentTool } from '../_shared/agentTools.ts'
import { resolveAllowedOrigins } from '../_shared/cors.ts'
import { handleMcpMessage, type McpServerDefinition } from '../_shared/mcpProtocol.ts'
import {
  HttpError,
  MCP_FORWARD_HEADER,
  optionsResponse,
  requireAuthenticatedUser,
  responseHeaders,
} from '../_shared/workspaceAuth.ts'

const METHODS = ['POST'] as const
const MAX_MESSAGE_BYTES = 256 * 1024
const FORWARD_TIMEOUT_MS = 55_000
const SERVER_INFO = Object.freeze({ name: 'get-on-a-pod', title: 'Get On A Pod', version: '0.1.0' })

function requiredEnv(name: string): string {
  const value = Deno.env.get(name)?.trim()
  if (!value) throw new HttpError(500, 'SERVER_MISCONFIGURED', 'The service is not configured')
  return value
}

/** The public resource identifier agents were sent to, e.g. https://getonapod.com/mcp */
function resourceUrl(): URL {
  const configured = Deno.env.get('MCP_RESOURCE_URL')?.trim()
  if (configured) return new URL(configured)
  return new URL('/mcp', requiredEnv('APP_URL'))
}

/** RFC 9728: the metadata lives at the origin, with the resource path appended. */
function resourceMetadataUrl(): string {
  const resource = resourceUrl()
  const path = resource.pathname === '/' ? '' : resource.pathname
  return new URL(`/.well-known/oauth-protected-resource${path}`, resource.origin).toString()
}

const ALLOWED_ORIGINS = new Set(resolveAllowedOrigins(Deno.env.get('ENVIRONMENT'), [
  Deno.env.get('ALLOWED_ORIGINS'),
  Deno.env.get('ALLOWED_ORIGIN'),
  Deno.env.get('APP_URL'),
  Deno.env.get('WEB_URL'),
]))

function reply(req: Request, status: number, body: Record<string, unknown> | null, extra: Record<string, string> = {}): Response {
  const headers = { ...responseHeaders(req, METHODS), ...extra }
  if (body === null) return new Response(null, { status, headers })
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...headers, 'Content-Type': 'application/json' },
  })
}

/** A 401 that tells the agent where to sign in (MCP authorization, RFC 9728). */
function authChallenge(req: Request, hadToken: boolean): Response {
  let metadata = ''
  try {
    metadata = resourceMetadataUrl()
  } catch {
    // Misconfigured: still refuse, just without the discovery hint.
  }
  const params: string[] = []
  if (metadata) params.push(`resource_metadata="${metadata}"`)
  if (hadToken) params.push('error="invalid_token"')
  return reply(req, 401, {
    jsonrpc: '2.0',
    id: null,
    error: { code: -32001, message: 'Authentication is required. Connect Get On A Pod again to sign in.' },
  }, { 'WWW-Authenticate': params.length ? `Bearer ${params.join(', ')}` : 'Bearer' })
}

function forwarder(authorization: string): (name: string, body: Record<string, unknown>) => Promise<ForwardResult> {
  const supabaseUrl = requiredEnv('SUPABASE_URL')
  // Proves to the workspace function that this call came through MCP, which
  // is the only place an agent's token is accepted (requireAuthenticatedUser).
  const forwardSecret = requiredEnv('MCP_FORWARD_SECRET')
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY')?.trim()
  return async (functionName, body) => {
    // Same token, same checks: the target function authorizes this call
    // exactly as it would a call from the web app.
    const response = await fetch(`${supabaseUrl}/functions/v1/${functionName}`, {
      method: 'POST',
      headers: {
        Authorization: authorization,
        [MCP_FORWARD_HEADER]: forwardSecret,
        'Content-Type': 'application/json',
        ...(anonKey ? { apikey: anonKey } : {}),
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(FORWARD_TIMEOUT_MS),
    })
    let data: unknown = null
    try {
      data = await response.json()
    } catch {
      data = null
    }
    return { status: response.status, data }
  }
}

serve(async (req) => {
  if (req.method === 'OPTIONS') return optionsResponse(req, METHODS)
  if (req.method !== 'POST') {
    // No server-sent-event stream is offered, so GET (and DELETE) are refused.
    return reply(req, 405, null, { Allow: 'POST' })
  }

  // DNS-rebinding guard required by the transport: a browser page on another
  // origin must not be able to drive the server. Agents call server-to-server
  // and send no Origin at all.
  const origin = req.headers.get('origin')
  if (origin !== null && !ALLOWED_ORIGINS.has(origin)) {
    return reply(req, 403, { jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Origin not allowed' } })
  }

  const authorization = req.headers.get('authorization') ?? ''
  let email: string
  try {
    // Agents call this function directly with their own token. Platform
    // administrators are still refused inside requireAuthenticatedUser.
    const context = await requireAuthenticatedUser(req, { allowAgentToken: true })
    email = context.email
  } catch (error) {
    if (error instanceof HttpError && error.code === 'AGENT_TOKEN_NOT_ALLOWED') {
      return reply(req, 403, { jsonrpc: '2.0', id: null, error: { code: -32001, message: error.message } })
    }
    if (error instanceof HttpError && error.status >= 500) {
      return reply(req, 503, { jsonrpc: '2.0', id: null, error: { code: -32603, message: 'Sign-in could not be checked. Try again shortly.' } })
    }
    return authChallenge(req, authorization.length > 0)
  }

  const raw = await req.text()
  if (new TextEncoder().encode(raw).byteLength > MAX_MESSAGE_BYTES) {
    return reply(req, 413, { jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Message too large' } })
  }
  let message: unknown
  try {
    message = JSON.parse(raw)
  } catch {
    return reply(req, 400, { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } })
  }

  let forward: ReturnType<typeof forwarder>
  try {
    forward = forwarder(authorization)
  } catch {
    return reply(req, 503, { jsonrpc: '2.0', id: null, error: { code: -32603, message: 'MCP is not configured' } })
  }
  const session = new AgentSession(forward, email)
  const definition: McpServerDefinition = {
    info: SERVER_INFO,
    instructions: AGENT_INSTRUCTIONS,
    tools: AGENT_TOOLS.map((tool) => tool.definition),
    async callTool(name, args) {
      const tool = findAgentTool(name)
      if (!tool) return { data: { error: `Unknown tool: ${name}` }, isError: true }
      const started = Date.now()
      try {
        return await tool.run(args, session)
      } finally {
        console.log('[mcp] tool', JSON.stringify({ tool: name, risk: tool.risk, ms: Date.now() - started }))
      }
    },
  }

  const answer = await handleMcpMessage(definition, req.headers, message)
  return reply(req, answer.status, answer.body)
})
