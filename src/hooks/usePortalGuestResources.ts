import { useQuery } from '@tanstack/react-query'

import { useAuth } from '@/contexts/AuthContext'
import { useClientPortal } from '@/contexts/ClientPortalContext'
import { getPortalGuestResources } from '@/services/guestResources'

/**
 * The guides this client can see, for the Resources page and for the prep
 * kit on a booked show. One query key, so both read the same list.
 */
export function usePortalGuestResources(options: { enabled?: boolean } = {}) {
  const { isPlatformAdmin } = useAuth()
  const { client, session, isImpersonating } = useClientPortal()
  const platformAdminImpersonation = isImpersonating && isPlatformAdmin
  const sessionIdentity = platformAdminImpersonation
    ? 'platform-admin-impersonation'
    : session
      ? `${session.client_id}:${session.expires_at}`
      : 'missing-session'

  const query = useQuery({
    queryKey: ['portal', client?.id || 'missing-client', 'guest-resources', sessionIdentity],
    queryFn: () => {
      if (!client) throw new Error('Portal client access is required.')
      if (session && session.client_id !== client.id) {
        throw new Error('Portal session does not match the requested client.')
      }
      return getPortalGuestResources({
        clientId: client.id,
        sessionToken: session?.session_token,
        platformAdminImpersonation,
      })
    },
    enabled: (options.enabled ?? true) && Boolean(client && (session || platformAdminImpersonation)),
    retry: false,
    gcTime: 0,
  })
  return { ...query, sessionIdentity }
}
