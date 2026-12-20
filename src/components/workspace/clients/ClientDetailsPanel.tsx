import { useCallback, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { ArrowUpRight, Check, Copy, Eye, Loader2, Mic, Pencil, UserRound } from 'lucide-react'
import { toast } from 'sonner'
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet'
import { ClientHostBriefCard } from '@/components/workspace/client/ClientHostBriefCard'
import {
  ClientBriefMeter,
  ClientNextStepButton,
  ClientStatusBadge,
  type ClientDirectoryActions,
  type ClientPanelTab,
} from '@/components/workspace/clients/ClientDirectoryList'
import { ClientMark } from '@/components/workspace/clients/ClientMark'
import { hasOwnAiKey } from '@/lib/aiKeyUsage'
import { CLIENT_STATUS_LABELS, clientBriefProgress } from '@/lib/clientListView'
import { CLIENT_SDR_PROFILE_FIELD_DEFINITIONS, clientBriefStatus } from '@/lib/clientSdrProfile'
import { displayClientWebsite } from '@/lib/clientWebsite'
import { creditCostSuffix } from '@/lib/creditCosts'
import { getWorkspaceClientPodcastSystem, type ClientPodcastLifecycleStage } from '@/services/clientPodcastSystem'
import { getWorkspaceClientDetail, type WorkspaceClient } from '@/services/clients'

const TABS: Array<[ClientPanelTab, string]> = [['overview', 'Overview'], ['brief', 'Host brief'], ['pipeline', 'Pipeline']]

// The pipeline's own short names for each stage.
const STAGE_LABELS: Record<ClientPodcastLifecycleStage, string> = {
  awaiting_review: 'Awaiting review',
  approved: 'Approved',
  contact_needed: 'Needs contact',
  research_needed: 'Needs research',
  ready: 'Ready',
  outreach: 'Outreach',
  conversation: 'Conversation',
  booked: 'Booked',
  recorded: 'Recorded',
  published: 'Published',
}

const PIPELINE_PREVIEW = 8

interface ClientDetailsPanelProps {
  workspaceId: string
  /** 'platform' while a platform admin views a tenant; it keys the shared caches. */
  scope: 'tenant' | 'platform'
  userId: string
  baseHref: string
  /** The client being inspected, from the directory's own list; null closes the panel. */
  client: WorkspaceClient | null
  tab: ClientPanelTab
  actions: ClientDirectoryActions
  onTabChange: (tab: ClientPanelTab) => void
  onClose: () => void
  /** A brief section was saved or approved: counts, badges and next steps may have moved. */
  onBriefSaved: () => Promise<unknown>
}

/**
 * A client, inspected without leaving the directory: an overview, the real
 * host brief editor and the client's pipeline. Opening it never changes the
 * working client.
 */
export const ClientDetailsPanel = ({
  workspaceId, scope, userId, baseHref, client, tab, actions, onTabChange, onClose, onBriefSaved,
}: ClientDetailsPanelProps) => {
  const clientId = client?.id.toLowerCase() || ''
  const canonicalWorkspaceId = workspaceId.toLowerCase()
  const [copied, setCopied] = useState(false)
  const briefDirty = useRef(false)
  const noteBriefDirty = useCallback((dirty: boolean) => { briefDirty.current = dirty }, [])

  // The same cache entries the client record uses, so neither page re-reads what the other holds.
  const detailQuery = useQuery({
    queryKey: [scope, userId, 'workspace', canonicalWorkspaceId, 'client', clientId],
    queryFn: () => getWorkspaceClientDetail(canonicalWorkspaceId, clientId),
    enabled: Boolean(client && canonicalWorkspaceId),
    retry: false,
  })
  const pipelineQuery = useQuery({
    queryKey: ['workspace-client-podcast-system', userId, canonicalWorkspaceId, 'client', clientId],
    queryFn: () => getWorkspaceClientPodcastSystem(canonicalWorkspaceId, { clientId }),
    enabled: Boolean(client && canonicalWorkspaceId) && tab === 'pipeline',
    retry: false,
  })

  /** Runs a step that would drop unsaved brief text only once the person agrees to lose it. */
  const leaveBrief = (step: () => void) => {
    if (briefDirty.current && !window.confirm('Discard your unsaved changes?')) return
    briefDirty.current = false
    step()
  }

  if (!client) return null

  const profile = detailQuery.data?.client
  const brief = clientBriefProgress(client)
  const briefStatus = profile ? clientBriefStatus(profile.ai_sdr_profile, profile.ai_sdr_profile_approved_fields) : null
  const missing = briefStatus
    ? CLIENT_SDR_PROFILE_FIELD_DEFINITIONS.filter((field) => field.core && briefStatus.sections[field.id] !== 'approved').map((field) => field.label)
    : []
  const isWorking = actions.workingClientId === clientId
  const website = displayClientWebsite(client.website)
  const generateCost = detailQuery.data ? creditCostSuffix('pitch_profile', { byo: hasOwnAiKey(detailQuery.data.ai_keys) }) : ''
  // The panel's own actions never leave it open on top of another surface.
  const panelActions: ClientDirectoryActions = {
    ...actions,
    open: (target, nextTab) => leaveBrief(() => actions.open(target, nextTab)),
    edit: (target) => leaveBrief(() => actions.edit(target)),
  }

  const copyEmail = async () => {
    if (!client.email) return
    try {
      await navigator.clipboard.writeText(client.email)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2000)
    } catch {
      toast.error('The email could not be copied. Select it and copy it by hand.')
    }
  }

  const pipelineItems = pipelineQuery.data?.items ?? []
  const openItems = pipelineItems.filter((item) => !item.terminal)
  const pipelineHref = `${baseHref}/client-podcast-system?client=${clientId}`

  return (
    <Sheet open onOpenChange={(open) => { if (!open) leaveBrief(onClose) }}>
      <SheetContent side="right" className="cdir-panel" data-testid="client-details-panel">
        <div className="cdir-panel-head">
          <SheetTitle asChild><h2>Client details</h2></SheetTitle>
          <SheetDescription className="sr-only">{client.name}: overview, host brief and pipeline.</SheetDescription>
        </div>
        <div className="cdir-panel-body">
          <div className="cdir-identity cdir-panel-identity">
            <ClientMark name={client.name} imageUrl={profile?.company_logo_url || profile?.photo_url} size="panel" />
            <span>
              <strong>{client.name}</strong>
              <small>{website || 'No website'}</small>
            </span>
          </div>

          <div className="cdir-subtabs" role="tablist" aria-label="Client details">
            {TABS.map(([value, label]) => (
              <button
                key={value}
                type="button"
                role="tab"
                aria-selected={value === tab}
                className={value === tab ? 'cdir-active' : undefined}
                onClick={() => { if (value !== tab) leaveBrief(() => onTabChange(value)) }}
              >
                {label}
              </button>
            ))}
          </div>

          {tab === 'overview' && (
            <div className="cdir-stack">
              <div className="cdir-spread">
                <ClientStatusBadge status={client.status} />
                {actions.canManage && (
                  <button type="button" className="cdir-btn cdir-outline" onClick={() => panelActions.edit(client)}>
                    <Pencil aria-hidden="true" size={17} />Edit details
                  </button>
                )}
              </div>
              <div className="cdir-block">
                <small>Primary contact</small>
                <b>{client.contact_person || 'No contact'}</b>
                <div className="cdir-spread">
                  <span>{client.email || 'No email'}</span>
                  {client.email && (
                    <button type="button" className="cdir-btn cdir-icon" aria-label={copied ? 'Email copied' : 'Copy email'} title="Copy email" onClick={() => void copyEmail()}>
                      {copied ? <Check aria-hidden="true" size={18} /> : <Copy aria-hidden="true" size={18} />}
                    </button>
                  )}
                </div>
                <div className="cdir-rule" />
                <small>Website</small>
                {website || 'Not provided'}
              </div>
              <div className="cdir-block">
                <div className="cdir-spread">
                  <h3>Host brief</h3>
                  <ClientBriefMeter client={client} onOpen={() => onTabChange('brief')} />
                </div>
                <p>
                  {brief.ready
                    ? 'Every required section is approved and ready for hosts.'
                    : missing.length
                      ? `Still to approve — ${missing.join(', ')}`
                      : `${brief.done} of ${brief.total} required sections approved.`}
                </p>
                <div className="cdir-block-action"><ClientNextStepButton client={client} actions={panelActions} /></div>
              </div>
              {actions.canOpenPortals && client.email && (
                <button type="button" className="cdir-btn cdir-outline" disabled={actions.busyClientId !== null} onClick={() => actions.openPortal(client)}>
                  {actions.busyClientId === client.id ? <Loader2 aria-hidden="true" size={17} className="animate-spin" /> : <Eye aria-hidden="true" size={17} />}
                  Preview client portal
                </button>
              )}
              {client.status === 'active' && (
                <button type="button" className="cdir-btn cdir-outline" disabled={isWorking} onClick={() => actions.setWorking(client)}>
                  {isWorking ? <Check aria-hidden="true" size={17} /> : <UserRound aria-hidden="true" size={17} />}
                  {isWorking ? 'Current working client' : 'Set as working client'}
                </button>
              )}
              <Link className="cdir-btn cdir-outline" to={actions.detailHref(client)}>
                <ArrowUpRight aria-hidden="true" size={17} />Open full client record
              </Link>
            </div>
          )}

          {tab === 'brief' && (
            detailQuery.isLoading ? (
              <div className="cdir-panel-state" role="status"><Loader2 aria-hidden="true" className="h-6 w-6 animate-spin" />Loading the host brief…</div>
            ) : detailQuery.error || !profile ? (
              <div className="cdir-panel-state">
                <b>The host brief could not be loaded</b>
                <p>{detailQuery.error instanceof Error ? detailQuery.error.message : 'Check your connection and try again.'}</p>
                <button type="button" className="cdir-btn cdir-outline" onClick={() => void detailQuery.refetch()}>Try again</button>
              </div>
            ) : (
              <div className="cdir-stack">
                <ClientHostBriefCard
                  workspaceId={canonicalWorkspaceId}
                  clientId={profile.id}
                  bio={profile.bio}
                  profile={profile.ai_sdr_profile}
                  approvedFields={profile.ai_sdr_profile_approved_fields}
                  profileUpdatedAt={profile.ai_sdr_profile_updated_at}
                  canManage={actions.canManage && detailQuery.data!.can_manage}
                  generateCostSuffix={generateCost === '· Included' ? '' : ` ${generateCost}`}
                  onSaved={async () => { await Promise.all([detailQuery.refetch(), onBriefSaved()]) }}
                  onDirtyChange={noteBriefDirty}
                />
                <small>Write or generate each section, then approve it. The brief is ready once the four required sections are approved.</small>
              </div>
            )
          )}

          {tab === 'pipeline' && (
            <div className="cdir-stack">
              <h3>Podcast pipeline</h3>
              {client.status !== 'active' && <div className="cdir-hint">This client is {CLIENT_STATUS_LABELS[client.status].toLowerCase()}.</div>}
              {pipelineQuery.isLoading ? (
                <div className="cdir-panel-state" role="status"><Loader2 aria-hidden="true" className="h-6 w-6 animate-spin" />Loading the pipeline…</div>
              ) : pipelineQuery.error ? (
                <div className="cdir-panel-state">
                  <b>The pipeline could not be loaded</b>
                  <p>{pipelineQuery.error instanceof Error ? pipelineQuery.error.message : 'Check your connection and try again.'}</p>
                  <button type="button" className="cdir-btn cdir-outline" onClick={() => void pipelineQuery.refetch()}>Try again</button>
                </div>
              ) : openItems.length ? (
                <>
                  {openItems.slice(0, PIPELINE_PREVIEW).map((item) => (
                    <div key={item.id} className="cdir-block cdir-spread">
                      <span className="cdir-pipeline-show"><Mic aria-hidden="true" size={18} /><span className="cdir-crop">{item.podcast.name}</span></span>
                      <small>{STAGE_LABELS[item.stage] ?? item.stage}</small>
                    </div>
                  ))}
                  {openItems.length > PIPELINE_PREVIEW && <small>And {openItems.length - PIPELINE_PREVIEW} more in the pipeline.</small>}
                </>
              ) : (
                <div className="cdir-block">
                  <b>No podcasts in the pipeline</b>
                  <p>
                    {brief.ready
                      ? 'The host brief is ready. Add shows from Podcast Finder to start this client’s pipeline.'
                      : 'Approve the host brief, then add shows from Podcast Finder.'}
                  </p>
                </div>
              )}
              {!brief.ready && client.status === 'active' && actions.canManage && (
                <button type="button" className="cdir-btn cdir-primary" onClick={() => onTabChange('brief')}>
                  <Pencil aria-hidden="true" size={17} />Complete host brief
                </button>
              )}
              <Link className="cdir-btn cdir-outline" to={pipelineHref}>
                <ArrowUpRight aria-hidden="true" size={17} />Open full pipeline
              </Link>
            </div>
          )}
        </div>
      </SheetContent>
    </Sheet>
  )
}
