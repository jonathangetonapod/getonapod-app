import { supabase } from '@/lib/supabase'
import { toFunctionError } from '@/lib/functionErrors'

export type WorkspaceGmailStatus = 'connected' | 'reconnect_needed'
export type WorkspaceGmailError = 'token_refused' | 'gmail_unauthorized' | 'gmail_refused'

export interface WorkspaceGmailConnection {
  /** False until the platform has set up its Google sign-in. */
  available: boolean
  /** Only the workspace owner connects or disconnects. */
  can_manage: boolean
  /** The origin Google returns the browser to; connecting starts from there. */
  connect_origin: string | null
  connected: boolean
  status: WorkspaceGmailStatus | null
  google_email: string | null
  connected_at: string | null
  last_error: WorkspaceGmailError | null
  last_error_at: string | null
  /** When an email was last confirmed sent from this mailbox. Null until one has been. */
  last_sent_at: string | null
  /** The reply address set in Email & booking, when there is one. */
  reply_to: string | null
  /** False while Google still shows its "unverified app" notice on the way through. */
  google_verified: boolean
}

export interface WorkspaceGmailTest {
  status: 'sent' | 'failed' | 'skipped' | 'unknown' | 'not_connected'
  /** Which mailbox actually sent it. Only 'workspace_gmail' proves the connection. */
  sent_via: 'workspace_gmail' | 'platform' | null
}

export const workspaceGmailQueryKey = (workspaceId: string) => ['workspace-gmail-connection', workspaceId] as const

const GOOGLE_CONSENT_PREFIX = 'https://accounts.google.com/o/oauth2/'

async function invoke<T>(body: Record<string, unknown>, fallback: string): Promise<T> {
  const { data, error } = await supabase.functions.invoke('workspace-gmail-connection', { body })
  if (error) throw await toFunctionError(error, fallback)
  return data as T
}

export async function getWorkspaceGmailConnection(workspaceId: string): Promise<WorkspaceGmailConnection> {
  const data = await invoke<{ connection?: Partial<WorkspaceGmailConnection> }>(
    { action: 'status', workspace_id: workspaceId },
    'The Gmail connection could not be loaded.',
  )
  const connection = data.connection ?? {}
  return {
    available: connection.available === true,
    can_manage: connection.can_manage === true,
    connect_origin: typeof connection.connect_origin === 'string' ? connection.connect_origin : null,
    connected: connection.connected === true,
    status: connection.status === 'connected' || connection.status === 'reconnect_needed' ? connection.status : null,
    google_email: typeof connection.google_email === 'string' ? connection.google_email : null,
    connected_at: typeof connection.connected_at === 'string' ? connection.connected_at : null,
    last_error: connection.last_error === 'token_refused' || connection.last_error === 'gmail_unauthorized' || connection.last_error === 'gmail_refused'
      ? connection.last_error
      : null,
    last_error_at: typeof connection.last_error_at === 'string' ? connection.last_error_at : null,
    last_sent_at: typeof connection.last_sent_at === 'string' ? connection.last_sent_at : null,
    reply_to: typeof connection.reply_to === 'string' ? connection.reply_to : null,
    google_verified: connection.google_verified === true,
  }
}

/** Send the owner one email from the connected mailbox, to that mailbox. */
export async function sendWorkspaceGmailTest(workspaceId: string): Promise<WorkspaceGmailTest> {
  const data = await invoke<{ test?: { status?: unknown; sent_via?: unknown } }>(
    { action: 'test', workspace_id: workspaceId },
    'The test email could not be sent.',
  )
  const status = data.test?.status
  const sentVia = data.test?.sent_via
  return {
    status: status === 'sent' || status === 'skipped' || status === 'unknown' || status === 'not_connected' ? status : 'failed',
    sent_via: sentVia === 'workspace_gmail' || sentVia === 'platform' ? sentVia : null,
  }
}

/** The Google consent page to send the browser to. */
export async function startWorkspaceGmailConnection(workspaceId: string): Promise<string> {
  const data = await invoke<{ authorization_url?: unknown }>(
    { action: 'start', workspace_id: workspaceId },
    'Connecting Gmail could not be started.',
  )
  const url = typeof data.authorization_url === 'string' ? data.authorization_url : ''
  // The browser is about to leave for this address, so it is checked rather
  // than trusted: only Google's own consent page.
  if (!url.startsWith(GOOGLE_CONSENT_PREFIX)) throw new Error('Connecting Gmail could not be started.')
  return url
}

/** Hand Google's one-time code to the server, which stores the connection. */
export async function completeWorkspaceGmailConnection(
  workspaceId: string,
  code: string,
  state: string,
): Promise<{ google_email: string | null }> {
  const data = await invoke<{ connection?: { google_email?: unknown } }>(
    { action: 'complete', workspace_id: workspaceId, code, state },
    'Gmail could not be connected.',
  )
  const email = data.connection?.google_email
  return { google_email: typeof email === 'string' ? email : null }
}

export async function disconnectWorkspaceGmail(workspaceId: string): Promise<{ revoked: boolean }> {
  const data = await invoke<{ revoked?: unknown }>(
    { action: 'disconnect', workspace_id: workspaceId },
    'Gmail could not be disconnected.',
  )
  return { revoked: data.revoked === true }
}
