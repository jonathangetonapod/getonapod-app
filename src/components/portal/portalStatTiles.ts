import type { LucideIcon } from 'lucide-react'
import { CalendarClock, MessageSquare, Mic2, Radio, Send } from 'lucide-react'

import type { PortalJourneyCounts } from '@/lib/portalJourney'

export interface PortalStatTileSpec {
  key: 'live' | 'secured' | 'replied' | 'emailed' | 'queued'
  label: string
  hint: string
  value: number
  icon: LucideIcon
}

/**
 * The headline numbers, for every page that shows them. One builder over the
 * one set of counts, so the dashboard and the outreach page can never quote
 * two different figures for the same thing.
 */
export function portalStatTiles(counts: PortalJourneyCounts): PortalStatTileSpec[] {
  return [
    { key: 'live', label: 'Episodes live', hint: 'Your appearances on air', value: counts.live, icon: Radio },
    { key: 'secured', label: 'Shows secured', hint: 'Recording planned, booked, recorded or live', value: counts.secured, icon: Mic2 },
    { key: 'replied', label: 'Replies', hint: 'Hosts who wrote back', value: counts.replied, icon: MessageSquare },
    { key: 'emailed', label: 'Hosts contacted', hint: 'Your pitch has gone out', value: counts.emailed, icon: Send },
    { key: 'queued', label: 'Pitches scheduled', hint: 'Written and going out soon', value: counts.queued, icon: CalendarClock },
  ]
}
