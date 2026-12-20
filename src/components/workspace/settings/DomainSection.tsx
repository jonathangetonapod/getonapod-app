import { useQuery } from '@tanstack/react-query'
import { AlertTriangle, Check } from 'lucide-react'
import { WorkspaceOwnDomainCard } from '@/components/workspace/WorkspaceOwnDomainCard'
import { SettingsSectionHeader } from '@/components/workspace/settings/SettingsSectionHeader'
import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'
import { domainProgress } from '@/lib/domainProgress'
import { getWorkspaceOwnDomain, workspaceOwnDomainQueryKey } from '@/services/workspaceOwnDomain'

interface DomainSectionProps {
  workspaceId: string
}

const STEPS = ['Choose an address', 'Add the DNS record', 'We verify it', 'Live for clients']

/**
 * The agency's own address for client pages, as the steps it takes. The card
 * underneath does the work (adding, the DNS record, checking, removing) and
 * acts at once; none of it waits for the review, because a DNS record is
 * either there or it is not.
 */
export const DomainSection = ({ workspaceId }: DomainSectionProps) => {
  // The card's own query, read here too so the steps and the card agree.
  const query = useQuery({
    queryKey: workspaceOwnDomainQueryKey(workspaceId),
    queryFn: () => getWorkspaceOwnDomain(workspaceId),
    enabled: Boolean(workspaceId),
    retry: false,
    staleTime: 15_000,
  })
  const domain = query.data?.domains.find((candidate) => candidate.is_primary) ?? query.data?.domains[0]
  const { step, failed } = domainProgress(domain)

  return (
    <div className="max-w-3xl space-y-6">
      <SettingsSectionHeader
        title="Custom domain"
        description="Put the portal, dashboards, intake and the links in client emails on an address of your own. Your team keeps signing in on the Get On A Pod address."
      />

      {query.isLoading ? <Skeleton className="h-16 w-full rounded-xl" /> : query.data && (
        <ol aria-label="Setup progress" className="grid gap-px overflow-hidden rounded-xl border border-border bg-border sm:grid-cols-4">
          {STEPS.map((label, index) => {
            const done = index < step
            const current = index === step
            const stopped = current && failed
            return (
              <li
                key={label}
                aria-current={current ? 'step' : undefined}
                className={cn('flex items-center gap-2.5 bg-card px-4 py-3 text-sm', !done && !current && 'text-muted-foreground')}
              >
                <span
                  className={cn(
                    'flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold',
                    stopped ? 'bg-destructive/10 text-destructive'
                      : done ? 'bg-emerald-100 text-emerald-700'
                        : current ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground',
                  )}
                >
                  {stopped ? <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" /> : done ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : index + 1}
                </span>
                <span className={cn('min-w-0 font-medium', stopped && 'text-destructive')}>
                  {label}
                  <span className="sr-only">{stopped ? ' (needs attention)' : done ? ' (done)' : current ? ' (current step)' : ''}</span>
                </span>
              </li>
            )
          })}
        </ol>
      )}

      <WorkspaceOwnDomainCard workspaceId={workspaceId} />
    </div>
  )
}
