// What the client should do next, as one action with the rest behind it.
//
// Priority, highest first:
//   1. A recording within 14 days whose time is not confirmed yet.
//   2. A recording within 14 days whose time is confirmed: prep for it.
//   3. Shortlist picks waiting for review.
//   4. An episode that went live in the last 7 days.
// With none of these, nothing is needed and the card says so.
//
// "Time confirmed" has no field of its own: a booked show is one the host has
// confirmed, while a planned recording (a date agreed in conversation) is not
// yet. That is the line drawn here.

import { bookingStage } from '@/lib/portalJourney'
import type { PortalExperienceBooking, PortalExperienceOverview } from '@/services/clientPortal'

export type PortalNextStepKind = 'confirm_recording' | 'prep_recording' | 'review_shortlist' | 'episode_live'

export interface PortalNextStep {
  key: string
  kind: PortalNextStepKind
  title: string
  detail: string
  /** What the button does. The page wires each kind to a link or a dialog. */
  actionLabel: string
  booking?: PortalExperienceBooking
  href?: string | null
}

const RECORDING_WINDOW_DAYS = 14
const LIVE_WINDOW_DAYS = 7

const dayNumber = (iso: string | null | undefined): number | null => {
  if (!iso || !/^\d{4}-\d{2}-\d{2}/u.test(iso)) return null
  const [year, month, day] = iso.slice(0, 10).split('-').map(Number)
  return Math.round(Date.UTC(year, month - 1, day) / 86_400_000)
}

const today = (now: Date) => Math.round(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / 86_400_000)

export const displayDay = (iso: string): string =>
  new Date(`${iso.slice(0, 10)}T00:00:00`).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })

const recordingDay = (booking: PortalExperienceBooking) => booking.recording_date || booking.scheduled_date

type NextStepSource = Pick<PortalExperienceOverview, 'bookings' | 'review'>

export function portalNextSteps(
  overview: NextStepSource | null | undefined,
  options: { reviewHref?: string | null; now?: Date } = {},
): PortalNextStep[] {
  if (!overview) return []
  const now = options.now ?? new Date()
  const todayNumber = today(now)
  const steps: Array<PortalNextStep & { rank: number; order: number }> = []

  for (const booking of overview.bookings ?? []) {
    const stage = bookingStage(booking, now)
    if (stage === 'planned' || stage === 'booked') {
      const day = recordingDay(booking)
      const number = dayNumber(day)
      if (number === null || number < todayNumber || number - todayNumber > RECORDING_WINDOW_DAYS) continue
      steps.push(stage === 'planned'
        ? {
          key: `confirm:${booking.id}`,
          kind: 'confirm_recording',
          title: `Confirm your recording time for ${booking.podcast_name}`,
          detail: `The recording is pencilled in for ${displayDay(day)}. Let your team know the time works for you.`,
          actionLabel: 'Confirm the time',
          booking,
          rank: 1,
          order: number,
        }
        : {
          key: `prep:${booking.id}`,
          kind: 'prep_recording',
          title: `Prep for ${booking.podcast_name} on ${displayDay(day)}`,
          detail: 'Your recording is confirmed. The show details have what you need to prepare.',
          actionLabel: 'See show details',
          booking,
          rank: 2,
          order: number,
        })
    }
    if (stage === 'published') {
      const number = dayNumber(booking.publish_date)
      if (number === null || number > todayNumber || todayNumber - number > LIVE_WINDOW_DAYS) continue
      steps.push({
        key: `live:${booking.id}`,
        kind: 'episode_live',
        title: `Your episode on ${booking.podcast_name} is live`,
        detail: 'Give it a listen and share it with your network while it is new.',
        actionLabel: booking.episode_url ? 'Listen to the episode' : 'See episode details',
        booking,
        href: booking.episode_url,
        rank: 4,
        // Newest first.
        order: -number,
      })
    }
  }

  const awaiting = overview.review?.awaiting_count ?? 0
  if (awaiting > 0 && options.reviewHref) {
    steps.push({
      key: 'review',
      kind: 'review_shortlist',
      title: `Review ${awaiting} new ${awaiting === 1 ? 'show' : 'shows'}`,
      detail: 'Mark the shows you are interested in and your team starts the outreach.',
      actionLabel: 'Review shortlist',
      href: options.reviewHref,
      rank: 3,
      order: 0,
    })
  }

  return steps
    .sort((a, b) => a.rank - b.rank || a.order - b.order)
    .map(({ rank: _rank, order: _order, ...step }) => step)
}

export const NOTHING_NEEDED = "Nothing needed from you right now. We'll email you when that changes."
