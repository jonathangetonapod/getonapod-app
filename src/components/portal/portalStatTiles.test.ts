import { describe, expect, it } from 'vitest'

import { dashboardStatTiles, replyRate, statGridClasses } from '@/components/portal/portalStatTiles'
import type { PortalJourneyCounts } from '@/lib/portalJourney'

const none: PortalJourneyCounts = {
  preparing: 0, queued: 0, emailed: 0, replied: 0, inOutreach: 0,
  conversations: 0, planned: 0, booked: 0, recorded: 0, secured: 0, live: 0,
}

describe('dashboard stat tiles', () => {
  it('hides every tile whose value is zero', () => {
    expect(dashboardStatTiles(none)).toEqual([])
    expect(dashboardStatTiles({ ...none, emailed: 40, replied: 5 }).map((tile) => tile.key)).toEqual(['replied', 'emailed'])
  })

  it('puts the best outcome first', () => {
    expect(dashboardStatTiles({ ...none, live: 1, secured: 3, planned: 2, replied: 9, emailed: 80 }).map((tile) => tile.label))
      .toEqual(['Episodes live', 'Shows secured', 'Recordings planned', 'Replies', 'Hosts contacted'])
  })

  it('adds the reply rate to the replies tile, rounded to a whole percent', () => {
    const replies = dashboardStatTiles({ ...none, emailed: 181, replied: 22 }).find((tile) => tile.key === 'replied')
    expect(replies?.hint).toBe('12% reply rate')
    expect(replyRate({ emailed: 3, replied: 1 })).toBe(33)
  })

  it('does not divide by zero when nothing has been emailed', () => {
    expect(replyRate({ emailed: 0, replied: 0 })).toBeNull()
    expect(replyRate({ emailed: 0, replied: 2 })).toBeNull()
    expect(dashboardStatTiles({ ...none, replied: 2 })[0].hint).toBeUndefined()
  })

  it('never reports a reply rate above 100%', () => {
    expect(replyRate({ emailed: 2, replied: 5 })).toBe(100)
  })

  it('lays out one to five tiles with no hole', () => {
    // Two-wide on a phone: an odd count lets the first tile span the row.
    expect(statGridClasses(3).item(0)).toContain('col-span-2')
    expect(statGridClasses(5).item(0)).toContain('col-span-2')
    expect(statGridClasses(4).item(0)).toBe('')
    expect(statGridClasses(1).grid).toContain('grid-cols-1')
  })
})
