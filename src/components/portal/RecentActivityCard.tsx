import { Link } from 'react-router-dom'

import { activityDateLabel, type PortalActivityEvent } from '@/lib/portalActivity'

interface RecentActivityCardProps {
  events: PortalActivityEvent[]
  now?: Date
}

/** The last few things that happened, newest first. */
export const RecentActivityCard = ({ events, now = new Date() }: RecentActivityCardProps) => (
  <section aria-labelledby="activity-heading" className="rounded-2xl border bg-card p-5 shadow-sm">
    <h2 id="activity-heading" className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Recent activity</h2>
    {events.length === 0 ? (
      <p className="mt-3 text-sm text-muted-foreground">Activity will show up here as hosts respond.</p>
    ) : (
      <ol className="mt-3 space-y-3">
        {events.map((event) => (
          <li key={event.key} className="text-sm">
            <p className="font-medium leading-snug">{event.text}</p>
            <p className="text-xs text-muted-foreground">
              <time dateTime={event.at.toISOString()}>{activityDateLabel(event.at, now)}</time>
            </p>
          </li>
        ))}
      </ol>
    )}
    <Link
      to="/portal/outreach"
      className="mt-4 inline-block rounded text-sm font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
    >
      See all activity
    </Link>
  </section>
)
