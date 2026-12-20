import { Link } from 'react-router-dom'
import { CalendarClock, CircleCheck, ClipboardList, ListChecks, OctagonAlert, Radio, Search } from 'lucide-react'
import { ClientMark } from '@/components/workspace/clients/ClientMark'
import { safeExternalUrl } from '@/lib/externalUrl'
import { PodcastArt } from './PodcastArt'
import { actionHref, type PipelineAction } from './pipelineRollup'

/** Rows shown before View all. */
export const QUEUE_PREVIEW = 3

function reasonIcon(action: PipelineAction) {
  if (action.blocking) return OctagonAlert
  if (action.kind === 'booked') return CalendarClock
  if (action.kind === 'recorded') return Radio
  if (action.kind === 'review') return ListChecks
  return action.id.endsWith(':first-podcasts') ? Search : ClipboardList
}

const QueueRow = ({
  action,
  baseHref,
  onAct,
}: {
  action: PipelineAction
  baseHref: string
  onAct: (action: PipelineAction) => void
}) => {
  const { client, item } = action
  // A show's own row leads with the show; work on the client leads with the client.
  const heading = item ? item.podcast.name : client.name
  const sub = item ? client.name : client.contact_person || client.email || action.title
  const Icon = reasonIcon(action)
  const href = actionHref(action, baseHref)
  // Starts with the visible words, so speech control can say what it sees.
  const label = `${action.verb}: ${action.title} for ${client.name}${action.blocking ? ' (blocking)' : ''}`
  const mark = item
    ? <PodcastArt imageUrl={item.podcast.image_url} />
    : <ClientMark name={client.name} imageUrl={safeExternalUrl(client.photo_url || '')} />
  const title = (
    <>
      {mark}
      <span className="ppl-crop">
        <strong title={heading}>{heading}</strong>
        <small className="ppl-crop">{sub}</small>
      </span>
    </>
  )
  return (
    <li className="ppl-task" data-action-id={action.id}>
      {href
        ? <Link to={href} className="ppl-btn ppl-tasktitle" tabIndex={-1} aria-hidden="true">{title}</Link>
        : <button type="button" className="ppl-btn ppl-tasktitle" tabIndex={-1} aria-hidden="true" onClick={() => onAct(action)}>{title}</button>}
      <div className="ppl-reason" data-overdue={Boolean(action.overdueDays)} title={action.detail}>
        <Icon aria-hidden="true" size={16} />
        <span className="ppl-crop">{action.reason}</span>
      </div>
      {href
        ? <Link to={href} className="ppl-btn ppl-action" data-blocking={action.blocking} aria-label={label}>{action.verb}</Link>
        : <button type="button" className="ppl-btn ppl-action" data-blocking={action.blocking} aria-label={label} onClick={() => onAct(action)}>{action.verb}</button>}
    </li>
  )
}

/**
 * The page's one list of what to do next, earliest deadline first. Three rows
 * until View all; a row leaves only when the record behind it has changed.
 */
export const AttentionQueue = ({
  queue,
  baseHref,
  expanded,
  onExpandedChange,
  onAct,
}: {
  queue: PipelineAction[]
  baseHref: string
  expanded: boolean
  onExpandedChange: (expanded: boolean) => void
  /** A row that works on a shortlist record: its prep panel or its details. */
  onAct: (action: PipelineAction) => void
}) => (
  <section id="pipeline-attention" className="ppl-priorities" aria-labelledby="pipeline-attention-heading">
    <div className="ppl-sectionhead">
      <h2 id="pipeline-attention-heading">
        Needs attention <span className="ppl-pill" aria-label={`${queue.length} ${queue.length === 1 ? 'action' : 'actions'}`}>{queue.length}</span>
      </h2>
      {queue.length > QUEUE_PREVIEW && (
        <button type="button" className="ppl-btn ppl-linky" aria-expanded={expanded} onClick={() => onExpandedChange(!expanded)}>
          {expanded ? 'Show less' : `View all ${queue.length}`}
        </button>
      )}
    </div>
    {queue.length === 0 ? (
      <div className="ppl-empty">
        <CircleCheck aria-hidden="true" size={24} />
        <h3>You’re all caught up</h3>
        <small>No outstanding prep, review or shortlist work for the selected clients.</small>
      </div>
    ) : (
      <ul className="ppl-box">
        {(expanded ? queue : queue.slice(0, QUEUE_PREVIEW)).map((action) => (
          <QueueRow key={action.id} action={action} baseHref={baseHref} onAct={onAct} />
        ))}
      </ul>
    )}
  </section>
)
