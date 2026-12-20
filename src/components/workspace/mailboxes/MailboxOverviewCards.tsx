import { CircleCheck, Clock, Info, Send, TriangleAlert } from 'lucide-react'
import { timeZoneShortName, type MailboxOverview } from '@/lib/mailboxView'

interface MailboxOverviewCardsProps {
  overview: MailboxOverview
  timeZone?: string
  /** A working client is chosen, so "no mailboxes" means none for that client. */
  scoped: boolean
  onShowCoverage: () => void
  onReviewIssues: () => void
  onViewSending: () => void
}

function issueHint(overview: MailboxOverview, scoped: boolean): string {
  const blocked = overview.blockedIds.length
  const free = overview.blockedUnassigned
  if (blocked === 0) {
    if (overview.total === 0) return scoped ? 'This client has no mailboxes assigned.' : 'No mailboxes to report on.'
    return 'No sending errors reported.'
  }
  if (free === blocked) return blocked === 1 ? 'It also needs a client.' : `All ${free} are also unassigned.`
  if (free > 0) return `${free} also ${free === 1 ? 'needs' : 'need'} a client.`
  return blocked === 1 ? 'It has a client assigned.' : 'All have a client assigned.'
}

/**
 * The two answers an operator opens this page for: how much of today's
 * capacity is used, and what cannot send. Both describe every mailbox in the
 * client scope, whatever the list below is filtered to.
 */
export const MailboxOverviewCards = ({
  overview,
  timeZone,
  scoped,
  onShowCoverage,
  onReviewIssues,
  onViewSending,
}: MailboxOverviewCardsProps) => {
  const blocked = overview.blockedIds.length
  const zone = timeZoneShortName(timeZone)
  // "≥" when only some mailboxes reported: the true total can only be higher.
  const percentText = overview.sentToday === null
    ? 'No data'
    : overview.percent === null
      ? 'No limit set'
      : `${overview.partial ? '≥ ' : ''}${overview.percent}%`
  const lead = blocked
    ? `${blocked.toLocaleString()} ${blocked === 1 ? 'mailbox' : 'mailboxes'} can’t send`
    : overview.total
      ? 'All mailboxes can send'
      : 'No mailboxes'
  return (
    <section className="mbx-summary" aria-label="Sending overview">
      <div className="mbx-overview mbx-volume" data-testid="mailbox-capacity">
        <div className="mbx-label">
          <Send size={16} strokeWidth={1.75} aria-hidden="true" />Sent today
          <span className="mbx-tiny"><Clock size={14} strokeWidth={1.75} aria-hidden="true" />Resets at midnight{zone ? ` ${zone}` : ''}</span>
        </div>
        <div className="mbx-spread mbx-big">
          <div>
            {overview.sentToday === null
              ? <><span aria-hidden="true">—</span><span className="sr-only">No send counts reported</span></>
              : overview.sentToday.toLocaleString()}
            <span className="mbx-limit"> / {overview.capacity.toLocaleString()}</span>
          </div>
          <button type="button" className="mbx-btn mbx-pct" onClick={onShowCoverage} aria-label={`${percentText}. View sending volume and data coverage`}>
            {percentText}<Info size={14} strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>
        <div
          className="mbx-meter"
          role="progressbar"
          aria-label="Share of today’s sending capacity used"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={overview.percent ?? undefined}
          aria-valuetext={percentText}
        >
          <i style={{ width: `${overview.percent ?? 0}%` }} />
        </div>
      </div>
      <div className="mbx-overview mbx-issue" data-good={blocked === 0} data-testid="mailbox-status">
        <div className="mbx-label">
          {blocked
            ? <TriangleAlert size={17} strokeWidth={1.75} aria-hidden="true" />
            : <CircleCheck size={17} strokeWidth={1.75} aria-hidden="true" />}
          Sending status
          <span className="mbx-tiny">{overview.connected.toLocaleString()} of {overview.total.toLocaleString()} connected</span>
        </div>
        <div className="mbx-spread">
          <div>
            <h2>{lead}</h2>
            <small>{issueHint(overview, scoped)}</small>
          </div>
          {blocked > 0 && <button type="button" className="mbx-btn mbx-primary" onClick={onReviewIssues}>Review issues</button>}
          {blocked === 0 && overview.total > 0 && <button type="button" className="mbx-btn mbx-outline" onClick={onViewSending}>View sending</button>}
        </div>
      </div>
    </section>
  )
}
