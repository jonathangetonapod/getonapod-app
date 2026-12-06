// The latest things that happened for a client, in plain words.
//
// Built only from records that carry a real date: when each pitch was first
// emailed, the latest activity on a show whose host replied, and the recording
// and go-live dates of placements. Placements carry no record of when their
// status changed, so "Recording planned with ..." cannot be dated and is left
// out rather than guessed. Many pitches sent on one day read as one line.

import { bookingStage } from '@/lib/portalJourney'
import { plural } from '@/lib/plural'
import type { PortalExperienceOverview } from '@/services/clientPortal'

export interface PortalActivityEvent {
  key: string
  text: string
  at: Date
}

type ActivitySource = Pick<PortalExperienceOverview, 'bookings' | 'outreach_targets'>

const parse = (value: string | null | undefined): Date | null => {
  if (!value) return null
  // A bare date is a calendar day in the client's own timezone.
  const date = new Date(/^\d{4}-\d{2}-\d{2}$/u.test(value) ? `${value}T12:00:00` : value)
  return Number.isNaN(date.getTime()) ? null : date
}

const localDayKey = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`

export function portalActivity(overview: ActivitySource | null | undefined, options: { now?: Date; limit?: number } = {}): PortalActivityEvent[] {
  if (!overview) return []
  const now = options.now ?? new Date()
  const events: PortalActivityEvent[] = []
  const sentByDay = new Map<string, { count: number; name: string; at: Date }>()
  const repliesByDay = new Map<string, { names: string[]; at: Date }>()

  for (const target of overview.outreach_targets ?? []) {
    const sent = parse(target.first_message_at)
    if (sent && sent <= now) {
      const day = localDayKey(sent)
      const entry = sentByDay.get(day) ?? { count: 0, name: target.podcast_name, at: sent }
      entry.count += 1
      if (sent > entry.at) entry.at = sent
      sentByDay.set(day, entry)
    }
    if (target.stage === 'replied' || target.stage === 'completed') {
      const replied = parse(target.last_activity_at)
      if (replied && replied <= now) {
        const day = localDayKey(replied)
        const entry = repliesByDay.get(day) ?? { names: [], at: replied }
        entry.names.push(target.podcast_name)
        if (replied > entry.at) entry.at = replied
        repliesByDay.set(day, entry)
      }
    }
  }

  for (const [day, entry] of sentByDay) {
    events.push({
      key: `sent:${day}`,
      text: entry.count === 1 ? `Pitch sent to ${entry.name}` : `Pitch sent to ${plural(entry.count, 'new show')}`,
      at: entry.at,
    })
  }
  for (const [day, entry] of repliesByDay) {
    events.push({
      key: `replied:${day}`,
      text: entry.names.length === 1 ? `${entry.names[0]} replied` : `${plural(entry.names.length, 'host')} replied`,
      at: entry.at,
    })
  }

  for (const booking of overview.bookings ?? []) {
    const stage = bookingStage(booking, now)
    if (stage === 'published') {
      const live = parse(booking.publish_date)
      if (live && live <= now) events.push({ key: `live:${booking.id}`, text: `Your episode on ${booking.podcast_name} went live`, at: live })
    }
    if (stage === 'recorded' || stage === 'published') {
      const recorded = parse(booking.recording_date)
      if (recorded && recorded <= now) events.push({ key: `recorded:${booking.id}`, text: `You recorded with ${booking.podcast_name}`, at: recorded })
    }
  }

  return events
    .sort((a, b) => b.at.getTime() - a.at.getTime())
    .slice(0, options.limit ?? 5)
}

/** "Today", "Yesterday", "3 days ago" within a week; a date after that. */
export function activityDateLabel(at: Date, now: Date = new Date()): string {
  const startOf = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime()
  const days = Math.round((startOf(now) - startOf(at)) / 86_400_000)
  if (days <= 0) return 'Today'
  if (days === 1) return 'Yesterday'
  if (days < 7) return `${days} days ago`
  return at.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    ...(at.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }),
  })
}
