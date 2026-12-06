import { isPortalPreview } from '@/components/portal/portalPreviewMarker'
import { useClientPortal } from '@/contexts/ClientPortalContext'

/**
 * True when someone from the team is looking at a client's portal: an admin
 * impersonating, or a workspace preview session. Actions render so the page
 * looks the way the client sees it, but they do nothing. The server refuses
 * writes from preview sessions as well; this keeps clicks from even trying.
 */
export function usePortalReadOnly(): boolean {
  const { client, isImpersonating } = useClientPortal()
  return Boolean(isImpersonating) || isPortalPreview(client?.id)
}
