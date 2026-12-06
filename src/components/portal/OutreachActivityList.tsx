import { useMemo, useState } from 'react'
import { Headphones, Star } from 'lucide-react'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { compactNumber } from '@/lib/compactNumber'
import { PORTAL_SHOW_STAGE_LABELS } from '@/lib/placementStatus'
import { plural } from '@/lib/plural'
import type { PortalShowRow, PortalShowStage } from '@/lib/portalJourney'
import { cn } from '@/lib/utils'

// The words come from the shared table; only the colours live here.
const stageClassName: Record<PortalShowStage, string> = {
  preparing: 'bg-muted text-muted-foreground',
  queued: 'bg-violet-50 text-violet-700 border-violet-200',
  contacted: 'bg-sky-50 text-sky-700 border-sky-200',
  replied: 'bg-amber-50 text-amber-800 border-amber-200',
  completed: 'bg-muted text-muted-foreground',
  talking: 'bg-sky-50 text-sky-700 border-sky-200',
  planned: 'bg-amber-50 text-amber-800 border-amber-200',
  booked: 'bg-amber-50 text-amber-800 border-amber-200',
  recorded: 'bg-violet-50 text-violet-700 border-violet-200',
  published: 'bg-emerald-50 text-emerald-800 border-emerald-200',
}

// Best news first, which is also the order worth reading in.
const FILTER_ORDER: PortalShowStage[] = [
  'published', 'recorded', 'booked', 'planned', 'talking',
  'replied', 'contacted', 'queued', 'preparing', 'completed',
]
const PAGE_SIZE = 8

const displayDate = (value: string | null | undefined, dayOnly = false) => {
  if (!value) return null
  const date = new Date(dayOnly ? `${value.slice(0, 10)}T00:00:00` : value)
  return Number.isNaN(date.getTime())
    ? null
    : date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })
}

const rowDetail = (row: PortalShowRow): string => {
  const booking = row.booking
  if (booking) {
    const host = booking.host_name ? `Hosted by ${booking.host_name}` : null
    const day = row.stage === 'published'
      ? displayDate(booking.publish_date, true)
      : displayDate(booking.recording_date || booking.scheduled_date, true)
    const when = day
      ? `${row.stage === 'published' ? 'Live' : row.stage === 'recorded' ? 'Recorded' : 'Recording'} ${day}`
      : null
    return [host, when].filter(Boolean).join(' · ') || 'Details coming soon'
  }
  const target = row.target
  if (!target) return ''
  if (target.stage === 'preparing') return 'Your personalized pitch is being written'
  if (target.stage === 'queued') {
    const queued = displayDate(target.queued_at)
    return `Pitch written and scheduled to send${queued ? ` · Added ${queued}` : ''}`
  }
  const sent = displayDate(target.first_message_at)
  // Before the first email there is no activity a client would recognise,
  // only bookkeeping timestamps, so this line belongs to emailed shows alone.
  const activity = displayDate(target.last_activity_at)
  return `${sent ? `Emailed ${sent}` : 'Pitch emailed to the host'}${activity && activity !== sent ? ` · Latest activity ${activity}` : ''}`
}

interface OutreachActivityListProps {
  /** Every show the response carries, placements and outreach together. */
  rows: PortalShowRow[]
  /** Exact shows at each stage, which stay true past the list's cap. */
  stages: Record<PortalShowStage, number>
  /** Every show at any stage: the sum of `stages`. */
  total: number
}

/**
 * Show by show, filterable by stage. The chips count from the same stage
 * totals as the rest of the portal, so "Pitch sent 161" here is the 161 the
 * stage chart above shows, and "All" is the same total.
 */
export const OutreachActivityList = ({ rows, stages, total }: OutreachActivityListProps) => {
  const [filter, setFilter] = useState<PortalShowStage | 'all'>('all')
  const [expanded, setExpanded] = useState(false)

  const filters = useMemo(
    () => FILTER_ORDER.flatMap((stage) => (stages[stage] > 0 ? [{ stage, count: stages[stage] }] : [])),
    [stages],
  )
  // A filter whose last row left (a refetch moved it on) falls back to all.
  const activeFilter = filter !== 'all' && filters.some((entry) => entry.stage === filter) ? filter : 'all'
  const filtered = activeFilter === 'all' ? rows : rows.filter((row) => row.stage === activeFilter)
  const filteredTotal = activeFilter === 'all' ? total : stages[activeFilter]
  const visible = expanded ? filtered : filtered.slice(0, PAGE_SIZE)

  const chip = (value: PortalShowStage | 'all', label: string, count: number) => (
    <button
      key={value}
      type="button"
      aria-pressed={activeFilter === value}
      onClick={() => { setFilter(value); setExpanded(false) }}
      className={cn(
        'rounded-full border px-3 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2',
        activeFilter === value
          ? 'border-primary bg-primary text-primary-foreground'
          : 'bg-background text-muted-foreground hover:text-foreground',
      )}
    >
      {label} <span className="tabular-nums opacity-80">{count}</span>
    </button>
  )

  return (
    <>
      {filters.length > 1 && (
        <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label="Filter shows by stage">
          {chip('all', 'All', total)}
          {filters.map((entry) => chip(entry.stage, PORTAL_SHOW_STAGE_LABELS[entry.stage], entry.count))}
        </div>
      )}
      <ul className="divide-y">
        {visible.map((row) => {
          const target = row.target
          const audience = compactNumber(row.booking?.audience_size ?? target?.audience_size)
          const rating = row.booking?.itunes_rating ?? target?.itunes_rating
          return (
            <li key={row.key} className="flex gap-3 py-3.5 first:pt-0 last:pb-0">
              {row.imageUrl ? (
                <img src={row.imageUrl} alt="" loading="lazy" className="h-10 w-10 shrink-0 rounded-lg border object-cover" />
              ) : (
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border bg-muted/40">
                  <Headphones className="h-4 w-4 text-muted-foreground" />
                </div>
              )}
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <p className="min-w-0 truncate font-medium">{row.name}</p>
                  <Badge variant="outline" className={`shrink-0 ${stageClassName[row.stage] ?? 'bg-muted text-muted-foreground'}`}>
                    {PORTAL_SHOW_STAGE_LABELS[row.stage] ?? String(row.stage).replace(/_/gu, ' ')}
                  </Badge>
                </div>
                <p className="mt-0.5 text-sm text-muted-foreground">{rowDetail(row)}</p>
                {(audience || rating || (target && (target.opens > 0 || target.replies > 0))) && (
                  <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                    {audience && (
                      <span className="inline-flex items-center gap-1">
                        <Headphones className="h-3 w-3" aria-hidden="true" />{audience} listeners
                      </span>
                    )}
                    {rating ? (
                      <span className="inline-flex items-center gap-1">
                        <Star className="h-3 w-3 text-amber-500" aria-hidden="true" />{Number(rating).toFixed(1)}
                      </span>
                    ) : null}
                    {target && target.opens > 0 && <span>{plural(target.opens, 'open')}</span>}
                    {target && target.replies > 0 && <span>{plural(target.replies, 'reply', 'replies')}</span>}
                  </p>
                )}
              </div>
            </li>
          )
        })}
      </ul>
      {filtered.length > visible.length && (
        <Button variant="outline" size="sm" className="mt-4" onClick={() => setExpanded(true)}>
          Show all {filtered.length}
        </Button>
      )}
      {filteredTotal > filtered.length && (
        <p className="mt-4 text-xs text-muted-foreground">
          Showing the {plural(filtered.length, 'show')} furthest along, of {filteredTotal}.
        </p>
      )}
    </>
  )
}
