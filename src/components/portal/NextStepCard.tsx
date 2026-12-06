import { useState } from 'react'
import { ArrowRight, CheckCircle2 } from 'lucide-react'

import { guardPreviewClick, mailtoHref } from '@/components/portal/portalActions'
import { Button } from '@/components/ui/button'
import { safeExternalUrl } from '@/lib/externalUrl'
import type { PortalTeamContact } from '@/lib/portalConfig'
import { NOTHING_NEEDED, type PortalNextStep } from '@/lib/portalNextStep'
import type { PortalExperienceBooking } from '@/services/clientPortal'

interface NextStepCardProps {
  steps: PortalNextStep[]
  readOnly: boolean
  contact: PortalTeamContact | null
  clientName: string
  onOpenBooking: (booking: PortalExperienceBooking) => void
}

interface StepActionProps extends Omit<NextStepCardProps, 'steps'> {
  step: PortalNextStep
  primary: boolean
}

/*
 * One button per step. Confirming a time is a message to the team when there
 * is a contact to send it to; otherwise, like prep, it opens the show details.
 */
const StepAction = ({ step, primary, readOnly, contact, clientName, onOpenBooking }: StepActionProps) => {
  const variant = primary ? 'default' : 'outline'
  const size = primary ? 'default' : 'sm'
  const external = step.href ? safeExternalUrl(step.href) : null
  const link = (href: string, newTab: boolean) => (
    <Button asChild variant={variant} size={size} className="shrink-0">
      <a
        href={href}
        {...(newTab ? { target: '_blank', rel: 'noreferrer' } : {})}
        onClick={(event) => { guardPreviewClick(readOnly, event) }}
      >
        {step.actionLabel}
        {primary && <ArrowRight className="ml-2 h-4 w-4" aria-hidden="true" />}
      </a>
    </Button>
  )
  if (step.kind === 'review_shortlist' && step.href) return link(step.href, false)
  if (step.kind === 'episode_live' && external) return link(external, true)
  if (step.kind === 'confirm_recording' && contact && step.booking) {
    return link(mailtoHref(contact.email, `${clientName}: recording time for ${step.booking.podcast_name}`), false)
  }
  return (
    <Button
      type="button"
      variant={variant}
      size={size}
      className="shrink-0"
      onClick={(event) => {
        if (guardPreviewClick(readOnly, event)) return
        if (step.booking) onOpenBooking(step.booking)
      }}
    >
      {step.actionLabel}
      {primary && <ArrowRight className="ml-2 h-4 w-4" aria-hidden="true" />}
    </Button>
  )
}

/**
 * The first thing on the dashboard: the one thing to do next, or a plain
 * statement that nothing is needed. Anything else that qualifies waits behind
 * a quiet "+n more", in the same priority order.
 */
export const NextStepCard = ({ steps, ...rest }: NextStepCardProps) => {
  const [expanded, setExpanded] = useState(false)
  const [first, ...more] = steps

  if (!first) {
    return (
      <section aria-labelledby="next-step-heading" className="rounded-2xl border bg-card p-5 shadow-sm">
        <p id="next-step-heading" className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Your next step</p>
        <p className="mt-2 flex items-start gap-2 text-base font-medium">
          <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" aria-hidden="true" />
          {NOTHING_NEEDED}
        </p>
      </section>
    )
  }

  return (
    <section aria-labelledby="next-step-heading" className="rounded-2xl border border-primary/30 bg-primary/5 p-5 shadow-sm">
      <p id="next-step-heading" className="text-xs font-semibold uppercase tracking-wide text-primary">Your next step</p>
      <div className="mt-2 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <p className="text-lg font-semibold leading-snug">{first.title}</p>
          <p className="mt-1 text-sm leading-6 text-muted-foreground">{first.detail}</p>
        </div>
        <StepAction step={first} primary {...rest} />
      </div>
      {more.length > 0 && (
        <div className="mt-4 border-t border-primary/10 pt-3">
          {expanded ? (
            <ul className="space-y-3" aria-label="More next steps">
              {more.map((step) => (
                <li key={step.key} className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <p className="min-w-0 text-sm font-medium">{step.title}</p>
                  <StepAction step={step} primary={false} {...rest} />
                </li>
              ))}
            </ul>
          ) : (
            <button
              type="button"
              onClick={() => setExpanded(true)}
              aria-expanded={false}
              className="rounded text-sm font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
            >
              +{more.length} more
            </button>
          )}
        </div>
      )}
    </section>
  )
}
