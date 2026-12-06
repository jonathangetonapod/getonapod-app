import { createWorkspaceClientPortalPreview } from '@/services/clients'

/**
 * Opens a client's portal, as the client sees it, in a new tab.
 *
 * Call it straight from the click handler: the tab is opened before the
 * request, because a window opened after an await is a popup the browser
 * blocks. It is pointed at the preview once the server has minted the
 * (audited, one-hour) session, and closed if that fails. A portal that was
 * off is switched on by the server first.
 *
 * Resolves false when the browser refused every window; throws the server's
 * refusal otherwise.
 */
export async function openClientPortalPreview(workspaceId: string, clientId: string): Promise<boolean> {
  const previewWindow = window.open('', '_blank')
  try {
    const preview = await createWorkspaceClientPortalPreview(workspaceId, clientId)
    // UTF-8-safe base64: btoa alone throws on any character outside Latin-1
    // (accented, CJK, emoji), so a client named e.g. "Nguyễn" broke the
    // whole preview. Encode the bytes, not the code units.
    const clientPayload = btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(preview.client))))
    const hash = `#session=${encodeURIComponent(preview.session_token)}&expires=${encodeURIComponent(preview.expires_at)}&client=${encodeURIComponent(clientPayload)}`
    const previewUrl = new URL(`/portal/preview${hash}`, window.location.origin).toString()
    if (previewWindow && !previewWindow.closed) {
      previewWindow.opener = null
      previewWindow.location.href = previewUrl
      return true
    }
    return Boolean(window.open(previewUrl, '_blank', 'noopener'))
  } catch (error) {
    previewWindow?.close()
    throw error
  }
}

export const PORTAL_POPUP_BLOCKED_MESSAGE = 'Your browser blocked the preview window. Allow pop-ups for this site and try again.'
