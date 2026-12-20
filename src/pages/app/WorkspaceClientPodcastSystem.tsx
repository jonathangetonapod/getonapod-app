import { toast } from 'sonner'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { Link, useSearchParams } from 'react-router-dom'
import { ArrowUpRight, Bell, CalendarDays, Inbox, LayoutGrid, Search, UsersRound, X } from 'lucide-react'
import { useAuth } from '@/contexts/AuthContext'
import { WorkspaceLayout, type PlatformWorkspaceConfig } from '@/components/workspace/WorkspaceLayout'
import { ClientBookingDialog } from '@/components/workspace/ClientBookingDialog'
import { OpportunityDetailSheet } from '@/components/workspace/OpportunityDetailSheet'
import { ClientMark } from '@/components/workspace/clients/ClientMark'
import { AttentionQueue } from '@/components/workspace/pipeline/AttentionQueue'
import { ClientPipelineTable, type ClientTableFilter } from '@/components/workspace/pipeline/ClientPipelineTable'
import { ClientRecordPanel } from '@/components/workspace/pipeline/ClientRecordPanel'
import { PipelineCalendar, type PipelineCalendarState } from '@/components/workspace/pipeline/PipelineCalendar'
import { PipelineListPanel } from '@/components/workspace/pipeline/PipelineListPanel'
import { PipelineMetrics } from '@/components/workspace/pipeline/PipelineMetrics'
import { PrepPanel } from '@/components/workspace/pipeline/PrepPanel'
import { monthOf } from '@/components/workspace/pipeline/pipelineCalendarView'
import {
  actionQueue,
  buildClientRollup,
  conversationItems,
  formattedDate,
  funnelStages,
  kpiCounts,
  PIPELINE_KPI_LABELS,
  publishedItems,
  queueRanks,
  stageItems,
  upcomingRecordingItems,
  type ClientRollup,
  type FunnelStage,
  type PipelineAction,
  type PipelineKpi,
} from '@/components/workspace/pipeline/pipelineRollup'
import { safeExternalUrl } from '@/lib/externalUrl'
import { MY_WORKSPACE_BASE_HREF, selectedWorkspaceBaseHref } from '@/lib/workspaceRoutes'
import { workspaceLogoUrl } from '@/lib/workspaceLogo'
import { saveWorkspaceClientBooking, type WorkspaceClientBooking } from '@/services/clients'
import {
  getWorkspaceClientPodcastSystem,
  type ClientPodcastLifecycleStage,
  type ClientPodcastSystemItem,
} from '@/services/clientPodcastSystem'
import '@/components/workspace/pipeline/pipeline.css'

interface WorkspaceClientPodcastSystemProps {
  platformWorkspaceId?: string
}

/** What the side panel is showing. One at a time; the page underneath keeps its state. */
type PanelState =
  | { kind: 'client'; clientId: string }
  | { kind: 'stage'; clientId: string; stage: FunnelStage['key'] }
  | { kind: 'metric'; metric: Exclude<PipelineKpi, 'attention'> }
  | { kind: 'prep'; itemId: string }

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const STATUS_ORDER: Record<string, number> = { active: 0, paused: 1, churned: 2 }

const STAGE_LABELS: Record<ClientPodcastLifecycleStage, string> = {
  awaiting_review: 'To review',
  approved: 'Approved',
  contact_needed: 'Needs contact',
  research_needed: 'Needs research',
  ready: 'Ready to launch',
  outreach: 'Outreach',
  conversation: 'Open conversation',
  booked: 'Booked',
  recorded: 'Recorded',
  published: 'Published',
}

function localToday(): string {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
}

/** Phones read a list of dates more easily than a seven-column grid. */
const prefersAgenda = () => typeof window.matchMedia === 'function' && window.matchMedia('(max-width: 720px)').matches

const matchesSearch = (rollup: ClientRollup, words: string[]) => {
  if (!words.length) return true
  const { client } = rollup
  const haystack = [client.name, client.email, client.contact_person, client.website, client.profile.positioning]
    .filter(Boolean).join(' ').toLowerCase()
  return words.every((word) => haystack.includes(word))
}

/** The placement as the booking dialog edits it, seeded from the shortlist row. */
function bookingSeed(item: ClientPodcastSystemItem): WorkspaceClientBooking {
  const base = {
    client_id: item.client.id,
    podcast_id: item.podcast.podscan_id ?? null,
    /*
     * The shortlist row, not the catalog show. item.id is the
     * client_dashboard_podcasts row; item.podcast.id is the global podcasts
     * row, and bookings_shortlist_podcast_fk points at the former by
     * (client_id, shortlist_podcast_id). Sending the catalog id made every
     * placement logged from this page fail the constraint.
     */
    shortlist_podcast_id: item.id,
    podcast_name: item.podcast.name,
    podcast_url: item.podcast.url ?? null,
  }
  if (!item.booking) {
    // Not yet a booking: the operator only chooses a stage and a date.
    return {
      ...base, id: '', host_name: null, scheduled_date: null, recording_date: null, publish_date: null,
      status: 'conversation_started', episode_url: null, prep_sent: false, notes: null, created_at: '', updated_at: '',
    }
  }
  const { booking } = item
  return {
    ...base,
    id: booking.id,
    host_name: booking.host_name,
    conversation_date: booking.conversation_date,
    scheduled_date: booking.scheduled_date,
    recording_date: booking.recording_date,
    publish_date: booking.publish_date,
    status: booking.status,
    episode_url: booking.episode_url,
    prep_sent: booking.prep_sent,
    notes: booking.notes,
    created_at: booking.created_at,
    updated_at: booking.updated_at,
  }
}

const PipelineSkeleton = () => (
  <div role="status" aria-label="Loading the pipeline">
    <div className="ppl-sectionhead"><span className="ppl-skeleton" style={{ width: 170, height: 24 }} /></div>
    <div className="ppl-box">
      {[0, 1, 2].map((row) => (
        <div key={row} className="ppl-task">
          <span className="ppl-flex"><span className="ppl-skeleton" style={{ width: 44, height: 44 }} /><span className="ppl-skeleton" style={{ width: '55%', height: 18 }} /></span>
          <span className="ppl-skeleton" style={{ width: '70%', height: 16 }} />
          <span className="ppl-skeleton" style={{ height: 34 }} />
        </div>
      ))}
    </div>
    <div className="ppl-directory">
      <div className="ppl-sectionhead"><span className="ppl-skeleton" style={{ width: 150, height: 24 }} /></div>
      <div className="ppl-box">
        {[0, 1, 2, 3].map((row) => (
          <div key={row} className="ppl-client" style={{ display: 'flex', gap: 14 }}>
            <span className="ppl-skeleton" style={{ width: 35, height: 35 }} />
            <span className="ppl-skeleton" style={{ flex: 1, height: 18 }} />
          </div>
        ))}
      </div>
    </div>
    <span className="sr-only">Building the pipeline…</span>
  </div>
)

const WorkspaceClientPodcastSystem = ({ platformWorkspaceId }: WorkspaceClientPodcastSystemProps) => {
  const { isPlatformAdmin, membership, user, workspace } = useAuth()
  const [searchParams, setSearchParams] = useSearchParams()
  const selectedWorkspaceId = (platformWorkspaceId || '').toLowerCase()
  const isPlatformWorkspace = platformWorkspaceId !== undefined
  const workspaceId = (isPlatformWorkspace ? selectedWorkspaceId : workspace?.id || '').toLowerCase()
  const validWorkspaceId = UUID_PATTERN.test(workspaceId)
  const baseHref = isPlatformWorkspace ? selectedWorkspaceBaseHref(selectedWorkspaceId) : MY_WORKSPACE_BASE_HREF
  const requestedClientId = (searchParams.get('client') || '').toLowerCase()
  // In the address, so a reload or the back button lands on the same view.
  const mode: 'overview' | 'calendar' = searchParams.get('view') === 'calendar' ? 'calendar' : 'overview'
  const today = localToday()

  const [selectedItemId, setSelectedItemId] = useState<string | null>(null)
  // Logging a placement from an opportunity carries the podcast across, so
  // the same show never has to be retyped to become a booking.
  const [placementItem, setPlacementItem] = useState<ClientPodcastSystemItem | null>(null)
  const [panel, setPanel] = useState<PanelState | null>(null)
  const [queueExpanded, setQueueExpanded] = useState(false)
  // The table's search and filter live here, above every panel, so opening a
  // client or a count and closing it again finds them exactly as they were.
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState<ClientTableFilter>('current')
  const [calendar, setCalendar] = useState<PipelineCalendarState>(() => ({ month: monthOf(today), kind: 'all', agenda: prefersAgenda() }))
  const searchRef = useRef<HTMLInputElement>(null)

  /*
   * Keyed by person and workspace: another workspace's pipeline is a different
   * cache entry, so nothing of the last one is drawn while this one loads, and
   * a late answer for the old key can never land in the new one.
   */
  const systemQuery = useQuery({
    queryKey: ['workspace-client-podcast-system', user?.id || 'unknown', workspaceId],
    queryFn: () => getWorkspaceClientPodcastSystem(workspaceId),
    enabled: validWorkspaceId,
    retry: false,
    staleTime: 30_000,
  })
  const system = systemQuery.data
  const refetchSystem = systemQuery.refetch
  const canManage = Boolean(system?.can_manage || isPlatformAdmin || membership?.role === 'owner' || membership?.role === 'admin')

  const allRollups = useMemo(
    () => (system?.clients || []).map((client) => buildClientRollup(client, system?.items || [], today, baseHref)),
    [system?.clients, system?.items, today, baseHref],
  )
  const focusRollup = UUID_PATTERN.test(requestedClientId)
    ? allRollups.find((rollup) => rollup.client.id === requestedClientId) || null
    : null
  const focusClientId = focusRollup?.client.id || null
  // Everything on the page reads this one scope: the stats, the queue, the
  // table, the calendar and every panel.
  const scoped = useMemo(() => (focusRollup ? [focusRollup] : allRollups), [focusRollup, allRollups])
  const queue = useMemo(() => actionQueue(scoped), [scoped])
  const counts = system ? kpiCounts(scoped, queue) : null
  const scopedItems = useMemo(() => scoped.flatMap((rollup) => rollup.items), [scoped])
  const scopeName = focusRollup ? focusRollup.client.name : 'All clients'

  const tableRollups = useMemo(() => {
    const ranks = queueRanks(queue)
    const words = search.trim().toLowerCase().split(/\s+/u).filter(Boolean)
    const visible = focusRollup ? [focusRollup] : allRollups.filter((rollup) => {
      const { status } = rollup.client
      if (filter === 'attention' ? !rollup.needsAttention : filter === 'current' ? status !== 'active' && status !== 'paused' : status !== filter) return false
      return matchesSearch(rollup, words)
    })
    return [...visible].sort((left, right) => (
      (STATUS_ORDER[left.client.status] ?? 3) - (STATUS_ORDER[right.client.status] ?? 3)
      // Then in the order of the queue: whoever is due first is listed first.
      || (ranks.get(left.client.id) ?? Infinity) - (ranks.get(right.client.id) ?? Infinity)
      || (right.lastActivityAt || '').localeCompare(left.lastActivityAt || '')
      || left.client.name.localeCompare(right.client.name)
    ))
  }, [allRollups, filter, focusRollup, queue, search])

  // Arriving from a reply in the inbox: open the placement that reply belongs
  // to, resolved by the show, since the inbox knows the podcast and not the
  // shortlist row.
  const requestedPodcastId = (searchParams.get('podcast') || '').trim().toLowerCase()
  const linkedItem = requestedPodcastId && requestedClientId
    ? system?.items.find((item) => (
      item.client.id === requestedClientId
      && item.podcast.podscan_id.trim().toLowerCase() === requestedPodcastId
    )) || null
    : null
  const selectedItem = system?.items.find((item) => item.id === selectedItemId) || linkedItem || null

  const platformWorkspace: PlatformWorkspaceConfig | undefined = isPlatformWorkspace
    ? {
        workspaceId,
        workspaceName: system?.workspace.name || 'Client workspace',
        logoUrl: workspaceLogoUrl(system?.workspace.id, system?.workspace.logo_path, system?.workspace.logo_updated_at),
        baseHref,
      }
    : undefined

  const updateParams = (change: (next: URLSearchParams) => void, replace = false) => {
    const next = new URLSearchParams(searchParams)
    change(next)
    setSearchParams(next, { replace })
  }
  const chooseClient = (clientId: string | null) => {
    updateParams((next) => {
      if (clientId) next.set('client', clientId)
      else next.delete('client')
      // A linked show belongs to the client it was opened under.
      next.delete('podcast')
    })
    setSelectedItemId(null)
    setPanel(null)
  }
  const chooseMode = (next: 'overview' | 'calendar') => updateParams((params) => {
    if (next === 'calendar') params.set('view', 'calendar')
    else params.delete('view')
  })
  const showQueue = () => {
    setPanel(null)
    if (mode !== 'overview') chooseMode('overview')
    setQueueExpanded(true)
    // After the overview has rendered its rows.
    window.requestAnimationFrame(() => {
      const section = document.getElementById('pipeline-attention')
      section?.scrollIntoView?.({ behavior: 'smooth', block: 'start' })
      section?.querySelector<HTMLElement>('.ppl-action')?.focus({ preventScroll: true })
    })
  }
  const openMetric = (kpi: PipelineKpi) => (kpi === 'attention' ? showQueue() : setPanel({ kind: 'metric', metric: kpi }))
  const openItem = (itemId: string) => setSelectedItemId(itemId)
  const actOn = (action: PipelineAction) => {
    if (action.target.kind !== 'item') return
    if (action.prep) setPanel({ kind: 'prep', itemId: action.target.itemId })
    else setSelectedItemId(action.target.itemId)
  }

  /*
   * Prep is a status on the placement, written through the same save the
   * booking dialog uses. The row leaves the queue only when the reloaded
   * pipeline says so; a failed save leaves the panel open to try again.
   */
  const prepMutation = useMutation({
    mutationFn: ({ item, sent }: { item: ClientPodcastSystemItem; sent: boolean; undo?: boolean }) => {
      const booking = item.booking!
      return saveWorkspaceClientBooking(workspaceId, item.client.id, {
        podcast_name: item.podcast.name,
        podcast_url: item.podcast.url ?? null,
        host_name: booking.host_name,
        status: booking.status,
        scheduled_date: booking.scheduled_date,
        recording_date: booking.recording_date,
        publish_date: booking.publish_date,
        episode_url: booking.episode_url,
        notes: booking.notes,
        prep_sent: sent,
      }, booking.id)
    },
    onSuccess: async (_saved, { item, sent, undo }) => {
      const refreshed = await refetchSystem()
      setPanel((current) => (current?.kind === 'prep' && current.itemId === item.id ? null : current))
      const label = `${item.podcast.name} for ${item.client.name}`
      if (undo) {
        toast.success(`Prep reopened: ${label}.`)
        return
      }
      const latest = refreshed.data?.items.find((candidate) => candidate.id === item.id)
      toast.success(sent ? `Prep marked as sent: ${label}.` : `Prep reopened: ${label}.`, sent && latest?.booking ? {
        // Reversible: it only flips the status back. Nothing was emailed.
        action: { label: 'Undo', onClick: () => prepMutation.mutate({ item: latest, sent: false, undo: true }) },
      } : undefined)
    },
    onError: (error) => {
      if ((error as { code?: string | null })?.code === 'BOOKING_NOT_FOUND') {
        toast.error('This placement was removed elsewhere. The pipeline has been refreshed.')
        setPanel(null)
        void refetchSystem()
        return
      }
      toast.error(error instanceof Error ? `${error.message} Prep was not changed.` : 'Prep could not be saved. Nothing was changed.')
    },
  })

  useEffect(() => {
    if (!system || !requestedClientId || focusRollup) return
    // The podcast param rides on the client: with no resolvable client it can
    // never open anything, and it used to linger in the address doing nothing.
    updateParams((next) => { next.delete('client'); next.delete('podcast') }, true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requestedClientId, focusRollup, system])

  // A deep link naming a show this client's shortlist does not carry, such as
  // an inbound "View placement" for a show never shortlisted here, must not
  // sit silently in the address while the page looks like nothing happened.
  useEffect(() => {
    if (!system || !requestedPodcastId || !requestedClientId || linkedItem || !focusRollup) return
    toast.info('That show is not on this client’s list, so there is no placement to open.')
    updateParams((next) => next.delete('podcast'), true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [linkedItem, requestedClientId, requestedPodcastId, focusRollup, system])

  // "/" jumps to the client search, as the hint in the box says.
  const onSlash = useCallback((event: KeyboardEvent) => {
    if (event.key !== '/' || event.ctrlKey || event.metaKey || event.altKey) return
    const target = event.target as HTMLElement | null
    if (target?.closest('input, textarea, select, [contenteditable="true"], [role="dialog"], [role="menu"]')) return
    if (!searchRef.current) return
    event.preventDefault()
    searchRef.current.focus()
  }, [])
  useEffect(() => {
    document.addEventListener('keydown', onSlash)
    return () => document.removeEventListener('keydown', onSlash)
  }, [onSlash])

  if (!validWorkspaceId) {
    return (
      <WorkspaceLayout platformWorkspace={platformWorkspace} variant="directory" hidePageName>
        <div className="ppl"><div className="ppl-state"><b>Workspace unavailable</b><p>Your account does not have an active workspace.</p></div></div>
      </WorkspaceLayout>
    )
  }

  const rollupFor = (clientId: string) => allRollups.find((rollup) => rollup.client.id === clientId) || null
  const panelRollup = panel && (panel.kind === 'client' || panel.kind === 'stage') ? rollupFor(panel.clientId) : null
  const panelItem = panel?.kind === 'prep' ? system?.items.find((item) => item.id === panel.itemId) || null : null
  const closePanel = () => setPanel(null)
  const openClient = (clientId: string) => setPanel({ kind: 'client', clientId })
  const openStage = (clientId: string, stage: FunnelStage['key']) => setPanel({ kind: 'stage', clientId, stage })
  const finderHref = `${baseHref}/podcast-finder${focusRollup?.client.status === 'active' ? `?client=${encodeURIComponent(focusRollup.client.id)}` : ''}`
  const itemLine = (item: ClientPodcastSystemItem) => STAGE_LABELS[item.stage] ?? item.stage

  const renderPanel = () => {
    if (!panel || !system) return null
    if (panel.kind === 'client' && panelRollup) {
      return (
        <ClientRecordPanel
          rollup={panelRollup}
          baseHref={baseHref}
          canManage={canManage}
          focused={focusClientId === panelRollup.client.id}
          onClose={closePanel}
          onOpenStage={openStage}
          onFocusClient={chooseClient}
        />
      )
    }
    if (panel.kind === 'stage' && panelRollup) {
      const stage = funnelStages(panelRollup, baseHref).find((candidate) => candidate.key === panel.stage)!
      const findsPodcasts = (stage.key === 'podcasts' || stage.key === 'review') && panelRollup.client.status === 'active'
      return (
        <PipelineListPanel
          title={stage.label}
          scope={panelRollup.client.name}
          items={stageItems(panelRollup, stage.key)}
          describe={itemLine}
          showClient={false}
          emptyTitle={`No ${stage.label.toLowerCase()} yet`}
          emptyDetail="There are no matching shows for this client."
          onOpenItem={openItem}
          onClose={closePanel}
        >
          <Link className="ppl-btn ppl-outline" to={stage.href}>
            <ArrowUpRight aria-hidden="true" size={17} />{stage.key === 'outreach' ? 'Open client campaign' : stage.key === 'placements' ? 'Open placements' : 'Open in client shortlist'}
          </Link>
          {findsPodcasts && (
            <Link className="ppl-btn ppl-primary" to={`${baseHref}/podcast-finder?client=${encodeURIComponent(panelRollup.client.id)}`}>
              <Search aria-hidden="true" />Find podcasts
            </Link>
          )}
        </PipelineListPanel>
      )
    }
    if (panel.kind === 'prep' && panelItem) {
      return (
        <PrepPanel
          item={panelItem}
          client={rollupFor(panelItem.client.id)?.client || null}
          canManage={canManage}
          saving={prepMutation.isPending}
          onMarkPrep={(item, sent) => prepMutation.mutate({ item, sent })}
          onUpdatePlacement={setPlacementItem}
          onOpenItem={openItem}
          onClose={closePanel}
        />
      )
    }
    if (panel.kind !== 'metric') return null
    const active = scoped.filter((rollup) => rollup.client.status === 'active')
    const title = PIPELINE_KPI_LABELS[panel.metric]
    if (panel.metric === 'active') {
      return (
        <PipelineListPanel
          title={title}
          scope={scopeName}
          clients={active.map((rollup) => rollup.client)}
          emptyTitle="No active clients"
          emptyDetail={focusRollup ? `This client is ${focusRollup.client.status === 'churned' ? 'archived' : focusRollup.client.status}.` : 'No client in this workspace is active.'}
          onOpenClient={openClient}
          onClose={closePanel}
        >
          <Link className="ppl-btn ppl-outline" to={`${baseHref}/clients`}><ArrowUpRight aria-hidden="true" size={17} />Open Clients</Link>
        </PipelineListPanel>
      )
    }
    if (panel.metric === 'conversations') {
      return (
        <PipelineListPanel
          title={title}
          scope={scopeName}
          items={active.flatMap(conversationItems).sort((left, right) => (right.last_activity_at || '').localeCompare(left.last_activity_at || '') || left.id.localeCompare(right.id))}
          describe={(item) => (item.conversation?.replied ? 'Host replied' : 'Open conversation')}
          showClient={!focusRollup}
          emptyTitle="No open conversations"
          emptyDetail="Host replies appear here once a conversation starts."
          onOpenItem={openItem}
          onClose={closePanel}
        >
          <Link className="ppl-btn ppl-outline" to={`${baseHref}/replies`}><Inbox aria-hidden="true" size={17} />Open Replies</Link>
        </PipelineListPanel>
      )
    }
    if (panel.metric === 'recordings') {
      const recordings = active.flatMap((rollup) => upcomingRecordingItems(rollup, today))
        .sort((left, right) => left.booking!.recording_date!.localeCompare(right.booking!.recording_date!) || left.id.localeCompare(right.id))
      return (
        <PipelineListPanel
          title={title}
          scope={scopeName}
          items={recordings}
          describe={(item) => `Records ${formattedDate(item.booking?.recording_date)}`}
          showClient={!focusRollup}
          emptyTitle="No upcoming recordings"
          emptyDetail="Booked recordings with a date appear here, earliest first."
          onOpenItem={openItem}
          onClose={closePanel}
        >
          <button
            type="button"
            className="ppl-btn ppl-outline"
            onClick={() => {
              setCalendar((current) => ({ ...current, kind: 'recording', month: monthOf(recordings[0]?.booking?.recording_date || today) }))
              setPanel(null)
              chooseMode('calendar')
            }}
          >
            <CalendarDays aria-hidden="true" size={17} />See calendar
          </button>
        </PipelineListPanel>
      )
    }
    return (
      <PipelineListPanel
        title={title}
        scope={scopeName}
        items={scoped.flatMap(publishedItems).sort((left, right) => (right.booking?.publish_date || '').localeCompare(left.booking?.publish_date || '') || left.id.localeCompare(right.id))}
        describe={(item) => (item.booking?.publish_date ? `Published ${formattedDate(item.booking.publish_date)}` : 'Published · no release date saved')}
        showClient={!focusRollup}
        emptyTitle="No published episodes yet"
        emptyDetail="Episodes appear here once a placement is marked published."
        onOpenItem={openItem}
        onClose={closePanel}
      />
    )
  }

  return (
    <WorkspaceLayout
      platformWorkspace={platformWorkspace}
      variant="directory"
      hidePageName
      headerActions={system && system.clients.length > 0 ? (
        <button type="button" className="ppl-bell" data-dot={queue.length > 0} title="Pipeline actions" aria-label={`Pipeline actions: ${queue.length}`} onClick={showQueue}>
          <Bell aria-hidden="true" size={18} />
        </button>
      ) : undefined}
    >
      <div className="ppl">
        <div className="ppl-title">
          <h1>Pipeline</h1>
          <div className="ppl-mode" role="group" aria-label="Pipeline view">
            <button type="button" className="ppl-btn" aria-pressed={mode === 'overview'} onClick={() => chooseMode('overview')}><LayoutGrid aria-hidden="true" />Overview</button>
            <button type="button" className="ppl-btn" aria-pressed={mode === 'calendar'} onClick={() => chooseMode('calendar')}><CalendarDays aria-hidden="true" />Calendar</button>
          </div>
          <Link className="ppl-btn ppl-primary" to={finderHref}><Search aria-hidden="true" />Find podcasts</Link>
        </div>

        {focusRollup && (
          <div className="ppl-scope">
            <ClientMark name={focusRollup.client.name} imageUrl={safeExternalUrl(focusRollup.client.photo_url || '')} size="mini" />
            <b title={focusRollup.client.name}>{focusRollup.client.name}</b>
            <button type="button" className="ppl-btn ppl-linky" onClick={() => openClient(focusRollup.client.id)}>Client record</button>
            <button type="button" className="ppl-btn ppl-linky" onClick={() => chooseClient(null)}><X aria-hidden="true" size={17} />All clients</button>
          </div>
        )}

        {systemQuery.isLoading ? (
          <>
            <PipelineMetrics counts={null} onOpen={openMetric} />
            <PipelineSkeleton />
          </>
        ) : systemQuery.error || !system ? (
          <div className="ppl-state" role="alert">
            <b>Pipeline unavailable</b>
            <p>{systemQuery.error instanceof Error ? systemQuery.error.message : 'The workspace pipeline could not be loaded.'}</p>
            <button type="button" className="ppl-btn ppl-outline" onClick={() => void refetchSystem()}>Try again</button>
          </div>
        ) : system.clients.length === 0 ? (
          <div className="ppl-empty" style={{ marginTop: 23 }}>
            <UsersRound aria-hidden="true" size={24} />
            <h3>No clients in this workspace yet</h3>
            <small>Create the first client to start onboarding, build a host brief and find podcast opportunities.</small>
            <Link className="ppl-btn ppl-outline" to={`${baseHref}/clients`}>Open Clients</Link>
          </div>
        ) : (
          <>
            {system.truncated && (
              <p role="status" className="ppl-note">
                This workspace has more pipeline records than can be loaded at once, so only the most recent are shown. Open a client to see their full history.
              </p>
            )}
            <PipelineMetrics counts={counts} onOpen={openMetric} />
            {mode === 'calendar' ? (
              <PipelineCalendar
                items={scopedItems}
                singleClient={Boolean(focusRollup)}
                today={today}
                state={calendar}
                onStateChange={setCalendar}
                onOpenItem={openItem}
              />
            ) : (
              <>
                <AttentionQueue queue={queue} baseHref={baseHref} expanded={queueExpanded} onExpandedChange={setQueueExpanded} onAct={actOn} />
                <ClientPipelineTable
                  ref={searchRef}
                  rollups={tableRollups}
                  focusClientId={focusClientId}
                  baseHref={baseHref}
                  canManage={canManage}
                  search={search}
                  onSearch={setSearch}
                  filter={filter}
                  onFilter={setFilter}
                  onOpenClient={openClient}
                  onOpenStage={openStage}
                  onFocusClient={chooseClient}
                />
              </>
            )}
          </>
        )}
      </div>

      {renderPanel()}

      <OpportunityDetailSheet
        item={selectedItem}
        baseHref={baseHref}
        canManage={canManage}
        onLogPlacement={setPlacementItem}
        onOpenChange={(open) => {
          if (open) return
          setSelectedItemId(null)
          // Without this the linked placement reopens on every render.
          if (requestedPodcastId) updateParams((next) => next.delete('podcast'), true)
        }}
      />
      {placementItem && (
        <ClientBookingDialog
          open
          onOpenChange={(open) => { if (!open) setPlacementItem(null) }}
          workspaceId={workspaceId}
          clientId={placementItem.client.id}
          clientName={placementItem.client.name}
          booking={bookingSeed(placementItem)}
          onSaved={() => { setPlacementItem(null); void refetchSystem() }}
        />
      )}
    </WorkspaceLayout>
  )
}

export default WorkspaceClientPodcastSystem
