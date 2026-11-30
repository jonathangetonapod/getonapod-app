import { beforeEach, describe, expect, it, vi } from 'vitest'

import { decideAgentConsent, getAgentConsentRequest, safeRedirectTarget } from './agentConnections'
import { supabase } from '@/lib/supabase'

vi.mock('@/lib/supabase', () => ({
  supabase: {
    auth: {
      oauth: {
        getAuthorizationDetails: vi.fn(),
        approveAuthorization: vi.fn(),
        denyAuthorization: vi.fn(),
      },
    },
  },
}))

const oauth = supabase.auth.oauth as unknown as {
  getAuthorizationDetails: ReturnType<typeof vi.fn>
  approveAuthorization: ReturnType<typeof vi.fn>
  denyAuthorization: ReturnType<typeof vi.fn>
}

describe('agentConnections', () => {
  beforeEach(() => vi.clearAllMocks())

  it('maps a pending request to the app name and hosts', async () => {
    oauth.getAuthorizationDetails.mockResolvedValue({
      data: {
        authorization_id: 'auth_1',
        client: { id: 'c', name: '  Grok ', uri: 'https://x.ai/about', logo_uri: '' },
        user: { id: 'u', email: 'dana@example.com' },
        scope: 'email',
        redirect_uri: 'https://grok.com/oauth/callback',
      },
      error: null,
    })
    await expect(getAgentConsentRequest('auth_1')).resolves.toEqual({
      continueTo: null,
      clientName: 'Grok',
      clientHost: 'x.ai',
      redirectHost: 'grok.com',
    })
    expect(oauth.getAuthorizationDetails).toHaveBeenCalledWith('auth_1')
  })

  it('returns where to continue when consent was already given', async () => {
    oauth.getAuthorizationDetails.mockResolvedValue({
      data: { redirect_url: 'https://claude.ai/api/mcp/auth_callback?code=x' },
      error: null,
    })
    const request = await getAgentConsentRequest('auth_1')
    expect(request.continueTo).toBe('https://claude.ai/api/mcp/auth_callback?code=x')
  })

  it('throws for an unknown or expired request', async () => {
    oauth.getAuthorizationDetails.mockResolvedValue({ data: null, error: new Error('not found') })
    await expect(getAgentConsentRequest('auth_1')).rejects.toThrow()
  })

  it('approves and denies without letting the SDK redirect', async () => {
    oauth.approveAuthorization.mockResolvedValue({ data: { redirect_url: 'https://grok.com/cb?code=1' }, error: null })
    oauth.denyAuthorization.mockResolvedValue({ data: { redirect_url: 'https://grok.com/cb?error=access_denied' }, error: null })
    await expect(decideAgentConsent('auth_1', 'approve')).resolves.toBe('https://grok.com/cb?code=1')
    await expect(decideAgentConsent('auth_1', 'deny')).resolves.toBe('https://grok.com/cb?error=access_denied')
    expect(oauth.approveAuthorization).toHaveBeenCalledWith('auth_1', { skipBrowserRedirect: true })
    expect(oauth.denyAuthorization).toHaveBeenCalledWith('auth_1', { skipBrowserRedirect: true })
  })

  it('refuses to continue to a script URL', async () => {
    oauth.approveAuthorization.mockResolvedValue({ data: { redirect_url: 'javascript:alert(1)' }, error: null })
    await expect(decideAgentConsent('auth_1', 'approve')).rejects.toThrow()
    expect(safeRedirectTarget('data:text/html,hi')).toBeNull()
    expect(safeRedirectTarget('cursor://anysphere.cursor-retrieval/oauth/callback?code=1')).not.toBeNull()
  })
})
