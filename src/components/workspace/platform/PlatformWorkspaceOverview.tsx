import { AlertTriangle } from 'lucide-react'

import { Badge } from '@/components/ui/badge'
import { SetupChecklist } from '@/components/workspace/SetupChecklist'
import { workspaceStatus } from '@/components/workspace/agencies/ownerStatus'
import { ATTENTION_LABELS, workspaceAttention } from '@/lib/billingAttention'
import { lastActiveLabel, trialView } from '@/lib/billingPortfolio'
import { formatDate } from '@/lib/dates'
import { subscriptionStatusView } from '@/lib/subscriptionStatus'
import { selectedWorkspaceBaseHref } from '@/lib/workspaceRoutes'
import type { BillingPortfolioRow, WorkspaceStaffMember } from '@/services/workspaceStaff'
import type { WorkspaceDomain } from '@/services/workspaceDomains'
import type { ManagedWorkspaceUser } from '@/services/workspaceUsers'

interface PlatformWorkspaceOverviewProps {
  workspaceId: string
  /** The owner's row from the platform list; absent for the default workspace or while loading. */
  owner: ManagedWorkspaceUser | undefined
  /** This workspace's row from the billing list; absent while loading or if it is not active. */
  billing: BillingPortfolioRow | undefined
  billingUnavailable: boolean
  domains: WorkspaceDomain[]
  members: WorkspaceStaffMember[]
}

const dollars = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 })

const Fact = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <div className="rounded-lg border bg-card p-4">
    <dt className="text-xs font-medium text-muted-foreground">{label}</dt>
    <dd className="mt-1 text-sm">{children}</dd>
  </div>
)

/**
 * Everything the platform knows about one workspace, on one screen. These
 * facts used to be split between the Agencies list (access, onboarding,
 * domain) and the billing list (plan, trial, card, last active), so answering
 * "how is this agency doing" meant reading two tables.
 */
export const PlatformWorkspaceOverview = ({
  workspaceId,
  owner,
  billing,
  billingUnavailable,
  domains,
  members,
}: PlatformWorkspaceOverviewProps) => {
  const access = owner ? workspaceStatus(owner) : null
  const attention = billing ? workspaceAttention(billing) : null
  const status = billing ? subscriptionStatusView(billing.billing_status) : null
  const price = billing ? billing.subscription_price_cents ?? billing.plan_base_price_cents ?? null : null
  const live = members.filter((member) => member.status === 'active').length
  const pending = members.filter((member) => member.status === 'invited').length
  const primary = domains.find((domain) => domain.is_primary) ?? domains[0]
  const billingText = (value: React.ReactNode) => (billing ? value : billingUnavailable ? 'Unavailable' : '…')

  return (
    <div className="space-y-6">
      {attention?.needsAttention && (
        <div className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950" role="status">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Needs attention: {attention.reasons.map((reason) => ATTENTION_LABELS[reason]).join(', ')}.</span>
        </div>
      )}

      <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <Fact label="Owner">
          {owner ? (
            <>
              <p className="font-medium">{owner.full_name || owner.email}</p>
              {owner.full_name && <p className="text-muted-foreground">{owner.email}</p>}
            </>
          ) : <span className="text-muted-foreground">No owner on record</span>}
        </Fact>
        <Fact label="Access">
          {access ? (
            <>
              <Badge variant="outline" className={access.className}>{access.label}</Badge>
              {access.detail && <p className="mt-1 text-xs text-muted-foreground">{access.detail}</p>}
            </>
          ) : <span className="text-muted-foreground">Unknown</span>}
        </Fact>
        <Fact label="Plan">
          {billingText(
            <>
              <p className="font-medium">{billing?.plan_name || billing?.plan_key || 'No plan'}</p>
              {price !== null && <p className="text-muted-foreground">{dollars.format(price / 100)} a month</p>}
            </>,
          )}
        </Fact>
        <Fact label="Billing status">
          {billingText(
            <>
              {status && <Badge variant="outline" className={status.className}>{status.label}</Badge>}
              {billing?.cancel_at_period_end && billing.current_period_end && (
                <p className="mt-1 text-xs text-muted-foreground">Ends {formatDate(billing.current_period_end)}</p>
              )}
            </>,
          )}
        </Fact>
        <Fact label="Trial">{billingText(billing ? trialView(billing).note : null)}</Fact>
        <Fact label="Card on file">{billingText(billing?.has_saved_card ? 'Yes' : 'No')}</Fact>
        <Fact label="Last active">{billingText(billing ? lastActiveLabel(billing.last_active_at) : null)}</Fact>
        <Fact label="Team">
          {live} active {live === 1 ? 'member' : 'members'}
          {pending > 0 && <span className="text-muted-foreground"> · {pending} invited</span>}
        </Fact>
        <Fact label="Domain">
          {primary ? (
            <>
              <p className="font-mono text-xs">{primary.hostname}</p>
              <p className="text-xs text-muted-foreground">{primary.status}{domains.length > 1 ? ` · ${domains.length} domains` : ''}</p>
            </>
          ) : <span className="text-muted-foreground">Default address</span>}
        </Fact>
        <Fact label="Added">{owner ? formatDate(owner.invited_at) : '—'}</Fact>
      </dl>

      {owner?.status === 'active' && !owner.password_change_required && (
        <section aria-label="Setup progress" className="space-y-2">
          <h2 className="text-lg font-semibold">Setup progress</h2>
          <SetupChecklist
            key={workspaceId}
            workspaceId={workspaceId}
            baseHref={selectedWorkspaceBaseHref(workspaceId)}
            canManage
            review
            startExpanded
          />
        </section>
      )}
    </div>
  )
}
