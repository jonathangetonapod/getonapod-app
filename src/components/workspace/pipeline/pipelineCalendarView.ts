import { activitiesFromItems, type ActivityKind, type CalendarActivity } from '@/components/workspace/clientActivity'
import type { ClientPodcastSystemItem } from '@/services/clientPodcastSystem'

export type CalendarKindFilter = 'all' | ActivityKind

export const CALENDAR_KIND_LABELS: Record<CalendarKindFilter, string> = {
  all: 'All activity',
  recording: 'Recording',
  release: 'Release',
  outreach: 'Outreach',
}

export const CALENDAR_KIND_TINT: Record<ActivityKind, string> = {
  recording: 'ppl-iris',
  release: 'ppl-teal',
  outreach: 'ppl-blue',
}

/** One thing drawn on a day: a recording, a release, or a client's outreach that day. */
export interface CalendarEntry {
  id: string
  kind: ActivityKind
  day: string
  /** The first activity; an outreach entry can stand for several shows. */
  activity: CalendarActivity
  activities: CalendarActivity[]
}

/** The first of a month, as a day key, moved by whole months. Built in UTC so it never drifts. */
export function shiftMonth(month: string, by: number): string {
  return new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1 + by, 1)).toISOString().slice(0, 10)
}

export const monthOf = (day: string): string => `${day.slice(0, 7)}-01`

/**
 * A month's entries in date order, shared by the grid and the agenda so the
 * two can never show different things. Outreach to several hosts for one
 * client on one day is a single entry; recordings and releases stay one each.
 */
export function calendarEntries(
  items: ClientPodcastSystemItem[],
  month: string,
  kind: CalendarKindFilter,
): CalendarEntry[] {
  const prefix = month.slice(0, 7)
  const rank: Record<ActivityKind, number> = { recording: 0, release: 1, outreach: 2 }
  const entries = new Map<string, CalendarEntry>()
  for (const activity of activitiesFromItems(items)) {
    if (!activity.day.startsWith(prefix) || (kind !== 'all' && activity.kind !== kind)) continue
    const id = activity.kind === 'outreach' ? `outreach:${activity.day}:${activity.clientId}` : activity.id
    const existing = entries.get(id)
    if (existing) existing.activities.push(activity)
    else entries.set(id, { id, kind: activity.kind, day: activity.day, activity, activities: [activity] })
  }
  return [...entries.values()].sort((left, right) => (
    left.day.localeCompare(right.day)
    || rank[left.kind] - rank[right.kind]
    || left.activity.clientName.localeCompare(right.activity.clientName)
    || left.activity.podcastName.localeCompare(right.activity.podcastName)
    || left.id.localeCompare(right.id)
  ))
}

/** Every day the month grid draws: whole weeks, Sunday first. */
export function monthGridDays(month: string): string[] {
  const first = new Date(`${month}T00:00:00Z`)
  const start = new Date(first)
  start.setUTCDate(1 - first.getUTCDay())
  const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0))
  const cells = Math.ceil((first.getUTCDay() + last.getUTCDate()) / 7) * 7
  return Array.from({ length: cells }, (_value, index) => {
    const date = new Date(start)
    date.setUTCDate(start.getUTCDate() + index)
    return date.toISOString().slice(0, 10)
  })
}

/** The soonest thing still ahead once a month has nothing in it. */
export function nextEntryAfter(items: ClientPodcastSystemItem[], month: string, kind: CalendarKindFilter, today: string): CalendarActivity | null {
  const monthEnd = shiftMonth(month, 1)
  const floor = monthEnd > today ? monthEnd : today
  return activitiesFromItems(items)
    .filter((activity) => activity.day >= floor && !activity.cancelled && (kind === 'all' || activity.kind === kind))
    .sort((left, right) => left.day.localeCompare(right.day) || left.id.localeCompare(right.id))[0] ?? null
}
