import { useCallback, useMemo, useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, Plus } from 'lucide-react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { CampaignHero } from '@/components/workspace/campaigns/CampaignHero'
import { CampaignResultCards } from '@/components/workspace/campaigns/CampaignResultCards'
import { ConversationList } from '@/components/workspace/campaigns/ConversationList'
import { ConversationPanel } from '@/components/workspace/campaigns/ConversationPanel'
import { SendingHealthCard } from '@/components/workspace/campaigns/SendingHealthCard'
import {
  conversationCountsQueryKey,
  conversationsQueryKey,
  countConversations,
  parseConversationFilter,
  visibleConversations,
  withConversationDraft,
  withConversationStatus,
  type ConversationFilter,
} from '@/lib/campaignConversations'
import { campaignErrorToast } from '@/lib/campaignErrorGuidance'
import { describeSyncFreshness, relativeAge } from '@/lib/syncFreshness'
import type { WorkspaceClient } from '@/services/clients'
import {
  getClientCampaignConversations,
  saveCampaignConversationState,
  syncWorkspaceCampaign,
  type CampaignConversationCountsResponse,
  type CampaignConversationsResponse,
  type SettableCampaignConversationStatus,
  type WorkspaceClientCampaign,
} from '@/services/workspaceCampaigns'

const CONVERSATION_PARAM = 'conversation'
const VIEW_PARAM = 'view'
const AUTOMATIC_PARAM = 'automatic'

interface ClientCampaignOverviewProps {
  workspaceId: string
  client: WorkspaceClient
  campaign: WorkspaceClientCampaign | null
  providerLabel: string
  connected: boolean
  canManageCampaigns: boolean
  baseHref: string
  onAllClients: () => void
  /** Present only when this client may have a campaign created now. */
  onCreateCampaign: (() => void) | null
  onAssignCampaign: (() => void) | null
  newCampaignBlockedReason: string | null
}

interface WriteError { key: string; message: string }

const errorMessage = (error: unknown, fallback: string) => {
  const report = campaignErrorToast(error, fallback)
  return report.description ? `${report.title} ${report.description}` : report.title
}

/**
 * One client's campaign: results, the conversations to work, and whether
 * sending needs anyone. Everything here is scoped to this client and its
 * campaign; the page is keyed on the client, so a slow read for the previous
 * client can never land under this one's name.
 */
export const ClientCampaignOverview = ({
  workspaceId, client, campaign, providerLabel, connected, canManageCampaigns, baseHref,
  onAllClients, onCreateCampaign, onAssignCampaign, newCampaignBlockedReason,
}: ClientCampaignOverviewProps) => {
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const filter = parseConversationFilter(searchParams.get(VIEW_PARAM))
  const includeAutomatic = searchParams.get(AUTOMATIC_PARAM) === '1'
  const openKey = searchParams.get(CONVERSATION_PARAM)
  const openedHere = useRef(false)
  const lastOpenedKey = useRef<string | null>(null)
  const headingRef = useRef<HTMLHeadingElement>(null)
  const [drafts, setDrafts] = useState<Record<string, string>>({})
  const [draftError, setDraftError] = useState<WriteError | null>(null)
  const [statusError, setStatusError] = useState<WriteError | null>(null)
  const [savedAt, setSavedAt] = useState<Record<string, string>>({})
  const pendingStatus = useRef<SettableCampaignConversationStatus | null>(null)

  const hasProviderCampaign = Boolean(campaign?.instantly_campaign_id)
  const queryKey = conversationsQueryKey(workspaceId, client.id)
  const conversationsQuery = useQuery({
    queryKey,
    queryFn: () => getClientCampaignConversations(workspaceId, client.id),
    enabled: hasProviderCampaign && connected,
    retry: false,
    staleTime: 60_000,
  })
  const data = conversationsQuery.data
  const conversations = useMemo(() => data?.conversations ?? [], [data?.conversations])
  const counts = useMemo(() => countConversations(conversations, includeAutomatic), [conversations, includeAutomatic])
  const listed = useMemo(
    () => visibleConversations(conversations, filter, includeAutomatic),
    [conversations, filter, includeAutomatic],
  )
  const open = conversations.find((conversation) => conversation.key === openKey) ?? null
  const campaignNames = useMemo(() => new Map((data?.campaigns ?? []).map((item) => [item.provider_campaign_id, item.name])), [data?.campaigns])
  const showCampaignNames = (data?.campaigns?.length ?? 0) > 1
  const campaignName = useCallback((id: string) => (
    showCampaignNames ? campaignNames.get(id) || `${providerLabel} campaign ${id}` : null
  ), [campaignNames, providerLabel, showCampaignNames])

  const setParam = (name: string, value: string | null, options: { replace: boolean }) => {
    setSearchParams((current) => {
      const next = new URLSearchParams(current)
      if (value === null) next.delete(name)
      else next.set(name, value)
      return next
    }, options)
  }
  const setFilter = (value: ConversationFilter) => setParam(VIEW_PARAM, value === 'all' ? null : value, { replace: true })
  const setIncludeAutomatic = (value: boolean) => setParam(AUTOMATIC_PARAM, value ? '1' : null, { replace: true })

  const openConversation = (key: string) => {
    lastOpenedKey.current = key
    openedHere.current = true
    // Pushed, so Back closes the panel and Forward reopens it.
    setParam(CONVERSATION_PARAM, key, { replace: false })
  }
  const closeConversation = () => {
    if (openKey) lastOpenedKey.current = openKey
    if (openedHere.current) {
      openedHere.current = false
      navigate(-1)
    } else {
      setParam(CONVERSATION_PARAM, null, { replace: true })
    }
  }
  // Focus returns to the row that opened the panel, or to the list heading
  // when a status change moved that row out of the filtered list.
  const restoreFocus = (event: Event) => {
    event.preventDefault()
    const key = lastOpenedKey.current
    const row = key ? document.querySelector<HTMLButtonElement>(`[data-conversation="${CSS.escape(key)}"]`) : null
    ;(row ?? headingRef.current)?.focus()
  }

  const updateList = (update: (current: CampaignConversationsResponse) => CampaignConversationsResponse) => {
    queryClient.setQueryData<CampaignConversationsResponse>(queryKey, (current) => (current ? update(current) : current))
  }

  const statusMutation = useMutation({
    mutationFn: (input: { key: string; providerCampaignId: string; hostEmail: string; status: SettableCampaignConversationStatus }) => (
      saveCampaignConversationState({
        workspaceId,
        clientId: client.id,
        providerCampaignId: input.providerCampaignId,
        hostEmail: input.hostEmail,
        status: input.status,
      })
    ),
    onSuccess: (_result, input) => {
      setStatusError(null)
      updateList((current) => ({ ...current, conversations: withConversationStatus(current.conversations, input.key, input.status) }))
      // The All clients column, from the same list and rule, then re-read.
      const next = queryClient.getQueryData<CampaignConversationsResponse>(queryKey)
      if (next) {
        queryClient.setQueryData<CampaignConversationCountsResponse>(conversationCountsQueryKey(workspaceId), (current) => (
          current ? { ...current, counts: { ...current.counts, [client.id]: countConversations(next.conversations) } } : current
        ))
      }
      void queryClient.invalidateQueries({ queryKey: conversationCountsQueryKey(workspaceId), refetchType: 'none' })
    },
    onError: (error, input) => {
      setStatusError({ key: input.key, message: errorMessage(error, 'The status could not be saved.') })
      toast.error('The status could not be saved.')
    },
  })

  const draftMutation = useMutation({
    mutationFn: (input: { key: string; providerCampaignId: string; hostEmail: string; body: string }) => (
      saveCampaignConversationState({
        workspaceId,
        clientId: client.id,
        providerCampaignId: input.providerCampaignId,
        hostEmail: input.hostEmail,
        draftBody: input.body,
      })
    ),
    onSuccess: (result, input) => {
      setDraftError(null)
      const at = result?.draft?.saved_at ?? new Date().toISOString()
      setSavedAt((current) => ({ ...current, [input.key]: at }))
      updateList((current) => ({ ...current, conversations: withConversationDraft(current.conversations, input.key, { body: input.body, saved_at: at }) }))
    },
    onError: (error, input) => {
      setDraftError({ key: input.key, message: errorMessage(error, 'The draft could not be saved.') })
    },
  })

  const syncMutation = useMutation({
    mutationFn: () => syncWorkspaceCampaign(workspaceId, client.id),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['workspace-client-campaigns', workspaceId] })
      toast.success(`Synced with ${providerLabel}.`)
    },
    onError: (error) => {
      const report = campaignErrorToast(error, `The campaign could not be synced with ${providerLabel}.`)
      toast.error(report.title, report.description ? { description: report.description } : undefined)
    },
  })

  const draftText = open ? drafts[open.key] ?? open.draft?.body ?? '' : ''
  const saveDraft = () => {
    if (!open) return
    draftMutation.mutate({ key: open.key, providerCampaignId: open.provider_campaign_id, hostEmail: open.host_email, body: draftText })
  }
  const setStatus = (status: SettableCampaignConversationStatus) => {
    if (!open) return
    pendingStatus.current = status
    statusMutation.mutate({ key: open.key, providerCampaignId: open.provider_campaign_id, hostEmail: open.host_email, status })
  }

  const freshness = campaign ? describeSyncFreshness([campaign.last_synced_at], Date.now(), providerLabel) : null
  const notices = [
    data && !data.supported ? `${providerLabel} cannot list replies here. Open Replies or ${providerLabel} to read them.` : null,
    data?.supported && !data.direction_supported
      ? `${providerLabel} does not report which messages your team sent, so new conversations stay Not classified until someone sets their status.`
      : data?.supported && !data.direction_complete
        ? `Your team's replies could not be read from ${providerLabel} this time, so some conversations are Not classified.`
        : null,
    data?.failed_campaigns ? `${data.failed_campaigns} campaign${data.failed_campaigns === 1 ? '' : 's'} could not be read.` : null,
    data?.truncated && !data.failed_campaigns ? 'Showing the newest replies; older ones are in Replies.' : null,
  ].filter(Boolean).join(' ')
  const checked = data?.checked_at ? relativeAge(Math.max(0, Date.now() - Date.parse(data.checked_at))) : null

  const detailHref = `${baseHref}/client-campaigns/${client.id}`
  const repliesHref = `${baseHref}/replies`

  return (
    <div className="space-y-5">
      <button type="button" onClick={onAllClients} className="inline-flex items-center gap-1.5 text-sm font-semibold text-primary underline-offset-4 hover:underline">
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />All clients
      </button>
      <CampaignHero clientName={client.name} campaign={campaign} providerLabel={providerLabel} detailHref={detailHref} repliesHref={repliesHref} />

      {!campaign ? (
        <section className="rounded-xl border bg-card p-5 sm:p-6">
          <h2 className="text-lg font-semibold">{client.name} has no campaign yet</h2>
          <p className="mt-1 max-w-prose text-sm text-muted-foreground">
            {connected
              ? `Create one for ${client.name}, or assign an existing ${providerLabel} campaign. Conversations and sending health appear once it is linked.`
              : 'Connect a sending platform on All clients to create or assign a campaign.'}
          </p>
          {canManageCampaigns && (
            <div className="mt-4 flex flex-wrap items-center gap-2">
              {onAssignCampaign && <Button type="button" onClick={onAssignCampaign}>Assign campaign</Button>}
              {onCreateCampaign && (
                <Button type="button" variant={onAssignCampaign ? 'outline' : 'default'} onClick={onCreateCampaign}>
                  <Plus className="mr-2 h-4 w-4" aria-hidden="true" />New campaign
                </Button>
              )}
              {!onCreateCampaign && newCampaignBlockedReason && <p className="text-xs text-muted-foreground">{newCampaignBlockedReason}</p>}
            </div>
          )}
        </section>
      ) : (
        <>
          <div>
            <div className="mb-2.5 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
              <h2 className="text-lg font-semibold tracking-tight">Campaign results</h2>
              <p className={`text-xs ${freshness?.stale ? 'font-semibold text-amber-800' : 'text-muted-foreground'}`}>
                Campaign lifetime · {freshness?.label ?? 'Not synced yet'}
              </p>
            </div>
            <CampaignResultCards campaign={campaign} available={Boolean(campaign.last_synced_at) || campaign.analytics.emails_sent_count > 0} providerLabel={providerLabel} />
          </div>

          <div className="grid items-start gap-4 md:grid-cols-[minmax(0,1.6fr)_minmax(215px,0.9fr)] xl:grid-cols-[minmax(0,2fr)_minmax(260px,1fr)]">
            {!connected || !hasProviderCampaign ? (
              <section className="rounded-xl border bg-card p-5 text-sm text-muted-foreground">
                <h2 className="mb-1 text-lg font-semibold text-foreground">Conversations</h2>
                {!connected
                  ? `${providerLabel} is not connected, so conversations cannot be read.`
                  : `This campaign has not been created in ${providerLabel} yet, so no host has replied.`}
              </section>
            ) : (
              <ConversationList
                ref={headingRef}
                conversations={listed}
                counts={counts}
                filter={filter}
                onFilter={setFilter}
                includeAutomatic={includeAutomatic}
                onIncludeAutomatic={setIncludeAutomatic}
                onOpen={openConversation}
                campaignName={campaignName}
                loading={conversationsQuery.isLoading}
                error={conversationsQuery.error instanceof Error ? conversationsQuery.error : null}
                onRetry={() => void conversationsQuery.refetch()}
                notice={notices || null}
                repliesHref={repliesHref}
              />
            )}
            <SendingHealthCard
              campaign={campaign}
              providerLabel={providerLabel}
              connected={connected}
              freshness={freshness}
              canManage={canManageCampaigns}
              syncing={syncMutation.isPending}
              onSync={() => syncMutation.mutate()}
              optionsHref={`${detailHref}?tab=options`}
              mailboxesHref={`${baseHref}/mailboxes`}
              connectionHref={`${baseHref}/client-campaigns`}
            />
          </div>
          {checked && (
            <p className="text-xs text-muted-foreground">
              Conversations read from {providerLabel} {checked}. Statuses and drafts are saved in Get On A Pod; replies are sent from {providerLabel}.
            </p>
          )}
        </>
      )}

      <ConversationPanel
        open={Boolean(openKey) && hasProviderCampaign}
        conversation={open}
        loading={conversationsQuery.isLoading}
        clientName={client.name}
        campaignName={open ? campaignNames.get(open.provider_campaign_id) ?? campaign?.name ?? null : campaign?.name ?? null}
        providerLabel={providerLabel}
        canEdit={Boolean(data?.can_edit)}
        draftText={draftText}
        onDraftText={(text) => { if (open) setDrafts((current) => ({ ...current, [open.key]: text })) }}
        onSaveDraft={saveDraft}
        draftWrite={{
          pending: draftMutation.isPending,
          error: open && draftError?.key === open.key ? draftError.message : null,
          retry: saveDraft,
          savedAt: open ? savedAt[open.key] ?? open.draft?.saved_at ?? null : null,
        }}
        onStatus={setStatus}
        statusWrite={{
          pending: statusMutation.isPending,
          error: open && statusError?.key === open.key ? statusError.message : null,
          retry: () => { if (pendingStatus.current) setStatus(pendingStatus.current) },
        }}
        onClose={closeConversation}
        onCloseAutoFocus={restoreFocus}
      />
    </div>
  )
}
