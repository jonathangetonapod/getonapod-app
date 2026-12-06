import { useMemo } from 'react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { RefreshCw, Send } from 'lucide-react'

import { OutreachActivityList } from '@/components/portal/OutreachActivityList'
import { OutreachSkeleton } from '@/components/portal/PortalSkeletons'
import { PortalLayout } from '@/components/portal/PortalLayout'
import { PortalStatTile } from '@/components/portal/PortalStatTile'
import { portalStatTiles } from '@/components/portal/portalStatTiles'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { usePortalExperience } from '@/hooks/usePortalExperience'
import { PORTAL_SHOW_STAGE_LABELS } from '@/lib/placementStatus'
import { plural } from '@/lib/plural'
import { PORTAL_SHOW_STAGES, bookingStage, portalJourney, portalJourneyStatus, portalShowRows } from '@/lib/portalJourney'

// Pitches take the portal's theme colour, so the chart wears the agency's
// brand; episodes keep a green validated against a light surface.
const MESSAGES_COLOR = 'hsl(var(--primary))'
const EPISODES_COLOR = '#059669'

interface MonthBucket {
  key: string
  label: string
  count: number
}

const lastMonths = (count: number): MonthBucket[] => {
  const now = new Date()
  return Array.from({ length: count }, (_, index) => {
    const date = new Date(now.getFullYear(), now.getMonth() - (count - 1 - index), 1)
    return {
      key: `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`,
      label: date.toLocaleDateString(undefined, { month: 'short' }),
      count: 0,
    }
  })
}

const bucketByMonth = (dates: Array<string | null>, months: number): MonthBucket[] => {
  const buckets = lastMonths(months)
  const byKey = new Map(buckets.map((bucket) => [bucket.key, bucket]))
  for (const value of dates) {
    if (!value) continue
    // Bucket in the viewer's local calendar — the bucket keys are local
    // months, so slicing the UTC ISO string would misplace boundary events.
    const date = new Date(value)
    if (Number.isNaN(date.getTime())) continue
    const bucket = byKey.get(`${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`)
    if (bucket) bucket.count += 1
  }
  return buckets
}

interface PipelineRow {
  label: string
  count: number
}

export default function PortalOutreach() {
  const overviewQuery = usePortalExperience()

  const overview = overviewQuery.data ?? null
  const targets = useMemo(() => overview?.outreach_targets ?? [], [overview])
  const summary = overview?.outreach ?? null
  // Live by the same rule the counts use: an episode dated ahead has not aired.
  const liveBookings = useMemo(
    () => (overview?.bookings ?? []).filter((booking) => bookingStage(booking) === 'published'),
    [overview],
  )

  const messagesByMonth = useMemo(
    () => bucketByMonth(targets.map((target) => target.first_message_at), 6),
    [targets],
  )
  const episodesByMonth = useMemo(
    () => bucketByMonth(
      liveBookings.map((booking) => booking.publish_date),
      6,
    ),
    [liveBookings],
  )
  const hasMessageData = messagesByMonth.some((bucket) => bucket.count > 0)
  const hasEpisodeData = episodesByMonth.some((bucket) => bucket.count > 0)

  /*
   * One count for the whole page, and the same one the dashboard reads. The
   * pipeline, the tiles, the filter chips and the list are all sums over each
   * show's single stage, so they add up to one total.
   */
  const journey = useMemo(() => portalJourney(overview), [overview])
  const rows = useMemo(() => portalShowRows(overview), [overview])
  const counts = journey.counts
  const status = portalJourneyStatus(counts)

  const pipeline: PipelineRow[] = PORTAL_SHOW_STAGES
    // "Conversation closed" is the one stage most clients never reach; a row
    // of nothing there only adds a word to explain.
    .filter((stage) => stage !== 'completed' || journey.stages.completed > 0)
    .map((stage) => ({ label: PORTAL_SHOW_STAGE_LABELS[stage], count: journey.stages[stage] }))
  const pipelineMax = Math.max(1, ...pipeline.map((row) => row.count))
  const pipelineHasData = journey.total > 0

  const tiles = portalStatTiles(counts)
  /*
   * Before the first pitch there is nothing to chart and nothing to list.
   * Two empty cards read as a broken page; one card says what happens next
   * and whether anything is needed from the client.
   */
  const noOutreachYet = !pipelineHasData && rows.length === 0
  const awaitingReview = overview?.review?.awaiting_count ?? 0
  const reviewSlug = overview?.review?.dashboard_slug
  const reviewHref = reviewSlug ? `/client/${encodeURIComponent(reviewSlug)}?from=portal` : null
  const hasOutreach = Boolean(summary) || journey.total > 0

  return (
    <PortalLayout>
      <div className="space-y-6">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Outreach & insights</h1>
          <p className="mt-1 text-muted-foreground">
            Every show your team has messaged for you, and how the conversations are going.
          </p>
        </div>

        {overviewQuery.isLoading ? (
          <OutreachSkeleton />
        ) : overviewQuery.error ? (
          <div className="flex min-h-52 flex-col items-center justify-center gap-3 text-center">
            <p className="text-sm text-destructive">We couldn’t load your outreach right now. Try again in a moment, or sign in again if it keeps happening.</p>
            <Button variant="outline" onClick={() => overviewQuery.refetch()}>
              <RefreshCw className="mr-2 h-4 w-4" /> Try again
            </Button>
          </div>
        ) : (
          <>
            {hasOutreach && (
              <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
                {tiles.map((stat) => (
                  <PortalStatTile key={stat.label} label={stat.label} value={stat.value} icon={stat.icon} hint={stat.hint} />
                ))}
              </div>
            )}

            {noOutreachYet ? (
              <Card>
                <CardContent className="flex flex-col items-center gap-3 px-6 py-12 text-center">
                  <span className="flex h-12 w-12 items-center justify-center rounded-full bg-primary/10 text-primary">
                    <Send className="h-6 w-6" aria-hidden="true" />
                  </span>
                  <h2 className="text-lg font-semibold">No outreach yet</h2>
                  {awaitingReview > 0 && reviewHref ? (
                    <>
                      <p className="max-w-md text-sm text-muted-foreground">
                        Pick the shows you like from your shortlist and your team starts pitching them.
                      </p>
                      <Button asChild>
                        <a href={reviewHref}>Review {plural(awaitingReview, 'new show')}</a>
                      </Button>
                    </>
                  ) : (
                    <p className="max-w-md text-sm text-muted-foreground">
                      Nothing needed from you right now. Your team is preparing the first pitches, and each show appears here once it goes out.
                    </p>
                  )}
                </CardContent>
              </Card>
            ) : (
            <>
            <Card>
              <CardHeader>
                <CardTitle>Where everything stands</CardTitle>
                <CardDescription>Every show, from first pitch to live episode.</CardDescription>
              </CardHeader>
              <CardContent>
                {status && (
                  <div className="mb-5 rounded-xl border border-primary/20 bg-primary/5 px-4 py-3">
                    <p className="text-sm font-semibold">{status.headline}</p>
                    <p className="mt-0.5 text-sm leading-6 text-muted-foreground">{status.detail}</p>
                  </div>
                )}
                {!pipelineHasData ? (
                  <p className="text-sm text-muted-foreground">
                    This fills in as soon as your team starts outreach for the shows you picked.
                  </p>
                ) : (
                  <>
                  <ul className="space-y-2.5" aria-label="Your shows by stage">
                    {pipeline.map((row) => (
                      <li key={row.label} className="grid grid-cols-[7.5rem,1fr,2rem] items-center gap-2 sm:grid-cols-[9.5rem,1fr,2.5rem] sm:gap-3">
                        <span className={`text-xs sm:text-sm ${row.count > 0 ? 'font-medium' : 'text-muted-foreground'}`}>{row.label}</span>
                        <span className="h-2.5 overflow-hidden rounded-full bg-muted/60">
                          <span
                            className="block h-full rounded-full bg-primary"
                            style={{ width: `${(row.count / pipelineMax) * 100}%` }}
                          />
                        </span>
                        <span className={`text-right text-xs tabular-nums sm:text-sm ${row.count > 0 ? 'font-semibold' : 'text-muted-foreground'}`}>{row.count}</span>
                      </li>
                    ))}
                  </ul>
                  <p className="mt-4 text-sm text-muted-foreground">{plural(journey.total, 'show')} in total.</p>
                  </>
                )}
              </CardContent>
            </Card>

            {/* Two empty charts are two cards of nothing; they earn their
                space once either has a month to show. */}
            {(hasMessageData || hasEpisodeData) && (
            <div className={`grid gap-4 ${hasMessageData && hasEpisodeData ? 'lg:grid-cols-2' : ''}`}>
              {hasMessageData && (
              <Card>
                <CardHeader className="pb-3">
                  <CardTitle className="text-base">Pitches emailed by month</CardTitle>
                  <CardDescription>Shows that were emailed a pitch for you.</CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="h-44" role="img" aria-label="Bar chart of outreach messages sent per month">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={messagesByMonth} margin={{ top: 8, right: 8, bottom: 0, left: -24 }}>
                          <CartesianGrid vertical={false} stroke="hsl(var(--border))" strokeOpacity={0.6} />
                          <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fontSize: 11 }} />
                          <YAxis allowDecimals={false} tickLine={false} axisLine={false} tick={{ fontSize: 11 }} />
                          <Tooltip cursor={{ fill: 'hsl(var(--muted))', opacity: 0.35 }} formatter={(value: number) => [value, 'Messages']} />
                          <Bar dataKey="count" fill={MESSAGES_COLOR} radius={[4, 4, 0, 0]} maxBarSize={28} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                </CardContent>
              </Card>
              )}
              {hasEpisodeData && (
              <Card>
                <CardHeader className="pb-3">
                  <CardTitle className="text-base">Episodes live by month</CardTitle>
                  <CardDescription>Your appearances that went live.</CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="h-44" role="img" aria-label="Bar chart of published episodes per month">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={episodesByMonth} margin={{ top: 8, right: 8, bottom: 0, left: -24 }}>
                          <CartesianGrid vertical={false} stroke="hsl(var(--border))" strokeOpacity={0.6} />
                          <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fontSize: 11 }} />
                          <YAxis allowDecimals={false} tickLine={false} axisLine={false} tick={{ fontSize: 11 }} />
                          <Tooltip cursor={{ fill: 'hsl(var(--muted))', opacity: 0.35 }} formatter={(value: number) => [value, 'Episodes']} />
                          <Bar dataKey="count" fill={EPISODES_COLOR} radius={[4, 4, 0, 0]} maxBarSize={28} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                </CardContent>
              </Card>
              )}
            </div>
            )}

            <Card>
              <CardHeader>
                <CardTitle>Outreach activity</CardTitle>
                <CardDescription>Show by show: when the pitch went out and what happened next.</CardDescription>
              </CardHeader>
              <CardContent>
                {rows.length === 0 ? (
                  <p className="text-sm text-muted-foreground">
                    Outreach activity appears here once your team starts contacting the shows you picked.
                  </p>
                ) : (
                  <OutreachActivityList rows={rows} stages={journey.stages} total={journey.total} />
                )}
              </CardContent>
            </Card>
            </>
            )}
          </>
        )}
      </div>
    </PortalLayout>
  )
}
