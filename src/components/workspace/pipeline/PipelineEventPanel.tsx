import { ArrowRight, CalendarPlus, ChevronRight, Download, ExternalLink } from 'lucide-react'
import { activityCalendarEvent, formatDay, type CalendarActivity } from '@/components/workspace/clientActivity'
import { googleCalendarUrl, icsDownloadHref, icsFileName } from '@/lib/calendarLinks'
import { safeExternalUrl } from '@/lib/externalUrl'
import { PipelinePanel } from './PipelinePanel'
import { PodcastArt } from './PodcastArt'
import { CALENDAR_KIND_LABELS, CALENDAR_KIND_TINT, type CalendarEntry } from './pipelineCalendarView'

/** 'conversation_started' reads as a column name; nobody says that out loud. */
const humanize = (value: string): string => {
  const words = value.replace(/_/gu, ' ').trim()
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : ''
}

const compactNumber = (value: number | null): string | null => (
  typeof value === 'number' && Number.isFinite(value) && value > 0
    ? Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 }).format(value)
    : null
)

const ActivityRow = ({ activity, onSelect }: { activity: CalendarActivity; onSelect: (activity: CalendarActivity) => void }) => (
  <button type="button" className="ppl-btn ppl-entry" onClick={() => onSelect(activity)}>
    <PodcastArt imageUrl={activity.podcastImage} />
    <span className="ppl-crop">
      <strong>{activity.podcastName}</strong>
      <small>{activity.clientName} · {CALENDAR_KIND_LABELS[activity.kind]}{activity.cancelled ? ' · Cancelled' : ''}</small>
    </span>
    <ChevronRight aria-hidden="true" size={16} />
  </button>
)

interface PipelineEventPanelProps {
  /** A day's outreach for one client, listed; or null when one event is open. */
  batch: CalendarEntry | null
  activity: CalendarActivity | null
  /** Everything else on the same day, so a busy day can be walked. */
  sameDay: CalendarActivity[]
  onSelect: (activity: CalendarActivity) => void
  onOpenItem: (itemId: string) => void
  onClose: () => void
}

/**
 * A calendar entry, opened: which show, whose date, whether it still stands,
 * and a way into the reader's own calendar. Placement dates are days, not
 * moments, so what is exported is an all-day event.
 */
export const PipelineEventPanel = ({ batch, activity, sameDay, onSelect, onOpenItem, onClose }: PipelineEventPanelProps) => {
  if (batch && !activity) {
    return (
      <PipelinePanel title="Outreach sent" description={`Outreach for ${batch.activity.clientName} on ${formatDay(batch.day)}.`} onClose={onClose} testId="pipeline-event-panel">
        <div>
          <h3>{batch.activity.clientName}</h3>
          <small>{formatDay(batch.day)} · {batch.activities.length} {batch.activities.length === 1 ? 'show' : 'shows'}</small>
        </div>
        <div>{batch.activities.map((entry) => <ActivityRow key={entry.id} activity={entry} onSelect={onSelect} />)}</div>
      </PipelinePanel>
    )
  }
  if (!activity) return null
  const event = activityCalendarEvent(activity)
  // A cancelled recording is still worth reading; exporting it is an event
  // somebody then has to delete by hand.
  const googleUrl = activity.cancelled ? null : googleCalendarUrl(event)
  const icsHref = activity.cancelled ? null : icsDownloadHref(event)
  const showUrl = safeExternalUrl(activity.podcastUrl || '')
  const episodeUrl = safeExternalUrl(activity.episodeUrl || '')
  const audience = compactNumber(activity.audienceSize)
  const others = sameDay.filter((entry) => entry.id !== activity.id)
  return (
    <PipelinePanel title="Podcast details" description={`${CALENDAR_KIND_LABELS[activity.kind]}: ${activity.podcastName} for ${activity.clientName}.`} onClose={onClose} testId="pipeline-event-panel">
      <div className="ppl-hero">
        <PodcastArt imageUrl={activity.podcastImage} />
        <div>
          <h3>{activity.podcastName}</h3>
          <small>{[activity.clientName, activity.hostName ? `Hosted by ${activity.hostName}` : null].filter(Boolean).join(' · ')}</small>
        </div>
      </div>
      <div className="ppl-block">
        <div className="ppl-spread">
          <h3 style={{ margin: 0 }}>{formatDay(activity.day)}</h3>
          <span className={`ppl-tiny ${CALENDAR_KIND_TINT[activity.kind]}`}>{CALENDAR_KIND_LABELS[activity.kind]}</span>
        </div>
        <small>{activity.cancelled ? 'Cancelled. The date is kept for the record.' : 'All-day. Placement dates carry no clock time.'}</small>
        <div className="ppl-rule" />
        <small>Stage</small>
        {humanize(activity.stage)}{activity.bookingStatus ? ` · Placement ${humanize(activity.bookingStatus).toLowerCase()}` : ''}
        {audience && (<><div className="ppl-rule" /><small>Audience</small>{audience} listeners</>)}
        {activity.kind === 'outreach' && activity.campaign && (
          <><div className="ppl-rule" /><small>Campaign</small>{humanize(activity.campaign.status)} · {activity.campaign.openCount} opens · {activity.campaign.replyCount} replies</>
        )}
        {activity.nextAction && (<><div className="ppl-rule" /><small>Next action</small>{activity.nextAction}</>)}
        {activity.notes && (<><div className="ppl-rule" /><small>Notes</small><span style={{ whiteSpace: 'pre-line' }}>{activity.notes}</span></>)}
      </div>
      {(googleUrl || icsHref) && (
        <div>
          <small style={{ marginBottom: 8 }}>Add to calendar</small>
          <div className="ppl-flex">
            {googleUrl && <a className="ppl-btn ppl-outline" href={googleUrl} target="_blank" rel="noreferrer"><CalendarPlus aria-hidden="true" size={17} />Google Calendar</a>}
            {icsHref && <a className="ppl-btn ppl-outline" href={icsHref} download={icsFileName(event.title, activity.day)}><Download aria-hidden="true" size={17} />Download .ics</a>}
          </div>
        </div>
      )}
      <button type="button" className="ppl-btn ppl-primary" onClick={() => onOpenItem(activity.itemId)}>
        Open placement<ArrowRight aria-hidden="true" />
      </button>
      {(episodeUrl || showUrl) && (
        <div className="ppl-flex">
          {episodeUrl && <a className="ppl-btn ppl-outline" href={episodeUrl} target="_blank" rel="noreferrer">Listen<ExternalLink aria-hidden="true" size={16} /></a>}
          {showUrl && <a className="ppl-btn ppl-outline" href={showUrl} target="_blank" rel="noreferrer">Visit show<ExternalLink aria-hidden="true" size={16} /></a>}
        </div>
      )}
      {others.length > 0 && (
        <div>
          <small>Also on this day</small>
          {others.map((entry) => <ActivityRow key={entry.id} activity={entry} onSelect={onSelect} />)}
        </div>
      )}
    </PipelinePanel>
  )
}
