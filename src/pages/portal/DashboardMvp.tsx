import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import {
  CheckCircle2,
  Download,
  ExternalLink,
  Headphones,
  Loader2,
  Mic2,
  Radio,
  RefreshCw,
  Sparkles,
  Star,
} from 'lucide-react'

import { Link } from 'react-router-dom'

import { BookingDetailDialog } from '@/components/portal/BookingDetailDialog'
import { JourneyStatusCard } from '@/components/portal/JourneyStatusCard'
import { NextStepCard } from '@/components/portal/NextStepCard'
import { PortalStatTile } from '@/components/portal/PortalStatTile'
import { dashboardStatTiles, statGridClasses } from '@/components/portal/portalStatTiles'
import { RecentActivityCard } from '@/components/portal/RecentActivityCard'
import { TeamContactCard } from '@/components/portal/TeamContactCard'
import { PortalLayout } from '@/components/portal/PortalLayout'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Switch } from '@/components/ui/switch'
import { useClientPortal } from '@/contexts/ClientPortalContext'
import { usePortalExperience } from '@/hooks/usePortalExperience'
import { usePortalReadOnly } from '@/hooks/usePortalReadOnly'
import { portalActivity } from '@/lib/portalActivity'
import { resolveTeamContact, stageTimingLine } from '@/lib/portalConfig'
import { portalNextSteps } from '@/lib/portalNextStep'
import { safeExternalUrl } from '@/lib/externalUrl'
import { compactNumber } from '@/lib/compactNumber'
import { PORTAL_SHOW_STAGE_LABELS, placementStatusLabel } from '@/lib/placementStatus'
import { plural } from '@/lib/plural'
import { bookingStage, portalJourney, portalJourneyStatus, portalJourneySteps } from '@/lib/portalJourney'
import { setPortalNotifications, type PortalExperienceBooking } from '@/services/clientPortal'

// The words come from the shared table; only the colours live here.
const statusClassName: Record<string, string> = {
  talking: 'bg-sky-50 text-sky-700 border-sky-200',
  planned: 'bg-amber-50 text-amber-800 border-amber-200',
  booked: 'bg-amber-50 text-amber-800 border-amber-200',
  recorded: 'bg-violet-50 text-violet-700 border-violet-200',
  published: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  cancelled: 'bg-muted text-muted-foreground',
}

// Cancelled is the one status with no stage; it keeps its own word.
const bookingStatus = (booking: PortalExperienceBooking) => {
  const stage = bookingStage(booking)
  return stage
    ? { label: PORTAL_SHOW_STAGE_LABELS[stage], className: statusClassName[stage] }
    : { label: placementStatusLabel(booking.status), className: statusClassName.cancelled }
}

const displayDate = (value: string | null | undefined) => {
  if (!value) return null
  const date = new Date(`${value}T00:00:00`)
  return Number.isNaN(date.getTime())
    ? null
    : date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })
}

const bookingDate = (booking: PortalExperienceBooking) => {
  if (booking.status === 'published') {
    return booking.publish_date || booking.recording_date || booking.scheduled_date
  }
  if (booking.status === 'recorded') {
    return booking.recording_date || booking.scheduled_date || booking.publish_date
  }
  return booking.scheduled_date || booking.recording_date || booking.publish_date
}

const isUpcoming = (value: string | null): boolean => {
  if (!value) return false
  const date = new Date(`${value}T23:59:59`)
  return !Number.isNaN(date.getTime()) && date.getTime() >= Date.now()
}

// Live within the window where it is still news: published, and recently.
const RECENTLY_LIVE_DAYS = 14
const isRecentlyLive = (value: string | null): boolean => {
  if (!value) return false
  const date = new Date(`${value}T00:00:00`)
  if (Number.isNaN(date.getTime())) return false
  const age = Date.now() - date.getTime()
  return age >= 0 && age <= RECENTLY_LIVE_DAYS * 24 * 60 * 60 * 1000
}

/*
 * Live first, then the pipeline in the order it resolves, cancelled last. The
 * server returns scheduled_date descending, which buries a published episode
 * whose scheduled date is months old under conversations that started
 * yesterday — the opposite of how a client scans this list.
 */
const STAGE_ORDER: Record<string, number> = {
  published: 0,
  recorded: 1,
  booked: 2,
  planned: 3,
  talking: 4,
  cancelled: 5,
}
const stageRank = (booking: PortalExperienceBooking) => STAGE_ORDER[bookingStage(booking) ?? 'cancelled']

export default function PortalDashboardMvp() {
  const { client, branding } = useClientPortal()
  const brandName = branding?.name?.trim() || 'Your team'
  const overviewQuery = usePortalExperience()
  const readOnly = usePortalReadOnly()
  const queryClient = useQueryClient()
  const [detailBooking, setDetailBooking] = useState<PortalExperienceBooking | null>(null)
  // Optimistic so the switch answers immediately; the refetch is the truth.
  const [emailUpdatesOverride, setEmailUpdatesOverride] = useState<boolean | null>(null)

  const notificationsMutation = useMutation({
    mutationFn: (enabled: boolean) => setPortalNotifications(client!.id, enabled),
    onMutate: (enabled) => setEmailUpdatesOverride(enabled),
    onSuccess: (enabled) => {
      toast.success(enabled ? 'Email updates are on.' : 'Email updates are off.')
      // Drop the optimistic override so the refetched server value becomes the
      // source of truth; leaving it set made the switch keep showing this
      // session's local choice even after the real value changed.
      setEmailUpdatesOverride(null)
      queryClient.invalidateQueries({ queryKey: ['portal-experience', client?.id] })
    },
    onError: (error) => {
      setEmailUpdatesOverride(null)
      toast.error(error instanceof Error ? error.message : 'That setting could not be saved.')
    },
  })

  const overview = overviewQuery.data ?? null
  const bookings = overview?.bookings ?? []
  const sortedBookings = [...bookings].sort((a, b) => {
    const rank = stageRank(a) - stageRank(b)
    if (rank !== 0) return rank
    // Newest movement first within a stage; date-less rows sink.
    return String(bookingDate(b) || '0000').localeCompare(String(bookingDate(a) || '0000'))
  })
  const activeBookings = bookings.filter((booking) => booking.status !== 'cancelled')
  const published = activeBookings.filter((booking) => bookingStage(booking) === 'published')
  /*
   * A confirmed booking without a date yet is the most reassuring thing this
   * panel can show, and requiring an upcoming date dropped exactly those rows.
   * Confirmed-but-undated shows sit after the dated ones as "Date coming";
   * unconfirmed conversations still need a real upcoming date to appear.
   */
  const upcomingRecordings = activeBookings
    .filter((booking) => ['conversation_started', 'in_progress', 'booked'].includes(booking.status))
    .filter((booking) => (
      isUpcoming(booking.recording_date || booking.scheduled_date)
      || (booking.status === 'booked' && !booking.recording_date && !booking.scheduled_date)
    ))
    .sort((a, b) => String(a.recording_date || a.scheduled_date || '9999').localeCompare(String(b.recording_date || b.scheduled_date || '9999')))
    .slice(0, 4)
  /*
   * A published row whose date is still ahead is an episode awaiting release,
   * whatever its status field says — entered ahead of air date, it appeared
   * nowhere but the flat list, wearing a "Live" badge beside a future date.
   * It belongs here with the recorded ones until the date arrives.
   */
  const upcomingReleases = activeBookings
    .filter((booking) => (
      booking.status === 'recorded'
      || (booking.status === 'published' && Boolean(booking.publish_date) && !isRecentlyLive(booking.publish_date) && isUpcoming(booking.publish_date))
    ))
    .filter((booking) => !booking.publish_date || isUpcoming(booking.publish_date))
    .sort((a, b) => String(a.publish_date || '9999').localeCompare(String(b.publish_date || '9999')))
    .slice(0, 4)

  // Undefined until the overview loads — the switch must not assert ON for a
  // client whose notifications are actually off during the load window.
  const emailUpdates = emailUpdatesOverride
    ?? (overview ? overview.profile.notifications_enabled !== false : false)

  const review = overview?.review ?? null
  const pitchProfile = overview?.pitch_profile ?? null
  const mediaKitUrl = overview?.profile.media_kit_url ? safeExternalUrl(overview.profile.media_kit_url) : null
  const reviewHref = client?.dashboard_slug
    ? `/client/${encodeURIComponent(client.dashboard_slug)}?from=portal`
    : null
  /*
   * The first week: nothing booked and nothing to review yet. A row of zero
   * tiles over an empty list reads as a broken page; the true state is that
   * the team is still researching, and that is worth one card saying so.
   */
  const awaitingShortlist = Boolean(overview)
    && bookings.length === 0
    && (!review || review.total_visible === 0)

  /*
   * The value story, not just the activity story. The counts say how busy the
   * team has been; the combined audience of the shows actually secured says
   * what it was worth, and it is the number a client repeats to other people.
   * Confirmed shows only — a conversation is not yet reach.
   */
  const securedBookings = activeBookings.filter((booking) => bookingStage(booking) !== 'talking')
  const combinedAudience = compactNumber(
    securedBookings.reduce((total, booking) => total + (
      typeof booking.audience_size === 'number' && Number.isFinite(booking.audience_size) && booking.audience_size > 0
        ? booking.audience_size
        : 0
    ), 0),
  )

  // The same count the Outreach page draws from, so "hosts emailed" here and
  // "pitch sent" there can never be two different numbers.
  const journeyCounts = portalJourney(overview).counts
  const journeyStatus = portalJourneyStatus(journeyCounts)
  const journeySteps = portalJourneySteps(journeyCounts, review?.approved_count ?? 0)

  const latestLive = published
    .filter((booking) => isRecentlyLive(booking.publish_date))
    .sort((a, b) => String(b.publish_date).localeCompare(String(a.publish_date)))[0] ?? null
  const latestLiveEpisodeUrl = latestLive?.episode_url ? safeExternalUrl(latestLive.episode_url) : null

  /*
   * Only numbers that have happened, best outcome first. The combined audience
   * of secured shows rides on the secured tile rather than taking a tile of
   * its own.
   */
  const statTiles = dashboardStatTiles(journeyCounts).map((tile) => (
    tile.key === 'secured' && combinedAudience ? { ...tile, hint: `${combinedAudience} combined audience` } : tile
  ))
  const statGrid = statGridClasses(statTiles.length)

  const nextSteps = portalNextSteps(overview, { reviewHref })
  const teamContact = resolveTeamContact(client?.id)
  const activity = portalActivity(overview)
  const currentStepIndex = journeySteps.reduce((latest, step, index) => (step.reached ? index : latest), -1)
  const timingLine = stageTimingLine(currentStepIndex)
  const clientName = client?.name?.trim() || 'Client'

  return (
    <PortalLayout>
      <div className="space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-3xl font-bold tracking-tight">
              Welcome{client?.name ? `, ${client.name.split(' ')[0]}` : ''}
            </h1>
            <p className="mt-1 text-muted-foreground">
              {overview?.profile.dashboard_tagline || 'Here is where your podcast journey stands today.'}
            </p>
          </div>
          {mediaKitUrl && (
            <Button asChild variant="outline" size="sm">
              <a href={mediaKitUrl} target="_blank" rel="noreferrer">
                <Download className="mr-2 h-4 w-4" />Your media kit
              </a>
            </Button>
          )}
        </div>

        {/* A failed background refresh over data already on screen. One banner
            saying exactly that, instead of live-looking panels contradicted by
            a session-expired card halfway down the page. */}
        {overviewQuery.isError && overview && (
          <div role="status" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50/70 px-4 py-3 text-sm text-amber-900">
            <p>This page could not refresh, so you are looking at earlier data. If this keeps happening, sign in again.</p>
            <Button type="button" size="sm" variant="outline" onClick={() => void overviewQuery.refetch()}>
              <RefreshCw className="mr-2 h-3.5 w-3.5" />Try again
            </Button>
          </div>
        )}

        {/* The one thing to do next, above everything else. Shortlist review
            is one of its rules, so it no longer needs a card of its own. */}
        {overview && (
          <NextStepCard
            steps={nextSteps}
            readOnly={readOnly}
            contact={teamContact}
            clientName={clientName}
            onOpenBooking={setDetailBooking}
          />
        )}
        {reviewHref && review && review.awaiting_count === 0 && review.total_visible > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-card px-4 py-3 text-sm shadow-sm">
            <p className="flex items-center gap-2 text-muted-foreground">
              <CheckCircle2 className="h-4 w-4 text-emerald-600" />
              Shortlist reviewed: {review.approved_count} {review.approved_count === 1 ? 'pick' : 'picks'}. New shows appear here first.
            </p>
            <a className="font-medium text-primary hover:underline" href={reviewHref}>
              Open your shortlist
            </a>
          </div>
        )}

        {awaitingShortlist && (
          <Card>
            <CardContent className="flex flex-col items-center gap-3 px-6 py-10 text-center">
              <Sparkles className="h-8 w-8 text-muted-foreground" />
              <p className="text-lg font-semibold">Your shortlist is being prepared</p>
              <p className="max-w-md text-sm leading-6 text-muted-foreground">
                {brandName} is researching shows that fit you; you will get an email when they are ready to review.
                Meanwhile, the Resources tab has prep material.
              </p>
            </CardContent>
          </Card>
        )}

        {/* The moment this whole service works toward, while it is still news.
            Quiet on purpose: artwork, the fact, and the two things a client
            actually does with a live episode — listen to it and send it on. */}
        {latestLive && (
          <Card className="border-emerald-200/70 bg-emerald-50/40">
            <CardContent className="flex flex-wrap items-center gap-4 p-5">
              {latestLive.podcast_image_url ? (
                <img src={latestLive.podcast_image_url} alt="" loading="lazy" className="h-16 w-16 shrink-0 rounded-xl border object-cover" />
              ) : (
                <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-xl border bg-background">
                  <Radio className="h-6 w-6 text-emerald-700" />
                </div>
              )}
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold uppercase tracking-wide text-emerald-700">New episode live</p>
                <p className="mt-0.5 truncate text-lg font-semibold">{latestLive.podcast_name}</p>
                <p className="text-sm text-muted-foreground">
                  {[latestLive.host_name ? `Hosted by ${latestLive.host_name}` : null, displayDate(latestLive.publish_date)].filter(Boolean).join(' · ')}
                </p>
              </div>
              <div className="flex shrink-0 flex-wrap items-center gap-2">
                {latestLiveEpisodeUrl && (
                  <>
                    <Button asChild size="sm">
                      <a href={latestLiveEpisodeUrl} target="_blank" rel="noreferrer">
                        <Headphones className="mr-2 h-4 w-4" />Listen
                      </a>
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        /*
                         * Guarded, because portal links get opened in in-app
                         * browsers that lack the clipboard API even over
                         * https — and the property access throws before any
                         * .then could catch it, leaving the tap with no
                         * feedback at all.
                         */
                        if (!navigator.clipboard?.writeText) {
                          toast.error('Copying is blocked in this browser. Open the episode with Listen and share from there.')
                          return
                        }
                        navigator.clipboard.writeText(latestLiveEpisodeUrl).then(
                          () => toast.success('Episode link copied. Share it anywhere.'),
                          () => toast.error('The link could not be copied.'),
                        )
                      }}
                    >
                      Copy link
                    </Button>
                  </>
                )}
                <Button variant="ghost" size="sm" onClick={() => setDetailBooking(latestLive)}>Details</Button>
              </div>
            </CardContent>
          </Card>
        )}

        {/* Two columns on a wide screen (where things stand and the numbers on
            the left; the team and recent activity on the right). On a phone
            the wrappers dissolve so the team sits right below the tracker. */}
        {overview && !awaitingShortlist && (
          <div className="flex flex-col gap-6 lg:grid lg:grid-cols-3 lg:items-start">
            <div className="contents lg:col-span-2 lg:flex lg:flex-col lg:gap-6">
              {journeyStatus && (
                <div className="order-1 lg:order-none">
                  <JourneyStatusCard status={journeyStatus} steps={journeySteps} timing={timingLine} />
                </div>
              )}
              {/* Only once there is data to summarize, and only numbers above
                  zero: a confident 0 over an error card, or a row of zeros in
                  week one, both read as a broken page. */}
              {statTiles.length > 0 && (
                <div className={`order-3 lg:order-none ${statGrid.grid}`}>
                  {statTiles.map((tile, index) => (
                    <PortalStatTile key={tile.key} label={tile.label} value={tile.value} icon={tile.icon} hint={tile.hint} className={statGrid.item(index)} />
                  ))}
                </div>
              )}
            </div>
            <div className="contents lg:flex lg:flex-col lg:gap-6">
              {teamContact && (
                <div className="order-2 lg:order-none">
                  <TeamContactCard contact={teamContact} clientName={clientName} readOnly={readOnly} />
                </div>
              )}
              <div className="order-4 lg:order-none">
                <RecentActivityCard events={activity} />
              </div>
            </div>
          </div>
        )}
        {overview && awaitingShortlist && teamContact && (
          <TeamContactCard contact={teamContact} clientName={clientName} readOnly={readOnly} />
        )}

        {(upcomingRecordings.length > 0 || upcomingReleases.length > 0) && (
          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="flex items-center gap-2 text-base"><Mic2 className="h-4 w-4 text-muted-foreground" />Upcoming recordings</CardTitle>
              </CardHeader>
              <CardContent>
                {upcomingRecordings.length === 0 ? (
                  <p className="text-sm text-muted-foreground">Nothing scheduled right now.</p>
                ) : (
                  <ul className="divide-y">
                    {/* Edge trimming lives on the li, aimed at the button:
                        first:/last: on the button itself resolved against its
                        own li — where it is always the only child — so every
                        row lost its padding, not just the edges. */}
                    {upcomingRecordings.map((booking) => (
                      <li key={booking.id} className="[&:first-child>button]:pt-0 [&:last-child>button]:pb-0">
                        {/* The job before a recording is prep, and prep lives in
                            the details — a row that only stated the date left
                            the useful part unreachable from here. */}
                        <button
                          type="button"
                          onClick={() => setDetailBooking(booking)}
                          className="flex w-full items-center justify-between gap-3 py-2.5 text-left transition-colors hover:text-primary"
                        >
                          <span className="min-w-0 truncate text-sm font-medium">{booking.podcast_name}</span>
                          <span className="shrink-0 text-sm text-muted-foreground">
                            {displayDate(booking.recording_date || booking.scheduled_date) ?? 'Date coming'}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="flex items-center gap-2 text-base"><Radio className="h-4 w-4 text-muted-foreground" />Upcoming episode releases</CardTitle>
              </CardHeader>
              <CardContent>
                {upcomingReleases.length === 0 ? (
                  <p className="text-sm text-muted-foreground">Recorded episodes appear here while they await release.</p>
                ) : (
                  <ul className="divide-y">
                    {upcomingReleases.map((booking) => (
                      <li key={booking.id} className="[&:first-child>button]:pt-0 [&:last-child>button]:pb-0">
                        <button
                          type="button"
                          onClick={() => setDetailBooking(booking)}
                          className="flex w-full items-center justify-between gap-3 py-2.5 text-left transition-colors hover:text-primary"
                        >
                          <span className="min-w-0 truncate text-sm font-medium">{booking.podcast_name}</span>
                          <span className="shrink-0 text-sm text-muted-foreground">
                            {displayDate(booking.publish_date) ?? 'Release date coming'}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>
          </div>
        )}

        {!awaitingShortlist && (
        <Card>
          <CardHeader>
            <CardTitle>Your shows</CardTitle>
            <CardDescription>Every show on your journey, from first conversation to published episode.</CardDescription>
          </CardHeader>
          <CardContent>
            {/* The error card only when there is nothing better to show: a
                background refresh failing after data loaded used to put "your
                session may have expired" under panels still rendering the
                stale data; the banner above owns that state now. */}
            {overviewQuery.isLoading && !overview ? (
              <div className="flex min-h-40 items-center justify-center gap-2 text-muted-foreground">
                <Loader2 className="h-5 w-5 animate-spin" /> Loading your shows…
              </div>
            ) : overviewQuery.error && !overview ? (
              <div className="flex min-h-40 flex-col items-center justify-center gap-3 text-center">
                <p className="text-sm text-destructive">
                  We could not load your shows right now. Try again in a moment, or sign in again if it keeps happening.
                </p>
                <Button variant="outline" onClick={() => overviewQuery.refetch()}>
                  <RefreshCw className="mr-2 h-4 w-4" /> Try again
                </Button>
              </div>
            ) : bookings.length === 0 ? (
              <div className="flex min-h-40 flex-col items-center justify-center gap-2 rounded-xl border border-dashed bg-muted/20 px-6 py-8 text-center text-muted-foreground">
                <span className="flex h-12 w-12 items-center justify-center rounded-full bg-primary/10 text-primary">
                  <Headphones className="h-6 w-6" aria-hidden="true" />
                </span>
                <p className="mt-1 font-medium text-foreground">No shows yet</p>
                {/* During outreach "no shows" is true and misleading at once:
                    nothing is booked, and a great deal is under way. */}
                {journeyCounts.inOutreach > 0 ? (
                  <p className="max-w-md text-sm">
                    A show appears here once a host starts a conversation about having you on.{' '}
                    {plural(journeyCounts.inOutreach, 'show')} {journeyCounts.inOutreach === 1 ? 'is' : 'are'} in outreach right now.{' '}
                    <Link to="/portal/outreach" className="font-medium text-primary hover:underline">See outreach</Link>
                  </p>
                ) : (
                  <p className="text-sm">They appear here as your team books them.</p>
                )}
              </div>
            ) : (
              <div className="divide-y">
                {sortedBookings.map((booking) => {
                  // "Live" next to a future date contradicts itself; until the
                  // date arrives the honest label is that it is coming.
                  const goesLiveSoon = booking.status === 'published'
                    && Boolean(booking.publish_date)
                    && !isRecentlyLive(booking.publish_date)
                    && isUpcoming(booking.publish_date)
                  const status = goesLiveSoon
                    ? { label: 'Goes live soon', className: 'bg-violet-50 text-violet-700 border-violet-200' }
                    : bookingStatus(booking)
                  const podcastUrl = booking.podcast_url ? safeExternalUrl(booking.podcast_url) : null
                  const episodeUrl = booking.episode_url ? safeExternalUrl(booking.episode_url) : null
                  const audience = compactNumber(booking.audience_size)
                  const date = displayDate(bookingDate(booking))
                  return (
                    <div key={booking.id} className="flex gap-3 py-4 first:pt-0 last:pb-0">
                      {booking.podcast_image_url ? (
                        <img
                          src={booking.podcast_image_url}
                          alt=""
                          loading="lazy"
                          className="h-12 w-12 shrink-0 rounded-lg border object-cover"
                        />
                      ) : (
                        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg border bg-muted/40">
                          <Headphones className="h-5 w-5 text-muted-foreground" />
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          {podcastUrl ? (
                            <a href={podcastUrl} target="_blank" rel="noreferrer" className="truncate font-medium hover:underline">
                              {booking.podcast_name}
                            </a>
                          ) : (
                            <p className="truncate font-medium">{booking.podcast_name}</p>
                          )}
                          <Badge variant="outline" className={`shrink-0 ${status.className}`}>{status.label}</Badge>
                        </div>
                        <p className="mt-0.5 text-sm text-muted-foreground">
                          {[booking.host_name ? `Hosted by ${booking.host_name}` : null, date].filter(Boolean).join(' · ') || 'Details coming soon'}
                        </p>
                        {(audience || booking.itunes_rating) && (
                          <p className="mt-1 flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                            {audience && <span className="inline-flex items-center gap-1"><Headphones className="h-3 w-3" />{audience} listeners</span>}
                            {booking.itunes_rating && (
                              <span className="inline-flex items-center gap-1">
                                <Star className="h-3 w-3 text-amber-500" />{Number(booking.itunes_rating).toFixed(1)}
                              </span>
                            )}
                          </p>
                        )}
                      </div>
                      <div className="flex shrink-0 items-center gap-2 self-center">
                        {episodeUrl && (
                          <Button asChild variant="outline" size="sm">
                            <a href={episodeUrl} target="_blank" rel="noreferrer">
                              Listen<ExternalLink className="ml-2 h-3.5 w-3.5" />
                            </a>
                          </Button>
                        )}
                        <Button variant="ghost" size="sm" onClick={() => setDetailBooking(booking)}>
                          Details
                        </Button>
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </CardContent>
        </Card>
        )}

        {pitchProfile && (
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2"><Sparkles className="h-4 w-4 text-muted-foreground" />Your guest profile</CardTitle>
              <CardDescription>The approved story your team uses when pitching you to hosts.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {pitchProfile.professional_bio && (
                <p className="text-sm leading-6 text-foreground/90">{pitchProfile.professional_bio}</p>
              )}
              {pitchProfile.key_messages.length > 0 && (
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Key messages</p>
                  <ul className="mt-2 flex flex-wrap gap-1.5">
                    {pitchProfile.key_messages.map((message, index) => (
                      <li key={`${index}-${message.slice(0, 40)}`} className="rounded-full border bg-muted/20 px-3 py-1 text-xs">{message}</li>
                    ))}
                  </ul>
                </div>
              )}
              {pitchProfile.talking_points.length > 0 && (
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Talking points</p>
                  <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-foreground/90">
                    {pitchProfile.talking_points.map((point, index) => <li key={`${index}-${point.slice(0, 40)}`}>{point}</li>)}
                  </ul>
                </div>
              )}
            </CardContent>
          </Card>
        )}
        <Card>
          <CardContent className="flex flex-wrap items-center justify-between gap-4 py-5">
            <div>
              <p className="text-sm font-medium">Email updates</p>
              <p className="text-sm text-muted-foreground">
                We email you when new shows are ready to review, a recording is booked, and an episode goes live.
              </p>
            </div>
            <Switch
              checked={emailUpdates}
              disabled={readOnly || notificationsMutation.isPending || !client?.id || !overview}
              onCheckedChange={(next) => notificationsMutation.mutate(next)}
              aria-label="Email updates"
            />
          </CardContent>
        </Card>
      </div>
      {/* onRemoved, as the Calendar page already does: without the refetch a
          removed event stayed on screen for the staleTime window, reopenable
          and offering a second "successful" delete of a row already gone. */}
      <BookingDetailDialog
        booking={detailBooking}
        onOpenChange={(open) => { if (!open) setDetailBooking(null) }}
        onRemoved={() => void overviewQuery.refetch()}
      />
    </PortalLayout>
  )
}
