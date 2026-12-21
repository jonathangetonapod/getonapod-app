import { beforeEach, describe, expect, it, vi } from 'vitest'

import {
  connectWorkspaceMailbox,
  disconnectWorkspaceMailbox,
  getWorkspaceMailboxConnection,
  sendWorkspaceMailboxTest,
} from './workspaceMailbox'
import { supabase } from '@/lib/supabase'

vi.mock('@/lib/supabase', () => ({
  supabase: { functions: { invoke: vi.fn() } },
}))

const invoke = vi.mocked(supabase.functions.invoke)
const workspaceId = '11111111-1111-4111-8111-111111111111'

describe('workspaceMailbox', () => {
  beforeEach(() => vi.clearAllMocks())

  it('reads the connection and keeps only the fields it knows', async () => {
    invoke.mockResolvedValue({
      data: {
        connection: {
          can_manage: true,
          connected: true,
          status: 'connected',
          host: 'mail.agency.com',
          username: 'miri@agency.com',
          from_email: 'miri@agency.com',
          connected_at: '2026-12-21T10:00:00Z',
          last_error: 'something-new',
          last_error_at: null,
          last_sent_at: '2026-12-21T11:00:00Z',
          reply_to: 'hello@agency.com',
          gmail_connected: 'yes',
          password: 'must never be surfaced',
        },
      },
      error: null,
    } as never)

    await expect(getWorkspaceMailboxConnection(workspaceId)).resolves.toEqual({
      can_manage: true,
      connected: true,
      status: 'connected',
      host: 'mail.agency.com',
      username: 'miri@agency.com',
      from_email: 'miri@agency.com',
      connected_at: '2026-12-21T10:00:00Z',
      last_error: null,
      last_error_at: null,
      last_sent_at: '2026-12-21T11:00:00Z',
      reply_to: 'hello@agency.com',
      gmail_connected: false,
    })
    expect(invoke).toHaveBeenCalledWith('workspace-smtp-connection', {
      body: { action: 'status', workspace_id: workspaceId },
    })
  })

  it('reads an empty reply as no connection', async () => {
    invoke.mockResolvedValue({ data: {}, error: null } as never)
    await expect(getWorkspaceMailboxConnection(workspaceId)).resolves.toMatchObject({
      can_manage: false, connected: false, status: null, from_email: null, gmail_connected: false,
    })
  })

  it('sends the server, sign-in and address to connect', async () => {
    invoke.mockResolvedValue({ data: { connection: { from_email: 'miri@agency.com' } }, error: null } as never)
    await expect(connectWorkspaceMailbox(workspaceId, {
      host: 'mail.agency.com', username: 'miri@agency.com', password: 'secret', fromEmail: 'miri@agency.com',
    })).resolves.toEqual({ from_email: 'miri@agency.com' })
    expect(invoke).toHaveBeenCalledWith('workspace-smtp-connection', {
      body: {
        action: 'connect',
        workspace_id: workspaceId,
        host: 'mail.agency.com',
        username: 'miri@agency.com',
        password: 'secret',
        from_email: 'miri@agency.com',
      },
    })
  })

  it('surfaces the reason the mail server refused', async () => {
    invoke.mockResolvedValue({
      data: null,
      error: { context: new Response(JSON.stringify({ error: 'The mail server did not accept that username and password.', code: 'SMTP_LOGIN_REFUSED' }), { status: 400 }) },
    } as never)
    await expect(connectWorkspaceMailbox(workspaceId, {
      host: 'mail.agency.com', username: 'miri@agency.com', password: 'wrong', fromEmail: 'miri@agency.com',
    })).rejects.toThrow('The mail server did not accept that username and password.')
  })

  it('reports a test and why it failed', async () => {
    invoke.mockResolvedValue({ data: { test: { status: 'failed', reason: 'smtp_refused' } }, error: null } as never)
    await expect(sendWorkspaceMailboxTest(workspaceId)).resolves.toEqual({ status: 'failed', reason: 'smtp_refused' })
    invoke.mockResolvedValue({ data: { test: { status: 'sent', reason: 'made-up' } }, error: null } as never)
    await expect(sendWorkspaceMailboxTest(workspaceId)).resolves.toEqual({ status: 'sent', reason: null })
    invoke.mockResolvedValue({ data: { test: { status: 'surprise' } }, error: null } as never)
    await expect(sendWorkspaceMailboxTest(workspaceId)).resolves.toEqual({ status: 'failed', reason: null })
    expect(invoke).toHaveBeenLastCalledWith('workspace-smtp-connection', {
      body: { action: 'test', workspace_id: workspaceId },
    })
  })

  it('disconnects the workspace named', async () => {
    invoke.mockResolvedValue({ data: { success: true, disconnected: true }, error: null } as never)
    await disconnectWorkspaceMailbox(workspaceId)
    expect(invoke).toHaveBeenCalledWith('workspace-smtp-connection', {
      body: { action: 'disconnect', workspace_id: workspaceId },
    })
  })
})
