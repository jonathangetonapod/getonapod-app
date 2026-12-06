// What goes in the prep kit on a planned or booked show, from what the
// portal already has. Every part is optional: a section without real data
// is left out rather than filled with filler.

import { compactNumber } from '@/lib/compactNumber'
import { plural } from '@/lib/plural'
import type { PortalExperienceBooking, PortalShowRating } from '@/services/clientPortal'
import type { PortalGuestResource, ResourceCategory } from '@/services/guestResources'

/** "4.8 from 1,204 ratings on Apple Podcasts": a rating is never shown bare. */
export const ratingText = (rating: PortalShowRating) =>
  `${rating.value.toFixed(1)} from ${plural(rating.count, 'rating')} on ${rating.source}`

/** Guides worth reading before a recording, best first. */
const PREP_CATEGORIES: ResourceCategory[] = ['preparation', 'technical_setup', 'best_practices']

export function prepGuides(resources: PortalGuestResource[] | null | undefined, limit = 3): PortalGuestResource[] {
  return (resources ?? [])
    .filter((resource) => PREP_CATEGORIES.includes(resource.category))
    .sort((a, b) => (
      PREP_CATEGORIES.indexOf(a.category) - PREP_CATEGORIES.indexOf(b.category)
      || Number(b.featured) - Number(a.featured)
      || a.display_order - b.display_order
    ))
    .slice(0, limit)
}

/**
 * One or two plain sentences about who listens: reach, then the audience
 * estimate when there is one. "About 12K listeners. Mostly 25 to 34,
 * mostly male. Top fields: Technology, Finance."
 */
export function audienceSummary(booking: Pick<PortalExperienceBooking, 'audience_size' | 'audience_profile'>): string | null {
  const parts: string[] = []
  const reach = compactNumber(booking.audience_size)
  if (reach) parts.push(`About ${reach} listeners.`)
  const profile = booking.audience_profile
  if (profile) {
    const who = [
      profile.age ? `Mostly ${profile.age.replace(/-/gu, ' to ')}` : null,
      profile.gender_skew ? profile.gender_skew.replace(/_/gu, ' ').toLowerCase() : null,
    ].filter(Boolean).join(', ')
    if (who) parts.push(`${who.charAt(0).toUpperCase()}${who.slice(1)}.`)
    if (profile.top_industries.length > 0) parts.push(`Top fields: ${profile.top_industries.join(', ')}.`)
  }
  return parts.length > 0 ? parts.join(' ') : null
}

export interface PrepTalkingPoint {
  title: string
  detail: string | null
}

/**
 * The angles written for this show first; the client's general talking
 * points when the show has none.
 */
export function prepTalkingPoints(
  booking: Pick<PortalExperienceBooking, 'pitch_angles'>,
  fallback: string[] | null | undefined,
): PrepTalkingPoint[] {
  const angles = booking.pitch_angles ?? []
  if (angles.length > 0) return angles.map((angle) => ({ title: angle.title, detail: angle.description || null }))
  return (fallback ?? []).filter(Boolean).slice(0, 4).map((point) => ({ title: point, detail: null }))
}

/**
 * The recording day in the client's own timezone. Placements record a day,
 * not a start time, so the time is never shown or guessed.
 */
export function recordingDayLabel(day: string | null | undefined): string | null {
  if (!day || !/^\d{4}-\d{2}-\d{2}/u.test(day)) return null
  const date = new Date(`${day.slice(0, 10)}T00:00:00`)
  return Number.isNaN(date.getTime())
    ? null
    : date.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })
}
