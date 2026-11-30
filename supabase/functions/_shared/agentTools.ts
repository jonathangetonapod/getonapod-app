/**
 * The tools an external agent (Grok, ChatGPT, Claude…) can call through the
 * `mcp` edge function.
 *
 * Every tool is a thin adapter over an existing workspace edge function: it
 * forwards the caller's own bearer token, so the target function performs the
 * same authentication, workspace, role and subscription checks it performs
 * for the web app. Nothing here decides authorization, and nothing here talks
 * to the database. An agent can therefore never do more than the signed-in
 * person could do in /app.
 */

import type { McpToolDefinition, McpToolOutcome } from './mcpProtocol.ts'

/** Result of calling one existing edge function with the caller's token. */
export interface ForwardResult {
  status: number
  data: unknown
}

export type ForwardFunction = (
  functionName: string,
  body: Record<string, unknown>,
) => Promise<ForwardResult>

/** How much a tool can change. Drives the confirmation gate as tools grow. */
export type AgentToolRisk = 'read' | 'write' | 'send' | 'destructive'

export interface AgentTool {
  definition: McpToolDefinition
  risk: AgentToolRisk
  /** The edge functions this tool reaches, for the release contract check. */
  targets: readonly string[]
  run(args: Record<string, unknown>, session: AgentSession): Promise<McpToolOutcome>
}

const EMPTY_INPUT_SCHEMA = Object.freeze({
  type: 'object',
  properties: {},
  additionalProperties: false,
})

const READ_ONLY = Object.freeze({
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
})

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function failure(message: string, code?: string): McpToolOutcome {
  return { data: code ? { error: message, code } : { error: message }, isError: true }
}

/** Turn a non-2xx answer from a workspace function into a model-readable error. */
export function forwardFailure(result: ForwardResult): McpToolOutcome {
  const body = isRecord(result.data) ? result.data : {}
  const message = typeof body.error === 'string'
    ? body.error
    : typeof body.message === 'string'
      ? body.message
      : `The request failed (HTTP ${result.status})`
  const code = typeof body.code === 'string' ? body.code : undefined
  return failure(message, code)
}

interface ResolvedWorkspace {
  id: string
  name: string
  role: string
}

/**
 * Per-request state: the forwarder bound to the caller's token, and the
 * caller's workspace once it has been looked up. One MCP request is one HTTP
 * request, so nothing here outlives a call.
 */
export class AgentSession {
  #workspace: Promise<ResolvedWorkspace | McpToolOutcome> | null = null

  constructor(
    readonly forward: ForwardFunction,
    /** The verified Auth email of the caller, from the token check. */
    readonly email: string,
  ) {}

  /** The account as /app sees it, from the same account-context function. */
  async account(): Promise<ForwardResult> {
    return await this.forward('account-context', {})
  }

  /**
   * The workspace this person works in. Invite-only accounts belong to one
   * workspace, and account-context is the single place that says which.
   */
  workspace(): Promise<ResolvedWorkspace | McpToolOutcome> {
    this.#workspace ??= (async () => {
      const result = await this.account()
      if (result.status < 200 || result.status >= 300) return forwardFailure(result)
      const body = isRecord(result.data) ? result.data : {}
      const workspace = isRecord(body.workspace) ? body.workspace : null
      const membership = isRecord(body.membership) ? body.membership : null
      if (body.state !== 'active' || !workspace || typeof workspace.id !== 'string') {
        return failure(
          `This account cannot use a workspace right now (state: ${String(body.state ?? 'unknown')}). Sign in at getonapod.com to finish setting it up.`,
          'WORKSPACE_UNAVAILABLE',
        )
      }
      return {
        id: workspace.id,
        name: typeof workspace.name === 'string' ? workspace.name : '',
        role: body.platform_admin === true
          ? 'platform_admin'
          : typeof membership?.role === 'string' ? membership.role : 'member',
      }
    })()
    return this.#workspace
  }
}

function isOutcome(value: ResolvedWorkspace | McpToolOutcome): value is McpToolOutcome {
  return 'data' in value
}

const getAccount: AgentTool = {
  risk: 'read',
  targets: ['account-context'],
  definition: {
    name: 'get_account',
    title: 'Get account',
    description: 'Who you are signed in as in Get On A Pod: your email, your workspace and your role in it. Call this first if you are unsure which workspace you are working in.',
    inputSchema: EMPTY_INPUT_SCHEMA,
    annotations: READ_ONLY,
  },
  async run(_args, session) {
    const result = await session.account()
    if (result.status < 200 || result.status >= 300) return forwardFailure(result)
    const body = isRecord(result.data) ? result.data : {}
    const workspace = isRecord(body.workspace) ? body.workspace : null
    const membership = isRecord(body.membership) ? body.membership : null
    return {
      data: {
        state: body.state ?? null,
        email: session.email,
        name: typeof membership?.full_name === 'string' ? membership.full_name : null,
        platform_admin: body.platform_admin === true,
        role: typeof membership?.role === 'string' ? membership.role : null,
        workspace: workspace
          ? { id: workspace.id ?? null, name: workspace.name ?? null, status: workspace.status ?? null }
          : null,
      },
    }
  },
}

const CLIENT_SUMMARY_FIELDS = [
  'id',
  'name',
  'status',
  'email',
  'contact_person',
  'website',
  'linkedin_url',
  'notes',
  'created_at',
  'updated_at',
] as const

const listClients: AgentTool = {
  risk: 'read',
  targets: ['account-context', 'workspace-clients'],
  definition: {
    name: 'list_clients',
    title: 'List clients',
    description: 'List the clients (the guests you book onto podcasts) in your Get On A Pod workspace, with their status and contact details.',
    inputSchema: EMPTY_INPUT_SCHEMA,
    annotations: READ_ONLY,
  },
  async run(_args, session) {
    const workspace = await session.workspace()
    if (isOutcome(workspace)) return workspace
    const result = await session.forward('workspace-clients', { action: 'list', workspace_id: workspace.id })
    if (result.status < 200 || result.status >= 300) return forwardFailure(result)
    const body = isRecord(result.data) ? result.data : {}
    const clients = Array.isArray(body.clients) ? body.clients.filter(isRecord) : []
    return {
      data: {
        workspace: { id: workspace.id, name: workspace.name },
        count: clients.length,
        clients: clients.map((client) =>
          Object.fromEntries(CLIENT_SUMMARY_FIELDS.map((field) => [field, client[field] ?? null]))
        ),
      },
    }
  },
}

export const AGENT_TOOLS: readonly AgentTool[] = Object.freeze([getAccount, listClients])

export const AGENT_INSTRUCTIONS = [
  'Get On A Pod books entrepreneurs and experts (clients) as guests on podcasts.',
  'You act as the signed-in person, inside their one workspace, with exactly their permissions.',
  'Start with get_account to see the workspace and role, then list_clients to find a client.',
].join(' ')

export function findAgentTool(name: string): AgentTool | undefined {
  return AGENT_TOOLS.find((tool) => tool.definition.name === name)
}
