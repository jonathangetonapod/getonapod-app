import { describe, expect, it } from 'vitest'

import { portalNextSteps } from '@/lib/portalNextStep'
import type { PortalExperienceBooking, PortalExperienceOverview } from '@/services/clientPortal'

const NOW = new Date('2026-12-06T10:00:00')
const REVIEW = '/client/demo?from=portal'

const booking = (id: string, status: string, dates: Partial<PortalExperienceBooking> = {}) => ({
  id,
  status,
  podcast_name: `Show ${id}`,
  recording_date: null,
  scheduled_date: null,
  publish_date: null,
  episode_url: null,
  ...dates,
} as unknown as PortalExperienceBooking)

const overview = (bookings: PortalExperienceBooking[], awaiting = 0) => ({
  bookings,
  review: { dashboard_slug: 'demo', total_visible: 10, awaiting_count: awaiting, approved_count: 0, rejected_count: 0 },
} as Pick<PortalExperienceOverview, 'bookings' | 'review'>)

const kinds = (source: ReturnType<typeof overview>) => portalNextSteps(source, { reviewHref: REVIEW, now: NOW }).map((step) => step.kind)

describe('portal next step', () => {
  it('rule 1: asks to confirm a planned recording within 14 days', () => {
    const [step] = portalNextSteps(overview([booking('a', 'conversation_started', { recording_date: '2026-12-17' })]), { now: NOW })
    expect(step.kind).toBe('confirm_recording')
    expect(step.title).toBe('Confirm your recording time for Show a')
  })

  it('rule 2: asks to prep for a confirmed recording within 14 days', () => {
    const [step] = portalNextSteps(overview([booking('a', 'booked', { recording_date: '2026-12-10' })]), { now: NOW })
    expect(step.kind).toBe('prep_recording')
    expect(step.title).toMatch(/^Prep for Show a on /u)
    expect(step.booking?.id).toBe('a')
  })

  it('rule 3: asks to review new shortlist picks', () => {
    const [step] = portalNextSteps(overview([], 4), { reviewHref: REVIEW, now: NOW })
    expect(step).toMatchObject({ kind: 'review_shortlist', title: 'Review 4 new shows', href: REVIEW })
    expect(portalNextSteps(overview([], 1), { reviewHref: REVIEW, now: NOW })[0].title).toBe('Review 1 new show')
  })

  it('rule 4: points at an episode live in the last 7 days', () => {
    const [step] = portalNextSteps(overview([booking('a', 'published', { publish_date: '2026-12-01', episode_url: 'https://ep.example.com/1' })]), { now: NOW })
    expect(step).toMatchObject({ kind: 'episode_live', title: 'Your episode on Show a is live', href: 'https://ep.example.com/1' })
  })

  it('falls back to nothing when no rule applies', () => {
    expect(portalNextSteps(overview([
      booking('far', 'booked', { recording_date: '2027-01-30' }),
      booking('past', 'conversation_started', { recording_date: '2026-12-01' }),
      booking('old', 'published', { publish_date: '2026-11-20' }),
      booking('talk', 'in_progress'),
    ]), { reviewHref: REVIEW, now: NOW })).toEqual([])
    expect(portalNextSteps(null)).toEqual([])
  })

  it('needs a review link to offer the review step', () => {
    expect(portalNextSteps(overview([], 3), { now: NOW })).toEqual([])
  })

  it('orders every qualifying step by priority, soonest recording first', () => {
    expect(kinds(overview([
      booking('live', 'published', { publish_date: '2026-12-05' }),
      booking('prep', 'booked', { recording_date: '2026-12-08' }),
      booking('confirm-late', 'conversation_started', { recording_date: '2026-12-19' }),
      booking('confirm-soon', 'in_progress', { scheduled_date: '2026-12-09' }),
    ], 2))).toEqual(['confirm_recording', 'confirm_recording', 'prep_recording', 'review_shortlist', 'episode_live'])
    expect(portalNextSteps(overview([
      booking('confirm-late', 'conversation_started', { recording_date: '2026-12-19' }),
      booking('confirm-soon', 'in_progress', { scheduled_date: '2026-12-09' }),
    ]), { now: NOW }).map((step) => step.booking?.id)).toEqual(['confirm-soon', 'confirm-late'])
  })
})
