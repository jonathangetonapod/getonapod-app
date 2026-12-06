// How a guide reads on a card, and which guides fit where the client is now.

import { bookingStage } from '@/lib/portalJourney'
import type { PortalExperienceOverview } from '@/services/clientPortal'
import type { PortalGuestResource, ResourceCategory } from '@/services/guestResources'

/*
 * Imported descriptions often begin with a field label ("Description: ...")
 * left over from the source document. The card wants the sentence alone.
 */
const LEADING_LABEL = /^\s*(?:description|summary|overview)\s*[:\-–]\s*/iu

/** The description without a leftover leading label. */
export const stripDescriptionLabel = (description: string | null | undefined): string =>
  String(description ?? '').replace(LEADING_LABEL, '').trim()

/** The first sentence of a description, without a leading label. */
export function resourceSummary(description: string | null | undefined): string {
  const text = stripDescriptionLabel(description).replace(/\s+/gu, ' ')
  if (!text) return ''
  const sentence = text.match(/^.+?[.!?](?=\s|$)/u)?.[0] ?? text
  return sentence.length > 160 ? `${sentence.slice(0, 157).trimEnd()}...` : sentence
}

const WORDS_PER_MINUTE = 220

/** "4 min read" for an article with content; null for anything else. */
export function resourceReadTime(resource: Pick<PortalGuestResource, 'type' | 'content'>): string | null {
  if (resource.type !== 'article' || !resource.content) return null
  const words = resource.content
    .replace(/<[^>]*>/gu, ' ')
    .replace(/&[a-z#0-9]+;/giu, ' ')
    .split(/\s+/u)
    .filter(Boolean).length
  if (words === 0) return null
  return `${Math.max(1, Math.round(words / WORDS_PER_MINUTE))} min read`
}

export interface ResourceRecommendation {
  /** Why these guides, in a few words: "For your recording on Dec 17". */
  reason: string
  resources: PortalGuestResource[]
}

const RECORDING_SOON_DAYS = 30
const LIVE_RECENT_DAYS = 30

const daysFrom = (iso: string | null | undefined, now: Date): number | null => {
  if (!iso || !/^\d{4}-\d{2}-\d{2}/u.test(iso)) return null
  const day = new Date(`${iso.slice(0, 10)}T00:00:00`)
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  return Math.round((day.getTime() - today.getTime()) / 86_400_000)
}

const pick = (resources: PortalGuestResource[], categories: ResourceCategory[], limit: number) =>
  resources
    .filter((resource) => categories.includes(resource.category))
    .sort((a, b) => (
      categories.indexOf(a.category) - categories.indexOf(b.category)
      || Number(b.featured) - Number(a.featured)
      || a.display_order - b.display_order
    ))
    .slice(0, limit)

/**
 * Up to three guides for the client's current moment, most pressing first:
 * a recording coming up, then an episode just out, then the long wait of
 * outreach. Null when no guide fits, so the section is left out; also null
 * before the overview loads, and when the library is so small that the
 * suggestions would only repeat the whole list below them.
 */
export function recommendedResources(
  resources: PortalGuestResource[] | null | undefined,
  overview: Pick<PortalExperienceOverview, 'bookings'> | null | undefined,
  now: Date = new Date(),
  limit = 3,
): ResourceRecommendation | null {
  const all = resources ?? []
  if (!overview || all.length <= limit) return null
  const bookings = overview?.bookings ?? []

  const upcoming = bookings
    .filter((booking) => {
      const stage = bookingStage(booking, now)
      if (stage !== 'planned' && stage !== 'booked') return false
      const days = daysFrom(booking.recording_date || booking.scheduled_date, now)
      return days !== null && days >= 0 && days <= RECORDING_SOON_DAYS
    })
    .sort((a, b) => String(a.recording_date || a.scheduled_date).localeCompare(String(b.recording_date || b.scheduled_date)))[0]
  if (upcoming) {
    const chosen = pick(all, ['preparation', 'technical_setup', 'best_practices'], limit)
    if (chosen.length > 0) return { reason: `To prepare for ${upcoming.podcast_name}`, resources: chosen }
  }

  const justLive = bookings.find((booking) => {
    if (bookingStage(booking, now) !== 'published') return false
    const days = daysFrom(booking.publish_date, now)
    return days !== null && days <= 0 && days >= -LIVE_RECENT_DAYS
  })
  if (justLive) {
    const chosen = pick(all, ['promotion', 'templates'], limit)
    if (chosen.length > 0) return { reason: `To share your episode on ${justLive.podcast_name}`, resources: chosen }
  }

  const chosen = pick(all, ['best_practices', 'preparation', 'examples'], limit)
  return chosen.length > 0 ? { reason: 'To get ready while your team reaches out to hosts', resources: chosen } : null
}
