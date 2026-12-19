import { beforeEach, describe, expect, it, vi } from 'vitest'

import {
  completeWorkspaceGmailConnection,
  disconnectWorkspaceGmail,
  getWorkspaceGmailConnection,
  startWorkspaceGmailConnection,
} from './workspaceGmail'
import { supabase } from '@/lib/supabase'

vi.mock('@/lib/supabase', () => ({
  supabase: { functions: { invoke: vi.fn() } },
}))

const invoke = vi.mocked(supabase.functions.invoke)
const workspaceId = '11111111-1111-4111-8111-111111111111'

describe('workspaceGmail', () => {
  beforeEach(() => vi.clearAllMocks())

  it('reads the connection and keeps only the fields it knows', async () => {
    invoke.mockResolvedValue({
      data: {
        connection: {
          available: true,
          can_manage: true,
          connect_origin: 'https://getonapod.com',
          connected: true,
          status: 'connected',
          google_email: 'owner@agency.com',
          connected_at: '2026-12-19T10:00:00Z',
          last_error: 'something-new',
          last_error_at: null,
          refresh_token: 'must never be surfaced',
        },
      },
      error: null,
    })
    await expect(getWorkspaceGmailConnection(workspaceId)).resolves.toEqual({
      available: true,
      can_manage: true,
      connect_origin: 'https://getonapod.com',
      connected: true,
      status: 'connected',
      google_email: 'owner@agency.com',
      connected_at: '2026-12-19T10:00:00Z',
      last_error: null,
      last_error_at: null,
    })
    expect(invoke).toHaveBeenCalledWith('workspace-gmail-connection', {
      body: { action: 'status', workspace_id: workspaceId },
    })
  })

  it('treats an empty answer as not connected and not manageable', async () => {
    invoke.mockResolvedValue({ data: {}, error: null })
    await expect(getWorkspaceGmailConnection(workspaceId)).resolves.toMatchObject({
      available: false, can_manage: false, connected: false, status: null, google_email: null,
    })
  })

  it('returns the consent page only when it is Google\'s', async () => {
    invoke.mockResolvedValue({
      data: { authorization_url: 'https://accounts.google.com/o/oauth2/v2/auth?client_id=x&state=y' },
      error: null,
    })
    await expect(startWorkspaceGmailConnection(workspaceId))
      .resolves.toBe('https://accounts.google.com/o/oauth2/v2/auth?client_id=x&state=y')
    expect(invoke).toHaveBeenCalledWith('workspace-gmail-connection', {
      body: { action: 'start', workspace_id: workspaceId },
    })

    invoke.mockResolvedValue({ data: { authorization_url: 'https://accounts.google.com.evil.test/o/oauth2/' }, error: null })
    await expect(startWorkspaceGmailConnection(workspaceId)).rejects.toThrow('Connecting Gmail could not be started.')
  })

  it('hands the code and state to the server', async () => {
    invoke.mockResolvedValue({ data: { connection: { google_email: 'owner@agency.com' } }, error: null })
    await expect(completeWorkspaceGmailConnection(workspaceId, 'the-code', 'the-state'))
      .resolves.toEqual({ google_email: 'owner@agency.com' })
    expect(invoke).toHaveBeenCalledWith('workspace-gmail-connection', {
      body: { action: 'complete', workspace_id: workspaceId, code: 'the-code', state: 'the-state' },
    })
  })

  it('reports whether Google confirmed the revocation', async () => {
    invoke.mockResolvedValue({ data: { success: true, revoked: true }, error: null })
    await expect(disconnectWorkspaceGmail(workspaceId)).resolves.toEqual({ revoked: true })
    expect(invoke).toHaveBeenCalledWith('workspace-gmail-connection', {
      body: { action: 'disconnect', workspace_id: workspaceId },
    })
    invoke.mockResolvedValue({ data: { success: true }, error: null })
    await expect(disconnectWorkspaceGmail(workspaceId)).resolves.toEqual({ revoked: false })
  })

  it('surfaces the server\'s reason when a call is refused', async () => {
    invoke.mockResolvedValue({ data: null, error: new Error('Only the workspace owner can connect or disconnect Gmail') })
    await expect(disconnectWorkspaceGmail(workspaceId)).rejects.toThrow()
  })
})
