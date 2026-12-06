import { useEffect, useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { CalendarPlus, CheckCircle2, Circle, ExternalLink, Headphones, Loader2, Star, Trash2 } from 'lucide-react'
import { toast } from 'sonner'

import { compactNumber } from '@/lib/compactNumber'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { useClientPortal } from '@/contexts/ClientPortalContext'
import { usePortalReadOnly } from '@/hooks/usePortalReadOnly'
import { guardPreviewClick } from '@/components/portal/portalActions'
import { PrepKit } from '@/components/portal/PrepKit'
import { ShareKit } from '@/components/portal/ShareKit'
import { googleCalendarUrl, icsDownloadHref, icsFileName } from '@/lib/calendarLinks'
import { safeExternalUrl } from '@/lib/externalUrl'
import { PLACEMENT_STATUS_LABELS, PORTAL_SHOW_STAGE_LABELS } from '@/lib/placementStatus'
import { bookingStage } from '@/lib/portalJourney'
import { ratingText } from '@/lib/portalPrepKit'
import { removePortalCalendarEvent, type PortalExperienceBooking } from '@/services/clientPortal'

const displayDate = (value: string | null | undefined) => {
  if (!value) return null
  const date = new Date(`${value}T00:00:00`)
  return Number.isNaN(date.getTime())
    ? null
    : date.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })
}

interface TimelineStep {
  label: string
  date: string | null
  done: boolean
}

const timelineSteps = (booking: PortalExperienceBooking): TimelineStep[] => {
  const reached = (statuses: string[]) => statuses.includes(booking.status)
  // The journey starts when the host replies, not when a date is set — a
  // conversation in progress should read as real progress, not an empty row.
  return [
    {
      label: PLACEMENT_STATUS_LABELS.conversation_started,
      date: null,
      done: reached(['conversation_started', 'in_progress', 'booked', 'recorded', 'published']),
    },
    // A date agreed in conversation is progress worth showing before the
    // final confirmation, as it is everywhere else in the portal.
    {
      label: PORTAL_SHOW_STAGE_LABELS.planned,
      date: null,
      done: reached(['booked', 'recorded', 'published']) || bookingStage(booking) === 'planned',
    },
    { label: PLACEMENT_STATUS_LABELS.booked, date: booking.scheduled_date, done: reached(['booked', 'recorded', 'published']) },
    { label: 'Recording', date: booking.recording_date, done: reached(['recorded', 'published']) },
    { label: 'Episode live', date: booking.publish_date, done: reached(['published']) },
  ]
}

const FIRST_STEP = PLACEMENT_STATUS_LABELS.conversation_started

// Only real, still-relevant dates are worth offering: a cancelled placement or
// an unset date would export an event the client then has to delete by hand.
const calendarTargets = (booking: PortalExperienceBooking): Array<{ key: string; label: string; day: string }> => {
  if (booking.status === 'cancelled') return []
  const recording = isoDay(booking.recording_date || booking.scheduled_date)
  const release = isoDay(booking.publish_date)
  return [
    ...(recording ? [{ key: 'recording', label: 'Recording', day: recording }] : []),
    ...(release ? [{ key: 'release', label: 'Episode live', day: release }] : []),
  ]
}

const isoDay = (value: string | null | undefined): string | null => {
  if (!value) return null
  return /^\d{4}-\d{2}-\d{2}/u.test(value) ? value.slice(0, 10) : null
}

interface BookingDetailDialogProps {
  booking: PortalExperienceBooking | null
  onOpenChange: (open: boolean) => void
  onRemoved?: () => void
  /** The client's own talking points, for the prep kit when a show has none. */
  talkingPoints?: string[]
}

export function BookingDetailDialog({ booking, onOpenChange, onRemoved, talkingPoints }: BookingDetailDialogProps) {
  const { client } = useClientPortal()
  const readOnly = usePortalReadOnly()
  const [confirmingRemove, setConfirmingRemove] = useState(false)
  /*
   * Disarmed whenever the booking on screen changes, including to nothing.
   * The dialog component never unmounts, so an armed "Confirm remove" for one
   * booking survived a dismissal and waited for the next booking opened — one
   * tap, on a phone, deleted a different event with no confirmation at all.
   */
  useEffect(() => {
    setConfirmingRemove(false)
  }, [booking?.id])
  const removeMutation = useMutation({
    mutationFn: () => removePortalCalendarEvent(client!.id, booking!.id),
    onSuccess: () => {
      toast.success('Removed from your calendar.')
      setConfirmingRemove(false)
      onRemoved?.()
      onOpenChange(false)
    },
    onError: (error) => {
      toast.error(error instanceof Error ? error.message : 'That event could not be removed.')
    },
  })
  const podcastUrl = booking?.podcast_url ? safeExternalUrl(booking.podcast_url) : null
  const episodeUrl = booking?.episode_url ? safeExternalUrl(booking.episode_url) : null
  const audience = booking ? compactNumber(booking.audience_size) : null
  const stage = booking && booking.status !== 'cancelled' ? bookingStage(booking) : null
  const prepStage = stage === 'planned' || stage === 'booked' ? stage : null

  return (
    <Dialog open={Boolean(booking)} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-lg overflow-y-auto">
        {booking && (
          <>
            <DialogHeader>
              <div className="flex items-start gap-3">
                {booking.podcast_image_url ? (
                  <img src={booking.podcast_image_url} alt="" className="h-14 w-14 shrink-0 rounded-lg border object-cover" />
                ) : (
                  <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-lg border bg-muted/40">
                    <Headphones className="h-6 w-6 text-muted-foreground" />
                  </div>
                )}
                <div className="min-w-0">
                  <DialogTitle className="text-left break-words">{booking.podcast_name}</DialogTitle>
                  <DialogDescription className="mt-1 text-left">
                    {booking.host_name ? `Hosted by ${booking.host_name}` : 'Show details'}
                  </DialogDescription>
                  {booking.status === 'cancelled' && (
                    <Badge variant="outline" className="mt-2 bg-muted text-muted-foreground">Cancelled</Badge>
                  )}
                </div>
              </div>
            </DialogHeader>

            {(audience || booking.rating || booking.episode_count) && (
              <div className="flex flex-wrap gap-3 text-xs text-muted-foreground">
                {audience && <span className="inline-flex items-center gap-1"><Headphones className="h-3.5 w-3.5" />{audience} listeners</span>}
                {booking.rating && (
                  <span className="inline-flex items-center gap-1"><Star className="h-3.5 w-3.5 text-amber-500" />{ratingText(booking.rating)}</span>
                )}
                {booking.episode_count ? <span>{booking.episode_count} episodes</span> : null}
              </div>
            )}

            {booking.status !== 'cancelled' && (
              <ol aria-label="Progress" className="space-y-3">
                {timelineSteps(booking).map((step) => (
                  <li key={step.label} className="flex items-start gap-3">
                    {step.done
                      ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
                      : <Circle className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground/40" aria-hidden="true" />}
                    <div>
                      <p className={`text-sm font-medium ${step.done ? '' : 'text-muted-foreground'}`}>
                        {step.label}
                        {/* The icon and its colour say done or not; say it in words too. */}
                        <span className="sr-only">{step.done ? ' (done)' : ' (not yet)'}</span>
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {displayDate(step.date)
                          ?? (step.label === FIRST_STEP
                            ? (step.done ? 'Your team is talking with this show' : 'Not started yet')
                            : step.label === PORTAL_SHOW_STAGE_LABELS.planned
                            ? (step.done ? 'A recording date is agreed' : 'Date coming soon')
                            : step.done ? 'Date not noted' : 'Date coming soon')}
                      </p>
                    </div>
                  </li>
                ))}
              </ol>
            )}

            {stage === 'published' && episodeUrl && (
              <ShareKit booking={booking} episodeUrl={episodeUrl} />
            )}

            {prepStage ? (
              <PrepKit booking={booking} stage={prepStage} fallbackTalkingPoints={talkingPoints} />
            ) : (
              <>
                {(booking.fit_reasons?.length ?? 0) > 0 && (
                  <div>
                    <p className="text-sm font-semibold">Why you are a fit</p>
                    <ul className="mt-1 list-disc space-y-1 pl-5 text-sm leading-6 text-muted-foreground">
                      {booking.fit_reasons!.map((reason) => <li key={reason}>{reason}</li>)}
                    </ul>
                  </div>
                )}
                {(booking.show_summary || booking.podcast_description) && (
                  <p className="max-h-32 overflow-y-auto text-sm leading-6 text-muted-foreground">{booking.show_summary || booking.podcast_description}</p>
                )}
              </>
            )}

            {booking.created_by_client && client?.id && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-muted/10 px-3 py-2">
                <p className="text-xs text-muted-foreground">You added this event.</p>
                <Button
                  type="button"
                  size="sm"
                  variant={confirmingRemove ? 'destructive' : 'ghost'}
                  disabled={removeMutation.isPending}
                  onClick={(event) => {
                    if (guardPreviewClick(readOnly, event)) return
                    if (confirmingRemove) removeMutation.mutate()
                    else setConfirmingRemove(true)
                  }}
                >
                  {removeMutation.isPending ? <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" /> : <Trash2 className="mr-2 h-3.5 w-3.5" />}
                  {confirmingRemove ? 'Confirm remove' : 'Remove'}
                </Button>
              </div>
            )}

            {calendarTargets(booking).length > 0 && (
              <div className="rounded-lg border bg-muted/10 p-3">
                <p className="text-xs font-medium text-muted-foreground">Save to your calendar app</p>
                <div className="mt-2 space-y-2">
                  {calendarTargets(booking).map((target) => {
                    const event = {
                      title: `${target.label}: ${booking.podcast_name}`,
                      day: target.day,
                      details: [
                        booking.host_name ? `Hosted by ${booking.host_name}` : '',
                        podcastUrl ? `Podcast: ${podcastUrl}` : '',
                      ].filter(Boolean).join('\n') || null,
                      uid: `${booking.id}:${target.key}`,
                    }
                    const googleUrl = googleCalendarUrl(event)
                    const icsHref = icsDownloadHref(event)
                    if (!googleUrl || !icsHref) return null
                    return (
                      <div key={target.key} className="flex flex-wrap items-center gap-2">
                        <Button asChild variant="outline" size="sm">
                          <a href={googleUrl} target="_blank" rel="noreferrer">
                            <CalendarPlus className="mr-2 h-3.5 w-3.5" />
                            {target.label}
                            <span className="ml-1.5 text-muted-foreground">{displayDate(target.day)}</span>
                          </a>
                        </Button>
                        {/* One Google link and one file: Apple Calendar,
                            Outlook and the rest all take an .ics. */}
                        <Button asChild variant="ghost" size="sm">
                          <a href={icsHref} download={icsFileName(event.title, target.day)}>
                            Apple / Outlook (.ics)
                          </a>
                        </Button>
                      </div>
                    )
                  })}
                </div>
                <p className="mt-2 text-[11px] text-muted-foreground">
                  The first button opens Google Calendar with the details filled in. The .ics file opens in Apple Calendar, Outlook and most other calendar apps.
                </p>
              </div>
            )}

            {(episodeUrl || podcastUrl) && (
              <div className="flex flex-wrap gap-2">
                {episodeUrl && (
                  <Button asChild size="sm">
                    <a href={episodeUrl} target="_blank" rel="noreferrer">Listen to your episode<ExternalLink className="ml-2 h-3.5 w-3.5" /></a>
                  </Button>
                )}
                {podcastUrl && (
                  <Button asChild variant="outline" size="sm">
                    <a href={podcastUrl} target="_blank" rel="noreferrer">Visit the podcast<ExternalLink className="ml-2 h-3.5 w-3.5" /></a>
                  </Button>
                )}
              </div>
            )}
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}
