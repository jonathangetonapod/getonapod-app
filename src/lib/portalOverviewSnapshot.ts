// The last overview this tab loaded, so a reload or a return visit draws the
// portal at once and refreshes it in the background instead of waiting on a
// slow aggregate request behind a skeleton.
//
// Tab-scoped (sessionStorage, like the portal session itself), keyed to one
// client, dropped after 30 minutes and cleared with the session on logout.

import type { PortalExperienceOverview } from '@/services/clientPortal'

export const PORTAL_OVERVIEW_SNAPSHOT_KEY = 'client_portal_overview'
const MAX_AGE_MS = 30 * 60_000

interface Snapshot {
  clientId: string
  savedAt: number
  data: PortalExperienceOverview
}

const storage = (): Storage | null => {
  try {
    return typeof window === 'undefined' ? null : window.sessionStorage
  } catch {
    return null
  }
}

export function readOverviewSnapshot(clientId: string | undefined, now = Date.now()): { data: PortalExperienceOverview; savedAt: number } | null {
  if (!clientId) return null
  try {
    const raw = storage()?.getItem(PORTAL_OVERVIEW_SNAPSHOT_KEY)
    if (!raw) return null
    const snapshot = JSON.parse(raw) as Snapshot
    if (snapshot?.clientId !== clientId || typeof snapshot.savedAt !== 'number' || !snapshot.data) return null
    if (now - snapshot.savedAt > MAX_AGE_MS || snapshot.savedAt > now) return null
    return { data: snapshot.data, savedAt: snapshot.savedAt }
  } catch {
    return null
  }
}

export function writeOverviewSnapshot(clientId: string, data: PortalExperienceOverview, savedAt = Date.now()): void {
  try {
    storage()?.setItem(PORTAL_OVERVIEW_SNAPSHOT_KEY, JSON.stringify({ clientId, savedAt, data } satisfies Snapshot))
  } catch {
    // Full or blocked storage only costs the head start.
  }
}

export function clearOverviewSnapshot(): void {
  try {
    storage()?.removeItem(PORTAL_OVERVIEW_SNAPSHOT_KEY)
  } catch {
    // Nothing to clear.
  }
}
