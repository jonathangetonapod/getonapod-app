// Where a client's podcast tour stands, as one set of numbers.
//
// Every show the team is working on for a client sits at exactly one stage,
// from "pitch being written" to "live". Every count a client reads, on every
// portal page, is a sum over those stages, so the tiles, the tracker, the
// filter chips and the sentence telling them what happens next cannot
// disagree: they are the same count. Before this, the dashboard, the outreach
// tiles, the pipeline and the activity list each counted their own way and a
// live account showed 181, 184 and 188 for the same shows.

import { plural } from '@/lib/plural'
import type { PortalExperienceBooking, PortalExperienceOverview, PortalOutreachTarget } from '@/services/clientPortal'

type OutreachStage = PortalOutreachTarget['stage']

/** Where a placement (a show past the pitch) has got to, in the client's terms. */
export type PortalBookingStage = 'talking' | 'planned' | 'booked' | 'recorded' | 'published'
export type PortalShowStage = OutreachStage | PortalBookingStage

/** The road, in order. Every show is at exactly one of these. */
export const PORTAL_SHOW_STAGES: PortalShowStage[] = [
  'preparing', 'queued', 'contacted', 'replied', 'completed',
  'talking', 'planned', 'booked', 'recorded', 'published',
]

const OUTREACH_STAGES: OutreachStage[] = ['preparing', 'queued', 'contacted', 'replied', 'completed']
const SECURED_STAGES: PortalShowStage[] = ['planned', 'booked', 'recorded', 'published']
const REPLIED_STAGES: PortalShowStage[] = ['replied', 'completed', 'talking', ...SECURED_STAGES]
const CONTACTED_STAGES: PortalShowStage[] = ['contacted', ...REPLIED_STAGES]

export interface PortalJourneyCounts {
  /** Shows whose pitch is still being written. */
  preparing: number
  /** Pitch written and scheduled, not emailed yet. */
  queued: number
  /** Hosts contacted: every show from "pitch sent" on, booked shows included. */
  emailed: number
  /** Hosts who wrote back: every show from "host replied" on. */
  replied: number
  /** Shows still in outreach: scheduled, sent or replied, not yet a placement. */
  inOutreach: number
  /** Placements where the host and the team are still talking, no date yet. */
  conversations: number
  /** Placements with a recording date that is not yet confirmed. */
  planned: number
  booked: number
  /** Recorded, including episodes whose go-live date is still ahead. */
  recorded: number
  /** Recording planned, booked, recorded or live. */
  secured: number
  live: number
}

export interface PortalJourneyStatus {
  headline: string
  detail: string
}

export interface PortalJourney {
  stages: Record<PortalShowStage, number>
  /** Every show at any stage. The stage counts always sum to this. */
  total: number
  counts: PortalJourneyCounts
}

type JourneySource = Pick<PortalExperienceOverview, 'bookings' | 'outreach_pipeline' | 'outreach_targets'>

const isoDay = (value: string | null | undefined): string | null =>
  value && /^\d{4}-\d{2}-\d{2}/u.test(value) ? value.slice(0, 10) : null

const localIsoDay = (now: Date) =>
  `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`

/**
 * The stage of one placement, or null when it is cancelled and no longer part
 * of the tour.
 *
 * A conversation that already has a recording date is a planned recording.
 * Counted as "talking to the host", a client with two recordings on the
 * calendar read "Shows secured: 0" and a tracker saying the booking was still
 * to come. A published row whose date is still ahead has not aired, so it
 * counts as recorded until the day arrives.
 */
export function bookingStage(
  booking: Pick<PortalExperienceBooking, 'status' | 'recording_date' | 'scheduled_date' | 'publish_date'>,
  now: Date = new Date(),
): PortalBookingStage | null {
  switch (booking.status) {
    case 'cancelled':
      return null
    case 'published': {
      const day = isoDay(booking.publish_date)
      return day && day > localIsoDay(now) ? 'recorded' : 'published'
    }
    case 'recorded':
      return 'recorded'
    case 'booked':
      return 'booked'
    default:
      return isoDay(booking.recording_date) || isoDay(booking.scheduled_date) ? 'planned' : 'talking'
  }
}

/**
 * Shows at each outreach stage. The server's totals when it sends them (exact
 * past the list's cap, and already moved forward to the sending platform's
 * newer count); the list otherwise, which is all an older response carries.
 */
export function outreachStageCounts(overview: JourneySource | null | undefined): Record<OutreachStage, number> {
  const counts = { preparing: 0, queued: 0, contacted: 0, replied: 0, completed: 0 }
  if (!overview) return counts
  if (overview.outreach_pipeline) {
    for (const stage of OUTREACH_STAGES) {
      const value = overview.outreach_pipeline[stage]
      counts[stage] = typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.floor(value) : 0
    }
  } else {
    for (const target of overview.outreach_targets ?? []) {
      if (target.stage in counts) counts[target.stage] += 1
    }
  }
  return counts
}

export function portalJourney(overview: JourneySource | null | undefined, now: Date = new Date()): PortalJourney {
  const stages = Object.fromEntries(PORTAL_SHOW_STAGES.map((stage) => [stage, 0])) as Record<PortalShowStage, number>
  Object.assign(stages, outreachStageCounts(overview))
  for (const booking of overview?.bookings ?? []) {
    const stage = bookingStage(booking, now)
    if (stage) stages[stage] += 1
  }
  const sum = (list: PortalShowStage[]) => list.reduce((total, stage) => total + stages[stage], 0)
  return {
    stages,
    total: sum(PORTAL_SHOW_STAGES),
    counts: {
      preparing: stages.preparing,
      queued: stages.queued,
      emailed: sum(CONTACTED_STAGES),
      replied: sum(REPLIED_STAGES),
      inOutreach: stages.queued + stages.contacted + stages.replied,
      conversations: stages.talking,
      planned: stages.planned,
      booked: stages.booked,
      recorded: stages.recorded,
      secured: sum(SECURED_STAGES),
      live: stages.published,
    },
  }
}

export function portalJourneyCounts(overview: JourneySource | null | undefined, now: Date = new Date()): PortalJourneyCounts {
  return portalJourney(overview, now).counts
}

/**
 * What is happening now and what comes next, best news first. Null before any
 * pitch exists: the shortlist cards own that stretch. States what is true and
 * what follows, never when a host will say yes.
 */
export function portalJourneyStatus(counts: PortalJourneyCounts): PortalJourneyStatus | null {
  const wins = [
    counts.live > 0 ? `${plural(counts.live, 'episode')} live` : null,
    counts.recorded > 0 ? `${plural(counts.recorded, 'episode')} recorded` : null,
    counts.booked > 0 ? `${plural(counts.booked, 'show')} booked` : null,
    counts.planned > 0 ? `${plural(counts.planned, 'recording')} planned` : null,
  ].filter(Boolean)
  if (wins.length > 0 || counts.conversations > 0) {
    const working = counts.inOutreach > 0
      ? `Outreach continues for ${plural(counts.inOutreach, 'more show')}.`
      : 'New conversations appear here as hosts reply.'
    if (wins.length > 0) {
      const talking = counts.conversations > 0 ? `${plural(counts.conversations, 'more host')} in conversation` : null
      return { headline: [...wins, talking].filter(Boolean).join(', '), detail: working }
    }
    return {
      headline: `Your team is talking to ${plural(counts.conversations, 'host')}`,
      detail: `They are working out fit and a recording date. ${working}`,
    }
  }
  if (counts.replied > 0) {
    return {
      headline: `${plural(counts.replied, 'host')} ${counts.replied === 1 ? 'has' : 'have'} replied`,
      detail: 'Your team is following up with each one. A show moves to your dashboard once a conversation about a date begins.',
    }
  }
  if (counts.emailed > 0) {
    return {
      headline: `Your pitch has reached ${plural(counts.emailed, 'host')}`,
      detail: counts.queued > 0
        ? `${plural(counts.queued, 'more pitch', 'more pitches')} ${counts.queued === 1 ? 'is scheduled and goes out on a coming sending day' : 'are scheduled and go out a few each sending day'}. Hosts who do not answer get a follow-up.`
        : 'Hosts who do not answer get a follow-up. Replies appear here as they come in.',
    }
  }
  if (counts.queued > 0) {
    return {
      headline: `${plural(counts.queued, 'pitch', 'pitches')} written and scheduled to send`,
      detail: counts.queued === 1
        ? 'It goes out on a coming sending day.'
        : 'They go out a few each sending day, and each one is written for that show.',
    }
  }
  if (counts.preparing > 0) {
    return {
      headline: `Your team is writing ${plural(counts.preparing, 'pitch', 'pitches')}`,
      detail: 'Each show you picked gets its own pitch. Sending starts once they are written.',
    }
  }
  return null
}

export interface PortalJourneyStep {
  label: string
  reached: boolean
}

export const PORTAL_JOURNEY_STEP_LABELS = ['Shortlist', 'Pitches', 'Emailed', 'Host replies', 'Recording planned', 'On air'] as const

/**
 * The whole road, with how far along it the client is. A later step reached
 * marks the earlier ones too: a booked show had a pitch and a reply whether or
 * not this record still carries them.
 */
export function portalJourneySteps(counts: PortalJourneyCounts, showsPicked: number): PortalJourneyStep[] {
  const reached = [
    showsPicked > 0,
    counts.inOutreach > 0,
    counts.emailed > 0,
    counts.replied > 0,
    counts.secured > 0,
    counts.live > 0,
  ]
  let furthest = -1
  reached.forEach((value, index) => { if (value) furthest = index })
  return PORTAL_JOURNEY_STEP_LABELS.map((label, index) => ({ label, reached: index <= furthest }))
}

/** One row per show, for lists that show every show in one place. */
export interface PortalShowRow {
  key: string
  stage: PortalShowStage
  name: string
  imageUrl: string | null
  target?: PortalOutreachTarget
  booking?: PortalExperienceBooking
}

/**
 * Every show the client can see, placements first (furthest along), then
 * outreach in the server's order. Placements and outreach targets never
 * overlap: the server leaves a show out of outreach once it has a booking.
 */
export function portalShowRows(overview: JourneySource | null | undefined, now: Date = new Date()): PortalShowRow[] {
  const order = (stage: PortalShowStage) => PORTAL_SHOW_STAGES.length - PORTAL_SHOW_STAGES.indexOf(stage)
  const bookings = (overview?.bookings ?? []).flatMap((booking): PortalShowRow[] => {
    const stage = bookingStage(booking, now)
    return stage
      ? [{ key: `booking:${booking.id}`, stage, name: booking.podcast_name, imageUrl: booking.podcast_image_url, booking }]
      : []
  }).sort((a, b) => order(a.stage) - order(b.stage))
  const targets = (overview?.outreach_targets ?? []).map((target): PortalShowRow => ({
    key: `target:${target.id}`,
    stage: target.stage,
    name: target.podcast_name,
    imageUrl: target.podcast_image_url,
    target,
  }))
  return [...bookings, ...targets]
}
