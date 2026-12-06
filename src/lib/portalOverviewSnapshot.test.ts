import { beforeEach, describe, expect, it } from 'vitest'

import {
  PORTAL_OVERVIEW_SNAPSHOT_KEY,
  clearOverviewSnapshot,
  readOverviewSnapshot,
  writeOverviewSnapshot,
} from '@/lib/portalOverviewSnapshot'
import type { PortalExperienceOverview } from '@/services/clientPortal'

const overview = { bookings: [], profile: { name: 'Taylor' } } as unknown as PortalExperienceOverview
const NOW = 1_800_000_000_000

describe('portal overview snapshot', () => {
  beforeEach(() => window.sessionStorage.clear())

  it('returns what was saved for the same client', () => {
    writeOverviewSnapshot('c1', overview, NOW)
    expect(readOverviewSnapshot('c1', NOW + 1_000)).toEqual({ data: overview, savedAt: NOW })
  })

  it("never hands one client another client's overview", () => {
    writeOverviewSnapshot('c1', overview, NOW)
    expect(readOverviewSnapshot('c2', NOW)).toBeNull()
    expect(readOverviewSnapshot(undefined, NOW)).toBeNull()
  })

  it('drops a snapshot older than 30 minutes, or dated in the future', () => {
    writeOverviewSnapshot('c1', overview, NOW)
    expect(readOverviewSnapshot('c1', NOW + 31 * 60_000)).toBeNull()
    expect(readOverviewSnapshot('c1', NOW - 60_000)).toBeNull()
  })

  it('treats unreadable storage as no snapshot', () => {
    window.sessionStorage.setItem(PORTAL_OVERVIEW_SNAPSHOT_KEY, '{not json')
    expect(readOverviewSnapshot('c1', NOW)).toBeNull()
  })

  it('clears', () => {
    writeOverviewSnapshot('c1', overview, NOW)
    clearOverviewSnapshot()
    expect(readOverviewSnapshot('c1', NOW)).toBeNull()
  })
})
