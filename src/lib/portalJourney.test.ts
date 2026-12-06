import { describe, expect, it } from 'vitest'

import {
  PORTAL_SHOW_STAGES,
  bookingStage,
  outreachStageCounts,
  portalJourney,
  portalJourneyStatus,
  portalJourneySteps,
  portalShowRows,
  type PortalJourneyCounts,
} from '@/lib/portalJourney'
import type { PortalExperienceBooking, PortalOutreachTarget } from '@/services/clientPortal'

const NOW = new Date('2026-12-06T12:00:00')

const target = (stage: PortalOutreachTarget['stage'], id: string): PortalOutreachTarget => ({
  id,
  podcast_name: `Show ${id}`,
  podcast_image_url: null,
  stage,
  first_message_at: null,
  last_activity_at: null,
  opens: 0,
  replies: 0,
})

const booking = (status: string, id: string, dates: Partial<PortalExperienceBooking> = {}) => ({
  id,
  status,
  podcast_name: `Booking ${id}`,
  podcast_image_url: null,
  recording_date: null,
  scheduled_date: null,
  publish_date: null,
  ...dates,
} as unknown as PortalExperienceBooking)

/*
 * The live account that showed the bug: two recordings with dates still
 * marked "talking to the host", two more conversations, and 184 shows in
 * outreach. It read "Shows secured: 0", "Hosts emailed 181", "All 184" and a
 * pipeline that summed to 188.
 */
const margaret = {
  outreach_pipeline: { preparing: 0, queued: 0, contacted: 161, replied: 20, completed: 3 },
  outreach_targets: [target('contacted', 'a'), target('replied', 'b')],
  bookings: [
    booking('conversation_started', 'lisa', { recording_date: '2026-12-17' }),
    booking('in_progress', 'heart', { scheduled_date: '2027-02-04' }),
    booking('conversation_started', 'c1'),
    booking('in_progress', 'c2'),
    booking('cancelled', 'gone', { recording_date: '2026-12-20' }),
  ],
}

describe('booking stage', () => {
  it('reads a conversation with a recording date as a planned recording', () => {
    expect(bookingStage(booking('conversation_started', '1', { recording_date: '2026-12-17' }), NOW)).toBe('planned')
    expect(bookingStage(booking('in_progress', '1', { scheduled_date: '2027-02-04' }), NOW)).toBe('planned')
    expect(bookingStage(booking('in_progress', '1'), NOW)).toBe('talking')
  })

  it('treats an episode dated ahead as recorded, not live, and drops cancellations', () => {
    expect(bookingStage(booking('published', '1', { publish_date: '2026-12-20' }), NOW)).toBe('recorded')
    expect(bookingStage(booking('published', '1', { publish_date: '2026-12-06' }), NOW)).toBe('published')
    expect(bookingStage(booking('published', '1'), NOW)).toBe('published')
    expect(bookingStage(booking('cancelled', '1'), NOW)).toBeNull()
  })
})

describe('portal journey counts', () => {
  it('prefers the server totals, which stay exact past the list cap', () => {
    const counts = outreachStageCounts({
      bookings: [],
      outreach_pipeline: { preparing: 3, queued: 250, contacted: 40 },
      outreach_targets: [target('queued', 'a')],
    })
    expect(counts).toEqual({ preparing: 3, queued: 250, contacted: 40, replied: 0, completed: 0 })
  })

  it('counts the list when an older response carries no totals', () => {
    const counts = outreachStageCounts({
      bookings: [],
      outreach_targets: [target('queued', 'a'), target('queued', 'b'), target('contacted', 'c')],
    })
    expect(counts).toEqual({ preparing: 0, queued: 2, contacted: 1, replied: 0, completed: 0 })
  })

  it('reads a malformed total as zero rather than passing it to the page', () => {
    const counts = outreachStageCounts({
      bookings: [],
      outreach_pipeline: { queued: -4, contacted: Number.NaN } as never,
    })
    expect(counts.queued).toBe(0)
    expect(counts.contacted).toBe(0)
  })

  // The server moves scheduled shows to sent on the rows themselves; moving
  // them again here put the counts and the list out of step.
  it('does not second-guess the server stages with the platform total', () => {
    expect(outreachStageCounts({
      bookings: [],
      outreach: { podcasts_contacted: 500 },
      outreach_pipeline: { queued: 3, contacted: 2 },
    } as never)).toEqual({ preparing: 0, queued: 3, contacted: 2, replied: 0, completed: 0 })
  })

  it('counts planned recordings as secured shows', () => {
    const { counts } = portalJourney(margaret, NOW)
    expect(counts.planned).toBe(2)
    expect(counts.conversations).toBe(2)
    expect(counts.secured).toBe(2)
  })

  it('sums every stage to one total, cancellations left out', () => {
    const journey = portalJourney(margaret, NOW)
    const sum = PORTAL_SHOW_STAGES.reduce((total, stage) => total + journey.stages[stage], 0)
    expect(sum).toBe(journey.total)
    expect(journey.total).toBe(188)
  })

  it('derives every headline number from the stages, so none can disagree', () => {
    const { stages, counts } = portalJourney(margaret, NOW)
    expect(counts.emailed).toBe(stages.contacted + stages.replied + stages.completed + stages.talking + counts.secured)
    expect(counts.emailed).toBe(188)
    expect(counts.replied).toBe(counts.emailed - stages.contacted)
    expect(counts.inOutreach).toBe(stages.queued + stages.contacted + stages.replied)
  })

  it('separates every placement stage', () => {
    const { counts } = portalJourney({
      outreach_pipeline: { preparing: 8, queued: 84, contacted: 15, replied: 2, completed: 1 },
      bookings: [
        booking('in_progress', '1'),
        booking('booked', '2'),
        booking('published', '3', { publish_date: '2026-11-01' }),
        booking('recorded', '4'),
        booking('cancelled', '5'),
      ],
    }, NOW)
    expect(counts).toEqual({
      preparing: 8,
      queued: 84,
      emailed: 22,
      replied: 7,
      inOutreach: 101,
      conversations: 1,
      planned: 0,
      booked: 1,
      recorded: 1,
      secured: 3,
      live: 1,
    })
  })
})

describe('portal show rows', () => {
  it('lists every show once, placements first, with the stage the counts use', () => {
    const rows = portalShowRows(margaret, NOW)
    expect(rows.map((row) => row.stage)).toEqual(['planned', 'planned', 'talking', 'talking', 'contacted', 'replied'])
    expect(rows.some((row) => row.name === 'Booking gone')).toBe(false)
  })
})

const none: PortalJourneyCounts = {
  preparing: 0, queued: 0, emailed: 0, replied: 0, inOutreach: 0,
  conversations: 0, planned: 0, booked: 0, recorded: 0, secured: 0, live: 0,
}

describe('portal journey status', () => {
  it('says nothing before any pitch exists', () => {
    expect(portalJourneyStatus(none)).toBeNull()
  })

  it('describes pitches being written', () => {
    expect(portalJourneyStatus({ ...none, preparing: 12 })?.headline).toBe('Your team is writing 12 pitches')
  })

  it('describes pitches that are written and waiting to send', () => {
    const status = portalJourneyStatus({ ...none, queued: 99, inOutreach: 99 })
    expect(status?.headline).toBe('99 pitches written and scheduled to send')
  })

  it('reports hosts emailed and how many are still scheduled', () => {
    const status = portalJourneyStatus({ ...none, queued: 84, emailed: 15, inOutreach: 99 })
    expect(status?.headline).toBe('Your pitch has reached 15 hosts')
    expect(status?.detail).toContain('84 more pitches are scheduled')
  })

  it('uses the singular for one of anything', () => {
    expect(portalJourneyStatus({ ...none, emailed: 1, queued: 1, inOutreach: 2 })).toEqual({
      headline: 'Your pitch has reached 1 host',
      detail: '1 more pitch is scheduled and goes out on a coming sending day. Hosts who do not answer get a follow-up.',
    })
    expect(portalJourneyStatus({ ...none, emailed: 1, replied: 1, inOutreach: 1 })?.headline).toBe('1 host has replied')
  })

  it('leads with replies once a host writes back', () => {
    expect(portalJourneyStatus({ ...none, emailed: 20, replied: 3, inOutreach: 20 })?.headline).toBe('3 hosts have replied')
  })

  it('leads with planned recordings, then conversations', () => {
    const status = portalJourneyStatus(portalJourney(margaret, NOW).counts)
    expect(status?.headline).toBe('2 recordings planned, 2 more hosts in conversation')
  })

  it('puts the best news first', () => {
    const status = portalJourneyStatus({ ...none, emailed: 20, replied: 8, inOutreach: 20, conversations: 2, planned: 1, booked: 2, live: 1, secured: 4 })
    expect(status?.headline).toBe('1 episode live, 2 shows booked, 1 recording planned, 2 more hosts in conversation')
    expect(status?.detail).toBe('Outreach continues for 20 more shows.')
  })

  it('names conversations when nothing is confirmed yet', () => {
    expect(portalJourneyStatus({ ...none, conversations: 1 })?.headline).toBe('Your team is talking to 1 host')
  })
})

describe('portal journey steps', () => {
  const reached = (steps: ReturnType<typeof portalJourneySteps>) => steps.filter((step) => step.reached).map((step) => step.label)

  it('marks how far outreach has got', () => {
    expect(reached(portalJourneySteps({ ...none, queued: 84, emailed: 15, inOutreach: 99 }, 108)))
      .toEqual(['Shortlist', 'Pitches', 'Emailed'])
  })

  it('marks nothing before the shortlist is picked', () => {
    expect(reached(portalJourneySteps(none, 0))).toEqual([])
  })

  it('reaches "Recording planned" for a planned recording', () => {
    expect(reached(portalJourneySteps(portalJourney(margaret, NOW).counts, 0)))
      .toEqual(['Shortlist', 'Pitches', 'Emailed', 'Host replies', 'Recording planned'])
  })
})
