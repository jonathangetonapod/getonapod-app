import { Link, Navigate, useLocation, useParams, useSearchParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { ArrowLeft, Eye, Loader2, Settings2, ShieldCheck } from 'lucide-react'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { LegacyCreditReview } from '@/components/workspace/LegacyCreditReview'
import { WorkspaceCreditLedger } from '@/components/workspace/WorkspaceCreditLedger'
import { WorkspaceLayout } from '@/components/workspace/WorkspaceLayout'
import { WorkspaceSubscriptionStatus } from '@/components/workspace/WorkspaceSubscriptionStatus'
import { PlatformWorkspaceOverview } from '@/components/workspace/platform/PlatformWorkspaceOverview'
import { PlatformWorkspaceTeam } from '@/components/workspace/platform/PlatformWorkspaceTeam'
import { useAuth } from '@/contexts/AuthContext'
import { selectedWorkspaceBaseHref, workspaceModuleHref, type PlatformWorkspaceTab } from '@/lib/workspaceRoutes'
import { listWorkspaceDomains } from '@/services/workspaceDomains'
import { getBillingPortfolio, listWorkspaceStaff } from '@/services/workspaceStaff'
import { listWorkspaceUsers } from '@/services/workspaceUsers'

/** Which list opened this page, so the back link returns to it as it was. */
export interface PlatformWorkspaceListState {
  from?: 'agencies' | 'billing' | 'people'
  listSearch?: string
}

const TABS: PlatformWorkspaceTab[] = ['overview', 'team', 'billing']
const TAB_LABEL: Record<PlatformWorkspaceTab, string> = { overview: 'Overview', team: 'Team', billing: 'Billing' }
const isTab = (value: string | null): value is PlatformWorkspaceTab => TABS.includes(value as PlatformWorkspaceTab)

/**
 * One workspace from the platform side: owner, access, plan, team and money.
 *
 * Understanding one agency used to take the Agencies list, the billing list,
 * a billing page and the workspace's own settings, linked mostly one way. This
 * is the page both lists open, and the billing page now lives on its tab.
 */
const PlatformWorkspace = () => {
  const { isPlatformAdmin, workspace: ownWorkspace } = useAuth()
  const { workspaceId = '' } = useParams()
  const location = useLocation()
  const [searchParams, setSearchParams] = useSearchParams()
  const tabParam = searchParams.get('tab')
  const tab: PlatformWorkspaceTab = isTab(tabParam) ? tabParam : 'overview'
  const enabled = isPlatformAdmin && Boolean(workspaceId)
  const id = workspaceId.toLowerCase()

  // The roster is the page's anchor: the name, every member and the owner.
  const staffQuery = useQuery({
    queryKey: ['platform-workspace', id, 'staff'],
    queryFn: () => listWorkspaceStaff(workspaceId),
    enabled,
    retry: false,
  })
  // The rest share their lists' cache keys, so arriving from a list is instant
  // and nothing here can disagree with the row that was clicked.
  const ownersQuery = useQuery({ queryKey: ['platform', 'workspace-users'], queryFn: listWorkspaceUsers, enabled, retry: false })
  const domainsQuery = useQuery({ queryKey: ['workspace-domains'], queryFn: listWorkspaceDomains, enabled, retry: false })
  const portfolioQuery = useQuery({
    queryKey: ['billing-portfolio', ownWorkspace?.id],
    queryFn: () => getBillingPortfolio(ownWorkspace!.id),
    enabled: enabled && Boolean(ownWorkspace?.id),
    retry: false,
    staleTime: 30_000,
  })

  if (!isPlatformAdmin) return <Navigate to="/app/clients" replace />

  const state = location.state as PlatformWorkspaceListState | null
  const listSearch = state?.listSearch?.startsWith('?') ? state.listSearch : ''
  const backHref = state?.from === 'billing'
    ? `/app/platform/billing${listSearch}`
    : state?.from === 'people' ? '/app/manage-workspaces?tab=people' : '/app/manage-workspaces'

  const owner = (ownersQuery.data ?? []).find((row) => row.workspace_id.toLowerCase() === id && row.status !== 'revoked')
  const billing = portfolioQuery.data?.workspaces.find((row) => row.workspace_id.toLowerCase() === id)
  const domains = (domainsQuery.data ?? []).filter((domain) => domain.workspace_id.toLowerCase() === id)
  const members = staffQuery.data?.members ?? []
  const workspaceName = staffQuery.data?.workspace.name || 'Workspace'
  const ownerMember = members.find((member) => member.role === 'owner' && member.status !== 'revoked')
  const base = selectedWorkspaceBaseHref(id)
  const settingsHref = workspaceModuleHref(base, 'settings')

  const selectTab = (next: string) => setSearchParams((current) => {
    const params = new URLSearchParams(current)
    if (next === 'overview') params.delete('tab')
    else params.set('tab', next)
    return params
  }, { replace: true, state: location.state })

  return (
    <WorkspaceLayout>
      <div className="mx-auto w-full max-w-6xl space-y-6 pb-12">
        <Button asChild variant="ghost" size="sm" className="-ml-3 w-fit">
          <Link to={backHref}><ArrowLeft className="mr-2 h-4 w-4" />All workspaces</Link>
        </Button>

        {staffQuery.isLoading ? (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" />Loading workspace…
          </p>
        ) : staffQuery.isError || !staffQuery.data ? (
          <div className="rounded-xl border border-dashed p-6 text-sm text-muted-foreground" role="alert">
            This workspace could not be loaded. It may have been closed, or the link is wrong.
          </div>
        ) : (
          <div key={id} className="space-y-6">
            <header className="flex flex-col gap-4 border-b border-border/70 pb-6 sm:flex-row sm:items-end sm:justify-between">
              <div className="min-w-0">
                <Badge variant="secondary"><ShieldCheck className="mr-1.5 h-3.5 w-3.5" />Platform administration</Badge>
                <h1 className="mt-3 truncate text-3xl font-bold tracking-tight">{workspaceName}</h1>
                <p className="mt-1 truncate text-sm text-muted-foreground">
                  {ownerMember
                    ? <>Owner: <span className="font-medium text-foreground">{ownerMember.full_name || ownerMember.email}</span>{ownerMember.full_name ? ` · ${ownerMember.email}` : ''}</>
                    : 'No owner has accepted the invite yet'}
                </p>
              </div>
              <div className="flex shrink-0 flex-wrap gap-2">
                <Button asChild variant="outline" size="sm">
                  <Link to={workspaceModuleHref(base, 'clients')}><Eye className="mr-2 h-4 w-4" />Open workspace</Link>
                </Button>
                <Button asChild variant="outline" size="sm">
                  <Link to={settingsHref}><Settings2 className="mr-2 h-4 w-4" />Settings</Link>
                </Button>
              </div>
            </header>

            <Tabs value={tab} onValueChange={selectTab} activationMode="manual">
              <TabsList>
                {TABS.map((key) => <TabsTrigger key={key} value={key}>{TAB_LABEL[key]}</TabsTrigger>)}
              </TabsList>
              <TabsContent value="overview" className="mt-5">
                <PlatformWorkspaceOverview
                  workspaceId={id}
                  owner={owner}
                  billing={billing}
                  billingUnavailable={portfolioQuery.isError || (portfolioQuery.isSuccess && !billing)}
                  domains={domains}
                  members={members}
                />
              </TabsContent>
              <TabsContent value="team" className="mt-5">
                <PlatformWorkspaceTeam members={members} manageHref={settingsHref} />
              </TabsContent>
              <TabsContent value="billing" className="mt-5 space-y-6">
                <WorkspaceSubscriptionStatus workspaceId={id} workspaceName={workspaceName} ownerEmail={ownerMember?.email ?? null} />
                <LegacyCreditReview key={id} workspaceId={id} admin />
                <p className="text-sm text-muted-foreground">Flat subscription with customer-owned Claude, OpenAI or OpenRouter and sending-platform (Instantly, Email Bison or ReachInbox) accounts. Other services are platform-managed. The ledger below is historical and retained for reconciliation.</p>
                <WorkspaceCreditLedger workspaceId={id} />
              </TabsContent>
            </Tabs>
          </div>
        )}
      </div>
    </WorkspaceLayout>
  )
}

export default PlatformWorkspace
