import { useState } from 'react'
import { ChevronDown, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { formatIntakeDate, intakeEvents } from '@/lib/clientIntake'
import { onboardingStatusLabel } from '@/lib/onboardingActivity'
import type { OnboardingInstanceSummary } from '@/services/workspaceOnboarding'

export const IntakeActivityCard = ({ instance, now }: { instance: OnboardingInstanceSummary; now: number }) => {
  const events = intakeEvents(instance, now)
  return (
    <Card>
      <CardContent className="p-5 sm:p-6">
        <h2 className="text-lg font-semibold tracking-tight">Intake activity</h2>
        {events.length === 0 ? (
          <p className="mt-3 text-sm text-muted-foreground">No activity has been recorded yet.</p>
        ) : (
          <ol className="mt-4">
            {events.map((event, index) => (
              <li key={event.key} className={`relative ml-1 border-l pl-4 ${index === events.length - 1 ? 'border-transparent pb-0' : 'border-border pb-4'}`}>
                <span className="absolute -left-[4px] top-1.5 h-[7px] w-[7px] rounded-full bg-primary" aria-hidden="true" />
                <p className="text-sm font-medium">{event.label}</p>
                <p className="text-xs text-muted-foreground">
                  <time dateTime={new Date(event.at).toISOString()}>{formatIntakeDate(event.at)}</time>
                  {event.detail ? ` · ${event.detail}` : ''}
                </p>
              </li>
            ))}
          </ol>
        )}
      </CardContent>
    </Card>
  )
}

interface ArchivedProps {
  instances: OnboardingInstanceSummary[]
  canManage: boolean
  onView: (instance: OnboardingInstanceSummary) => void
  onPurge: (instance: OnboardingInstanceSummary) => void
}

/** Archived records stay readable here and never count as current. */
export const ArchivedIntakes = ({ instances, canManage, onView, onPurge }: ArchivedProps) => {
  const [open, setOpen] = useState(false)
  if (instances.length === 0) return null
  return (
    <Card>
      <Collapsible open={open} onOpenChange={setOpen}>
        <CollapsibleTrigger className="flex w-full items-center justify-between gap-3 rounded-lg p-5 text-left font-semibold outline-none focus-visible:ring-2 focus-visible:ring-ring sm:p-6">
          <span>Archived intakes ({instances.length})</span>
          <ChevronDown className={`h-4 w-4 shrink-0 text-primary transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
        </CollapsibleTrigger>
        <CollapsibleContent>
          <ul className="divide-y border-t px-5 sm:px-6">
            {instances.map((instance) => (
              <li key={instance.id} className="py-3">
                <p className="text-sm font-medium">{instance.template_name} · v{instance.template_version}</p>
                <p className="text-xs text-muted-foreground">
                  {onboardingStatusLabel(instance.status)} when archived
                  {instance.archived_at ? ` · Archived ${formatIntakeDate(instance.archived_at)}` : ''}
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  <Button type="button" size="sm" variant="outline" className="h-8" onClick={() => onView(instance)}>View details</Button>
                  {canManage && (
                    <Button type="button" size="sm" variant="ghost" className="h-8 text-destructive" onClick={() => onPurge(instance)}>
                      <Trash2 className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />Delete answers and files
                    </Button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </CollapsibleContent>
      </Collapsible>
    </Card>
  )
}
