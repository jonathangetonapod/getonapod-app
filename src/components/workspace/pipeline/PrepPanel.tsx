import { CalendarPlus, Check, Download, Loader2, Pencil, Podcast } from 'lucide-react'
import { activitiesFromItems, activityCalendarEvent, formatDay } from '@/components/workspace/clientActivity'
import { googleCalendarUrl, icsDownloadHref, icsFileName } from '@/lib/calendarLinks'
import type { ClientPodcastSystemClient, ClientPodcastSystemItem } from '@/services/clientPodcastSystem'
import { PipelinePanel } from './PipelinePanel'
import { PodcastArt } from './PodcastArt'

interface PrepPanelProps {
  item: ClientPodcastSystemItem
  client: ClientPodcastSystemClient | null
  canManage: boolean
  /** A save is on its way; the buttons wait for its answer. */
  saving: boolean
  onMarkPrep: (item: ClientPodcastSystemItem, sent: boolean) => void
  onUpdatePlacement: (item: ClientPodcastSystemItem) => void
  onOpenItem: (itemId: string) => void
  onClose: () => void
}

/**
 * Getting a client ready for a recording. Opening it changes nothing; prep is
 * marked sent only by the button, and only once the save has come back.
 */
export const PrepPanel = ({ item, client, canManage, saving, onMarkPrep, onUpdatePlacement, onOpenItem, onClose }: PrepPanelProps) => {
  const booking = item.booking
  const recording = activitiesFromItems([item]).find((activity) => activity.kind === 'recording') ?? null
  const event = recording && !recording.cancelled ? activityCalendarEvent(recording) : null
  const googleUrl = event ? googleCalendarUrl(event) : null
  const icsHref = event ? icsDownloadHref(event) : null
  const host = booking?.host_name || item.podcast.host_name
  const sent = Boolean(booking?.prep_sent)
  return (
    <PipelinePanel title="Prep client" description={`Recording prep for ${item.client.name} on ${item.podcast.name}.`} onClose={onClose} testId="pipeline-prep-panel">
      <div className="ppl-hero">
        <PodcastArt imageUrl={item.podcast.image_url} />
        <div>
          <h3>{item.podcast.name}</h3>
          <small>{[item.client.name, client?.contact_person].filter(Boolean).join(' · ')}</small>
        </div>
      </div>
      <div className="ppl-block">
        <h3>{recording ? formatDay(recording.day) : 'No recording date yet'}</h3>
        <small>{host ? `Recording with ${host}` : 'No host name saved'}</small>
        <div className="ppl-rule" />
        <small>Prep</small>
        {sent ? 'Marked as sent' : 'Not marked as sent'}
        {booking?.notes && (
          <>
            <div className="ppl-rule" />
            <small>Placement notes</small>
            <span style={{ whiteSpace: 'pre-line' }}>{booking.notes}</span>
          </>
        )}
      </div>
      {canManage && booking ? (
        <>
          <p>Mark prep as sent once you have shared it with the client. This records the status on the placement; it does not send an email.</p>
          <button type="button" className="ppl-btn ppl-primary" disabled={saving} onClick={() => onMarkPrep(item, !sent)}>
            {saving ? <Loader2 aria-hidden="true" className="animate-spin" /> : <Check aria-hidden="true" />}
            {sent ? 'Reopen prep' : 'Mark prep as sent'}
          </button>
        </>
      ) : (
        <div className="ppl-hint">Owners and admins record when prep has been sent.</div>
      )}
      {(googleUrl || icsHref) && (
        <div className="ppl-flex">
          {googleUrl && <a className="ppl-btn ppl-outline" href={googleUrl} target="_blank" rel="noreferrer"><CalendarPlus aria-hidden="true" size={17} />Google Calendar</a>}
          {icsHref && <a className="ppl-btn ppl-outline" href={icsHref} download={icsFileName(event!.title, recording!.day)}><Download aria-hidden="true" size={17} />Download .ics</a>}
        </div>
      )}
      {canManage && (
        <button type="button" className="ppl-btn ppl-outline" disabled={saving} onClick={() => onUpdatePlacement(item)}>
          <Pencil aria-hidden="true" size={17} />Update placement
        </button>
      )}
      <button type="button" className="ppl-btn ppl-outline" onClick={() => onOpenItem(item.id)}>
        <Podcast aria-hidden="true" size={17} />Podcast details
      </button>
    </PipelinePanel>
  )
}
