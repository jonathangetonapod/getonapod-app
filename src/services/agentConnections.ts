import { supabase } from '@/lib/supabase'

/**
 * Consent for AI apps (grok.com connectors, ChatGPT, Claude) that connect to
 * Get On A Pod's MCP server through the Supabase Auth OAuth 2.1 server.
 */

export interface AgentConsentRequest {
  /** Present when the person already approved this app: continue straight there. */
  continueTo: string | null
  clientName: string
  clientHost: string | null
  redirectHost: string | null
}

/** Only leave for a real web or app address, never a script URL. */
export function safeRedirectTarget(value: unknown): string | null {
  if (typeof value !== 'string' || !value) return null
  try {
    const url = new URL(value)
    if (['javascript:', 'data:', 'vbscript:', 'blob:', 'file:'].includes(url.protocol)) return null
    return url.toString()
  } catch {
    return null
  }
}

function hostOf(value: unknown): string | null {
  if (typeof value !== 'string' || !value) return null
  try {
    const url = new URL(value)
    return url.host || url.protocol.replace(/:$/u, '')
  } catch {
    return null
  }
}

/** Throws when the request is unknown, expired or already used. */
export async function getAgentConsentRequest(authorizationId: string): Promise<AgentConsentRequest> {
  const { data, error } = await supabase.auth.oauth.getAuthorizationDetails(authorizationId)
  if (error || !data) throw new Error('The connection request is no longer valid')

  if (!data.authorization_id && data.redirect_url) {
    const continueTo = safeRedirectTarget(data.redirect_url)
    if (!continueTo) throw new Error('The connection request is no longer valid')
    return { continueTo, clientName: '', clientHost: null, redirectHost: null }
  }

  // redirect_uri is returned by the API but missing from the SDK's type.
  const redirectUri = (data as { redirect_uri?: unknown }).redirect_uri
  return {
    continueTo: null,
    clientName: data.client?.name?.trim() || 'An unnamed app',
    clientHost: hostOf(data.client?.uri),
    redirectHost: hostOf(redirectUri),
  }
}

/** Records the decision and returns where to send the person next. */
export async function decideAgentConsent(
  authorizationId: string,
  decision: 'approve' | 'deny',
): Promise<string> {
  const options = { skipBrowserRedirect: true }
  const { data, error } = decision === 'approve'
    ? await supabase.auth.oauth.approveAuthorization(authorizationId, options)
    : await supabase.auth.oauth.denyAuthorization(authorizationId, options)
  const target = safeRedirectTarget(data?.redirect_url)
  if (error || !target) throw new Error('The decision could not be recorded')
  return target
}
