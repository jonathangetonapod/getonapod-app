import { BookOpen, CalendarDays, CheckSquare, Lightbulb, Mic, Users } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'

import { usePortalGuestResources } from '@/hooks/usePortalGuestResources'
import { RECORDING_TECH_CHECKLIST } from '@/lib/portalConfig'
import { audienceSummary, prepGuides, prepTalkingPoints, recordingDayLabel } from '@/lib/portalPrepKit'
import type { PortalExperienceBooking } from '@/services/clientPortal'

interface PrepKitProps {
  booking: PortalExperienceBooking
  /** planned: a date agreed in conversation; booked: confirmed by the host. */
  stage: 'planned' | 'booked'
  /** The client's own talking points, used when the show has none of its own. */
  fallbackTalkingPoints?: string[]
  checklist?: string[]
}

const Section = ({ icon, title, children }: { icon: ReactNode; title: string; children: ReactNode }) => (
  <section className="space-y-1.5">
    <h4 className="flex items-center gap-2 text-sm font-semibold">{icon}{title}</h4>
    <div className="pl-6 text-sm leading-6 text-muted-foreground">{children}</div>
  </section>
)

const iconClass = 'h-4 w-4 shrink-0 text-primary'

/** Everything to read before a recording, in one place. */
export const PrepKit = ({ booking, stage, fallbackTalkingPoints, checklist = RECORDING_TECH_CHECKLIST }: PrepKitProps) => {
  const { data: resources } = usePortalGuestResources()
  const day = recordingDayLabel(booking.recording_date || booking.scheduled_date)
  const audience = audienceSummary(booking)
  const points = prepTalkingPoints(booking, fallbackTalkingPoints)
  const guides = prepGuides(resources)
  const about = booking.show_summary || booking.podcast_description
  // The dialog header already names the host; the publisher is new.
  const publisher = booking.publisher_name && booking.publisher_name !== booking.host_name ? booking.publisher_name : null

  return (
    <div className="space-y-4 rounded-xl border bg-muted/10 p-4" aria-labelledby="prep-kit-heading">
      <h3 id="prep-kit-heading" className="text-base font-semibold">Your prep kit</h3>

      <Section icon={<CalendarDays className={iconClass} aria-hidden="true" />} title="Recording">
        <p className="font-medium text-foreground">{day ?? 'Date coming soon'}</p>
        <p>
          {stage === 'planned'
            ? 'The date is agreed. The time is still to be confirmed.'
            : 'Confirmed by the host. Dates show in your own timezone.'}
        </p>
      </Section>

      {(about || publisher) && (
        <Section icon={<Mic className={iconClass} aria-hidden="true" />} title="About the show">
          {publisher && <p className="font-medium text-foreground">From {publisher}</p>}
          {about && <p className="max-h-32 overflow-y-auto">{about}</p>}
        </Section>
      )}

      {audience && (
        <Section icon={<Users className={iconClass} aria-hidden="true" />} title="Who listens">
          <p>{audience}</p>
        </Section>
      )}

      {(booking.fit_reasons?.length ?? 0) > 0 && (
        <Section icon={<Lightbulb className={iconClass} aria-hidden="true" />} title="Why you are a fit">
          <ul className="list-disc space-y-1 pl-4">
            {booking.fit_reasons!.map((reason) => <li key={reason}>{reason}</li>)}
          </ul>
        </Section>
      )}

      {points.length > 0 && (
        <Section icon={<Lightbulb className={iconClass} aria-hidden="true" />} title="Talking points">
          <ul className="space-y-2">
            {points.map((point) => (
              <li key={point.title}>
                <p className="font-medium text-foreground">{point.title}</p>
                {point.detail && <p>{point.detail}</p>}
              </li>
            ))}
          </ul>
        </Section>
      )}

      {checklist.length > 0 && (
        <Section icon={<CheckSquare className={iconClass} aria-hidden="true" />} title="Tech checklist">
          <ul className="list-disc space-y-1 pl-4">
            {checklist.map((item) => <li key={item}>{item}</li>)}
          </ul>
        </Section>
      )}

      {guides.length > 0 && (
        <Section icon={<BookOpen className={iconClass} aria-hidden="true" />} title="Guides to read first">
          <ul className="space-y-1">
            {guides.map((guide) => (
              <li key={guide.id}>
                <Link to={`/portal/resources?resource=${guide.id}`} className="font-medium text-primary hover:underline rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2">
                  {guide.title}
                </Link>
              </li>
            ))}
          </ul>
        </Section>
      )}
    </div>
  )
}
