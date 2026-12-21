import { supabase } from '@/lib/supabase'
import { toFunctionError } from '@/lib/functionErrors'

export type WorkspaceMailboxStatus = 'connected' | 'reconnect_needed'
export type WorkspaceMailboxError = 'auth_refused' | 'smtp_refused' | 'smtp_unreachable'

/** A workspace's own mailbox when it is not Gmail: an outgoing mail server it signs in to. */
export interface WorkspaceMailboxConnection {
  /** Only the workspace owner connects or disconnects. */
  can_manage: boolean
  connected: boolean
  status: WorkspaceMailboxStatus | null
  /** The outgoing mail server. */
  host: string | null
  username: string | null
  /** The address client emails are sent from. */
  from_email: string | null
  connected_at: string | null
  last_error: WorkspaceMailboxError | null
  last_error_at: string | null
  /** When an email was last sent from this mailbox. Null until one has been. */
  last_sent_at: string | null
  /** The reply address set in Email & booking, when there is one. */
  reply_to: string | null
  /** A workspace sends from one mailbox: while Gmail is connected this kind is not offered. */
  gmail_connected: boolean
}

export interface WorkspaceMailboxSettings {
  host: string
  username: string
  password: string
  fromEmail: string
}

export interface WorkspaceMailboxTest {
  status: 'sent' | 'failed' | 'unknown' | 'not_connected'
  /** Why a failed test failed. */
  reason: WorkspaceMailboxError | null
}

export const workspaceMailboxQueryKey = (workspaceId: string) => ['workspace-mailbox-connection', workspaceId] as const

const mailboxError = (value: unknown): WorkspaceMailboxError | null =>
  value === 'auth_refused' || value === 'smtp_refused' || value === 'smtp_unreachable' ? value : null

async function invoke<T>(body: Record<string, unknown>, fallback: string): Promise<T> {
  const { data, error } = await supabase.functions.invoke('workspace-smtp-connection', { body })
  if (error) throw await toFunctionError(error, fallback)
  return data as T
}

export async function getWorkspaceMailboxConnection(workspaceId: string): Promise<WorkspaceMailboxConnection> {
  const data = await invoke<{ connection?: Partial<Record<keyof WorkspaceMailboxConnection, unknown>> }>(
    { action: 'status', workspace_id: workspaceId },
    'The mailbox connection could not be loaded.',
  )
  const connection = data.connection ?? {}
  const text = (value: unknown) => typeof value === 'string' ? value : null
  return {
    can_manage: connection.can_manage === true,
    connected: connection.connected === true,
    status: connection.status === 'connected' || connection.status === 'reconnect_needed' ? connection.status : null,
    host: text(connection.host),
    username: text(connection.username),
    from_email: text(connection.from_email),
    connected_at: text(connection.connected_at),
    last_error: mailboxError(connection.last_error),
    last_error_at: text(connection.last_error_at),
    last_sent_at: text(connection.last_sent_at),
    reply_to: text(connection.reply_to),
    gmail_connected: connection.gmail_connected === true,
  }
}

/**
 * Sign in to the mail server and, if it lets us in, store the connection.
 * A wrong password or server name comes back as the error to show.
 */
export async function connectWorkspaceMailbox(
  workspaceId: string,
  settings: WorkspaceMailboxSettings,
): Promise<{ from_email: string | null }> {
  const data = await invoke<{ connection?: { from_email?: unknown } }>(
    {
      action: 'connect',
      workspace_id: workspaceId,
      host: settings.host,
      username: settings.username,
      password: settings.password,
      from_email: settings.fromEmail,
    },
    'The mailbox could not be connected.',
  )
  const email = data.connection?.from_email
  return { from_email: typeof email === 'string' ? email : null }
}

/** Send the owner one email from the connected mailbox, to that mailbox. */
export async function sendWorkspaceMailboxTest(workspaceId: string): Promise<WorkspaceMailboxTest> {
  const data = await invoke<{ test?: { status?: unknown; reason?: unknown } }>(
    { action: 'test', workspace_id: workspaceId },
    'The test email could not be sent.',
  )
  const status = data.test?.status
  return {
    status: status === 'sent' || status === 'unknown' || status === 'not_connected' ? status : 'failed',
    reason: mailboxError(data.test?.reason),
  }
}

export async function disconnectWorkspaceMailbox(workspaceId: string): Promise<void> {
  await invoke<unknown>(
    { action: 'disconnect', workspace_id: workspaceId },
    'The mailbox could not be disconnected.',
  )
}
