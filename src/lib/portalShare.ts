// Share links and a ready-to-post line for a live episode.

import type { PortalExperienceBooking } from '@/services/clientPortal'

/*
 * A plain draft the client can edit. It states only what is known, the show
 * and the host, and leaves the topic for the client to add.
 */
export function shareText(booking: Pick<PortalExperienceBooking, 'podcast_name' | 'host_name'>): string {
  const host = booking.host_name?.trim()
  return host
    ? `I joined ${host} on ${booking.podcast_name}. Have a listen:`
    : `I was a guest on ${booking.podcast_name}. Have a listen:`
}

export interface ShareTarget {
  key: 'linkedin' | 'x' | 'facebook'
  label: string
  href: string
}

export function shareTargets(episodeUrl: string, text: string): ShareTarget[] {
  const url = encodeURIComponent(episodeUrl)
  return [
    { key: 'linkedin', label: 'LinkedIn', href: `https://www.linkedin.com/sharing/share-offsite/?url=${url}` },
    { key: 'x', label: 'X', href: `https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}&url=${url}` },
    { key: 'facebook', label: 'Facebook', href: `https://www.facebook.com/sharer/sharer.php?u=${url}` },
  ]
}
