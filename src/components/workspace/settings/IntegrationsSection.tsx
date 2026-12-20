import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ChevronRight, Globe, Mail, Sparkles } from 'lucide-react'
import { Link } from 'react-router-dom'
import { toast } from 'sonner'
import { AssignInstantlyCampaignsDialog } from '@/components/workspace/AssignInstantlyCampaignsDialog'
import { OutreachConnectionCard } from '@/components/workspace/OutreachConnectionCard'
import { SettingsSectionHeader } from '@/components/workspace/settings/SettingsSectionHeader'
import { providerCampaignStatusLabel } from '@/components/workspace/settings/useUnlinkedCampaignCount'
import { integrationProviderLabel } from '@/lib/outreachProviders'
import { plural } from '@/lib/plural'
import { getAdminWorkspaceView } from '@/services/adminWorkspaces'
import { getWorkspaceClients } from '@/services/clients'
import { getWorkspaceCampaignOverview } from '@/services/workspaceCampaigns'

interface IntegrationsSectionProps {
  workspaceId: string
  /** A platform admin looking at a tenant, whose clients are read another way. */
  isPlatformWorkspace: boolean
  campaignsHref: string
  emailHref: string
  domainHref: string
  /** Null when the viewer cannot manage AI keys, and the row is left out. */
  aiHref: string | null
}

/**
 * What the workspace is connected to. The sending platform is managed here,
 * and campaigns it holds that no client has yet are linked here too, without
 * leaving the page. Connecting, syncing and linking act at once and are not
 * part of the review.
 */
export const IntegrationsSection = ({
  workspaceId, isPlatformWorkspace, campaignsHref, emailHref, domainHref, aiHref,
}: IntegrationsSectionProps) => {
  const queryClient = useQueryClient()
  const [assignOpen, setAssignOpen] = useState(false)
  const overviewQuery = useQuery({
    queryKey: ['workspace-client-campaigns', workspaceId, 'overview'],
    queryFn: () => getWorkspaceCampaignOverview(workspaceId),
    enabled: Boolean(workspaceId),
    retry: false,
    staleTime: 15_000,
  })
  const overview = overviewQuery.data
  const unlinked = (overview?.provider_campaigns ?? []).filter((campaign) => !campaign.mapped_client_id)
  const canAssign = Boolean(overview?.can_manage_campaigns && overview.integration?.connected)

  // Read only once there is something to link: most visits never need it.
  const clientsQuery = useQuery({
    queryKey: ['workspace-settings', workspaceId, 'assignable-clients', isPlatformWorkspace ? 'platform' : 'tenant'],
    queryFn: async ({ signal }) => (isPlatformWorkspace
      ? (await getAdminWorkspaceView(workspaceId, signal)).clients
      : getWorkspaceClients(workspaceId)),
    enabled: Boolean(workspaceId) && canAssign && unlinked.length > 0,
    retry: false,
    staleTime: 30_000,
  })
  const holdingCampaign = new Set(
    (overview?.campaigns ?? []).filter((campaign) => Boolean(campaign.instantly_campaign_id)).map((campaign) => campaign.client_id),
  )
  const assignableClients = (clientsQuery.data ?? []).filter((client) => client.status === 'active' && !holdingCampaign.has(client.id))

  const others = [
    { label: 'Client email', detail: 'The mailbox your client emails are sent from.', href: emailHref, icon: Mail },
    { label: 'Custom domain', detail: 'The web address your client pages are on.', href: domainHref, icon: Globe },
    ...(aiHref ? [{ label: 'AI provider', detail: 'Your AI key and the model each step runs on.', href: aiHref, icon: Sparkles }] : []),
  ]

  return (
    <div className="max-w-4xl space-y-6">
      <SettingsSectionHeader
        title="Integrations"
        description="The sending platform that emails podcast hosts for your clients, and the other services this workspace is connected to."
      />

      <div className="space-y-3">
        <OutreachConnectionCard
          workspaceId={workspaceId}
          variant="compact"
          linkCampaignsHref={`${campaignsHref}?assign=1`}
          onLinkCampaigns={canAssign ? () => setAssignOpen(true) : undefined}
        />
        {canAssign && unlinked.length > 0 && (
          <p className="text-xs leading-5 text-muted-foreground" aria-live="polite">
            {clientsQuery.isLoading
              ? 'Loading your clients…'
              : clientsQuery.isError
                ? 'Your clients could not be loaded, so campaigns cannot be linked from here right now.'
                : assignableClients.length === 0
                  ? 'Every active client already has a campaign. Add a client, or free one up, to link the rest.'
                  : `${plural(assignableClients.length, 'active client')} can take a campaign.`}{' '}
            <Link to={campaignsHref} className="font-medium text-primary underline-offset-4 hover:underline">Open Client Campaigns</Link>
          </p>
        )}
      </div>

      <section aria-labelledby="other-connections" className="space-y-3">
        <h2 id="other-connections" className="text-sm font-semibold">Other connections</h2>
        <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
          {others.map((item) => (
            <li key={item.label}>
              <Link to={item.href} className="flex min-h-14 items-center gap-3 px-4 py-3 hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
                  <item.icon className="h-4 w-4" aria-hidden="true" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium">{item.label}</span>
                  <span className="block text-xs text-muted-foreground">{item.detail}</span>
                </span>
                <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <AssignInstantlyCampaignsDialog
        open={assignOpen}
        onOpenChange={setAssignOpen}
        workspaceId={workspaceId}
        campaigns={unlinked}
        clients={assignableClients}
        statusLabel={providerCampaignStatusLabel}
        providerLabel={integrationProviderLabel(overview?.integration ?? null)}
        onAssigned={async (assigned) => {
          await Promise.all([
            queryClient.invalidateQueries({ queryKey: ['workspace-client-campaigns', workspaceId] }),
            queryClient.invalidateQueries({ queryKey: ['setup-checklist', workspaceId] }),
          ])
          toast.success(`${plural(assigned, 'campaign')} linked.`)
        }}
      />
    </div>
  )
}
