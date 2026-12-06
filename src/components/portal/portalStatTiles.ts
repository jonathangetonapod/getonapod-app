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

/** Replies over hosts contacted, as a whole percent, or null with nothing sent. */
export function replyRate(counts: Pick<PortalJourneyCounts, 'replied' | 'emailed'>): number | null {
  if (!counts.emailed || counts.emailed <= 0) return null
  return Math.round((Math.min(counts.replied, counts.emailed) / counts.emailed) * 100)
}

export interface DashboardStatTileSpec {
  key: 'live' | 'secured' | 'planned' | 'replied' | 'emailed'
  label: string
  hint?: string
  value: number
  icon: LucideIcon
}

/**
 * The dashboard's numbers, best outcome first, and only the ones that have
 * happened: a tile reading 0 says nothing a client wants to hear.
 */
export function dashboardStatTiles(counts: PortalJourneyCounts): DashboardStatTileSpec[] {
  const rate = replyRate(counts)
  const tiles: DashboardStatTileSpec[] = [
    { key: 'live', label: 'Episodes live', value: counts.live, icon: Radio },
    { key: 'secured', label: 'Shows secured', value: counts.secured, icon: Mic2 },
    { key: 'planned', label: 'Recordings planned', value: counts.planned, icon: CalendarClock },
    { key: 'replied', label: 'Replies', hint: rate === null ? undefined : `${rate}% reply rate`, value: counts.replied, icon: MessageSquare },
    { key: 'emailed', label: 'Hosts contacted', value: counts.emailed, icon: Send },
  ]
  return tiles.filter((tile) => tile.value > 0)
}

/*
 * Grid classes that leave no hole for any count from one to five. On a phone
 * the grid is two wide, so an odd count lets the first (best) tile span the
 * row. Five tiles sit three over two on a six-column track.
 */
export function statGridClasses(count: number): { grid: string; item: (index: number) => string } {
  switch (count) {
    case 1:
      return { grid: 'grid grid-cols-1 gap-3 sm:gap-4', item: () => '' }
    case 2:
      return { grid: 'grid grid-cols-2 gap-3 sm:gap-4', item: () => '' }
    case 3:
      return { grid: 'grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4', item: (index) => (index === 0 ? 'col-span-2 sm:col-span-1' : '') }
    case 4:
      return { grid: 'grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-4', item: () => '' }
    default:
      return {
        grid: 'grid grid-cols-2 gap-3 sm:grid-cols-6 sm:gap-4',
        item: (index) => (index === 0 ? 'col-span-2 sm:col-span-3' : index === 1 ? 'sm:col-span-3' : 'sm:col-span-2'),
      }
  }
}
