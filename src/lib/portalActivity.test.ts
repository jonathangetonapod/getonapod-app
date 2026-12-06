import { describe, expect, it } from 'vitest'

import { activityDateLabel, portalActivity } from '@/lib/portalActivity'
import type { PortalExperienceBooking, PortalOutreachTarget } from '@/services/clientPortal'

const NOW = new Date('2026-12-06T15:00:00')

const target = (id: string, stage: PortalOutreachTarget['stage'], sent: string | null, activity: string | null = null): PortalOutreachTarget => ({
  id, podcast_name: `Show ${id}`, podcast_image_url: null, stage, first_message_at: sent, last_activity_at: activity, opens: 0, replies: 0,
})

const booking = (id: string, status: string, dates: Partial<PortalExperienceBooking>) => ({
  id, status, podcast_name: `Booking ${id}`, recording_date: null, scheduled_date: null, publish_date: null, ...dates,
} as unknown as PortalExperienceBooking)

describe('portal activity', () => {
  it('groups pitches sent on the same day into one line', () => {
    const events = portalActivity({
      bookings: [],
      outreach_targets: [
        ...Array.from({ length: 12 }, (_, i) => target(`a${i}`, 'contacted', '2026-12-04T10:00:00')),
        target('solo', 'contacted', '2026-12-02T10:00:00'),
      ],
    }, { now: NOW })
    expect(events.map((event) => event.text)).toEqual(['Pitch sent to 12 new shows', 'Pitch sent to Show solo'])
  })

  it('names a single reply and counts several', () => {
    const events = portalActivity({
      bookings: [],
      outreach_targets: [
        target('r1', 'replied', '2026-11-20T10:00:00', '2026-12-05T09:00:00'),
        target('r2', 'replied', '2026-11-20T10:00:00', '2026-12-03T09:00:00'),
        target('r3', 'replied', '2026-11-20T10:00:00', '2026-12-03T11:00:00'),
      ],
    }, { now: NOW })
    expect(events.slice(0, 2).map((event) => event.text)).toEqual(['Show r1 replied', '2 hosts replied'])
  })

  it('includes recordings and live episodes, newest first, at most five', () => {
    const events = portalActivity({
      outreach_targets: Array.from({ length: 6 }, (_, i) => target(`t${i}`, 'contacted', `2026-11-0${i + 1}T10:00:00`)),
      bookings: [
        booking('live', 'published', { recording_date: '2026-11-25', publish_date: '2026-12-04' }),
        booking('future', 'booked', { recording_date: '2026-12-20' }),
      ],
    }, { now: NOW })
    expect(events).toHaveLength(5)
    expect(events.slice(0, 2).map((event) => event.text)).toEqual(['Your episode on Booking live went live', 'You recorded with Booking live'])
    expect(events.some((event) => event.text.includes('Booking future'))).toBe(false)
  })

  it('is empty with nothing dated', () => {
    expect(portalActivity({ bookings: [], outreach_targets: [target('q', 'queued', null)] }, { now: NOW })).toEqual([])
  })
})

describe('activity date label', () => {
  it('reads relative under a week and absolute after', () => {
    expect(activityDateLabel(new Date('2026-12-06T08:00:00'), NOW)).toBe('Today')
    expect(activityDateLabel(new Date('2026-12-05T23:00:00'), NOW)).toBe('Yesterday')
    expect(activityDateLabel(new Date('2026-12-04T08:00:00'), NOW)).toBe('2 days ago')
    expect(activityDateLabel(new Date('2026-11-29T08:00:00'), NOW)).not.toMatch(/ago/u)
    expect(activityDateLabel(new Date('2025-11-29T08:00:00'), NOW)).toMatch(/2025/u)
  })
})
