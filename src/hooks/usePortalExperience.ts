import { useEffect } from 'react'
import { useQuery } from '@tanstack/react-query'

import { useClientPortal } from '@/contexts/ClientPortalContext'
import { isPortalAuthError } from '@/lib/portalAuthError'
import { readOverviewSnapshot, writeOverviewSnapshot } from '@/lib/portalOverviewSnapshot'
import { getPortalExperience } from '@/services/clientPortal'

/** A data error that means the portal session is no longer valid. */
export { isPortalAuthError } from '@/lib/portalAuthError'

/**
 * Shared portal overview query — dashboard, calendar, outreach, and add-ons
 * all read the same cached payload.
 */
export function usePortalExperience() {
  const { client, logout } = useClientPortal()
  // The last overview this tab saw draws the page at once; dated when it was
  // saved, so it is stale on arrival and refreshed straight away.
  const snapshot = readOverviewSnapshot(client?.id)
  const query = useQuery({
    queryKey: ['portal-experience', client?.id],
    queryFn: () => getPortalExperience(client!.id),
    enabled: Boolean(client?.id),
    retry: 1,
    staleTime: 60_000,
    initialData: snapshot?.data,
    initialDataUpdatedAt: snapshot?.savedAt,
  })
  useEffect(() => {
    // Only fresh server data is saved, never the snapshot echoed back.
    if (client?.id && query.data && query.isFetchedAfterMount) {
      writeOverviewSnapshot(client.id, query.data, query.dataUpdatedAt)
    }
  }, [client?.id, query.data, query.dataUpdatedAt, query.isFetchedAfterMount])
  // A rejected token was never converted into a re-login — only the context's
  // own expiry timer logged anyone out, so a skewed device clock or a frozen
  // mobile tab left the client stuck on a "Try again" that 401s forever. Turn
  // a server-side session rejection into a real logout, which redirects to the
  // portal login.
  useEffect(() => {
    if (isPortalAuthError(query.error)) void logout()
  }, [query.error, logout])
  return query
}
