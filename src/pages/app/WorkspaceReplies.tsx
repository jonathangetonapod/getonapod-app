import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { AlertCircle, Loader2, RefreshCw } from 'lucide-react'
import { WorkspaceLayout, type PlatformWorkspaceConfig } from '@/components/workspace/WorkspaceLayout'
import { Button } from '@/components/ui/button'
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { ReplyDetail } from '@/components/workspace/replies/ReplyDetail'
import { ReplyQueue } from '@/components/workspace/replies/ReplyQueue'
import { ReplyViewTabs } from '@/components/workspace/replies/ReplyViewTabs'
import { useReplySaves } from '@/components/workspace/replies/useReplySaves'
import {
  ALL_CLIENTS, inView, normalizedEmail, replyKey, scopeReplies, sortReplies, viewCounts,
  type ReplyContext, type ReplySort, type ReplyView,
} from '@/components/workspace/replies/repliesModel'
import { useAuth } from '@/contexts/AuthContext'
import { useMediaQuery } from '@/hooks/useMediaQuery'
import { MY_WORKSPACE_BASE_HREF, selectedWorkspaceBaseHref } from '@/lib/workspaceRoutes'
import { workspaceLogoUrl } from '@/lib/workspaceLogo'
import { getAdminWorkspaceView } from '@/services/adminWorkspaces'
import { getWorkspaceMailboxes, getWorkspaceRecentReplies, type WorkspaceRecentReply } from '@/services/workspaceCampaigns'

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
// The most the server returns; one paged read per campaign, newest first.
const REPLY_LIMIT = 200
const PAGE = 25
const DESKTOP_QUERY = '(min-width: 1024px)'
// On a phone the open conversation lives in the URL, so the browser's Back closes it too.
const OPEN_PARAM = 'reply'

interface WorkspaceRepliesProps {
  platformWorkspaceId?: string
}

/**
 * Every host who wrote back to any client's campaign: a queue beside a
 * reading pane on desktop, one pane at a time on a phone. Mail is read live
 * from the sending platform and rendered as text, never markup; nothing is
 * stored except a relationship someone chooses to add.
 */
const WorkspaceReplies = ({ platformWorkspaceId }: WorkspaceRepliesProps) => {
  const { isPlatformAdmin, membership, user, workspace } = useAuth()
  const isPlatformWorkspace = platformWorkspaceId !== undefined
  const selectedWorkspaceId = (platformWorkspaceId || '').toLowerCase()
  const workspaceId = (isPlatformWorkspace ? selectedWorkspaceId : workspace?.id || '').toLowerCase()
  const validWorkspaceId = UUID_PATTERN.test(workspaceId)
  const canManage = Boolean(
    isPlatformWorkspace || isPlatformAdmin || membership?.role === 'owner' || membership?.role === 'admin',
  )
  const isDesktop = useMediaQuery(DESKTOP_QUERY)
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const openKey = searchParams.get(OPEN_PARAM)

  const [search, setSearch] = useState('')
  const [clientFilter, setClientFilter] = useState(ALL_CLIENTS)
  const [view, setView] = useState<ReplyView>('all')
  const [includeAutomatic, setIncludeAutomatic] = useState(false)
  const [sort, setSort] = useState<ReplySort>('newest')
  const [shown, setShown] = useState(PAGE)
  const [selectedKey, setSelectedKey] = useState<string | null>(openKey)
  const listScroll = useRef(0)
  const openedHere = useRef(false)
  const headingRef = useRef<HTMLHeadingElement>(null)
  const detailPaneRef = useRef<HTMLElement>(null)
  const inboxRef = useRef<HTMLDivElement>(null)

  const selectedWorkspaceQuery = useQuery({
    queryKey: ['platform', user?.id || 'unknown', 'workspace', selectedWorkspaceId, 'replies'],
    queryFn: ({ signal }) => getAdminWorkspaceView(selectedWorkspaceId, signal),
    enabled: isPlatformWorkspace && validWorkspaceId,
    retry: false,
    gcTime: 0,
  })
  const selectedWorkspaceReady = !isPlatformWorkspace || Boolean(selectedWorkspaceQuery.data?.workspace)
  const repliesQuery = useQuery({
    queryKey: ['workspace-replies-page', workspaceId],
    queryFn: () => getWorkspaceRecentReplies(workspaceId, { limit: REPLY_LIMIT }),
    enabled: validWorkspaceId && selectedWorkspaceReady,
    retry: false,
    staleTime: 60_000,
  })
  const data = repliesQuery.data
  // The workspace's own sending addresses, to tell the team's mail from a host's.
  // Best effort: without it every reply is treated as a host's, as before.
  const mailboxesQuery = useQuery({
    queryKey: ['workspace-replies-page', workspaceId, 'mailboxes'],
    queryFn: () => getWorkspaceMailboxes(workspaceId),
    enabled: Boolean(data?.supported && data.replies.length > 0),
    retry: false,
    staleTime: 5 * 60_000,
  })
  const teamEmails = useMemo(() => {
    const emails = new Set<string>()
    for (const account of mailboxesQuery.data?.accounts ?? []) {
      const email = normalizedEmail(account.email)
      if (email) emails.add(email)
    }
    const own = normalizedEmail(user?.email)
    if (own) emails.add(own)
    return emails
  }, [mailboxesQuery.data?.accounts, user?.email])
  const isTeam = useCallback((reply: WorkspaceRecentReply) => {
    const email = normalizedEmail(reply.from_email)
    return Boolean(email && teamEmails.has(email))
  }, [teamEmails])

  const saves = useReplySaves(workspaceId)
  const context: ReplyContext = useMemo(
    () => ({ relationshipOf: saves.relationshipOf, isTeam }),
    [saves.relationshipOf, isTeam],
  )

  const clients = useMemo(() => {
    const byId = new Map<string, string>()
    for (const reply of data?.replies ?? []) byId.set(reply.client.id, reply.client.name)
    return [...byId].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name))
  }, [data?.replies])
  // One client scope for the queue, the search and every count. A client that
  // dropped out of the latest read falls back to all clients everywhere at once.
  const effectiveClient = clients.some((client) => client.id === clientFilter) ? clientFilter : ALL_CLIENTS
  const filters = { search, clientId: effectiveClient, includeAutomatic, sort }
  const scoped = scopeReplies(data?.replies ?? [], filters)
  const counts = viewCounts(scoped, context)
  const visible = sortReplies(scoped.filter((reply) => inView(reply, view, context)), sort)
  const automaticCount = scopeReplies(data?.replies ?? [], { ...filters, includeAutomatic: true })
    .filter((reply) => reply.automated).length

  const openReply = openKey ? data?.replies.find((reply) => replyKey(reply) === openKey) ?? null : null
  const mobileDetail = !isDesktop && Boolean(openReply)
  const selected = isDesktop
    ? visible.find((reply) => replyKey(reply) === selectedKey) ?? visible[0] ?? null
    : openReply

  // Phone: returning to the list puts it back where it was and on the row just read.
  const wasMobileDetail = useRef(mobileDetail)
  useLayoutEffect(() => {
    if (wasMobileDetail.current === mobileDetail) return
    wasMobileDetail.current = mobileDetail
    if (mobileDetail) {
      inboxRef.current?.scrollIntoView?.({ block: 'start' })
      headingRef.current?.focus({ preventScroll: true })
      return
    }
    openedHere.current = false
    // Widening to desktop also ends the phone detail; the list never left then.
    if (isDesktop) return
    window.scrollTo?.(0, listScroll.current)
    const row = [...document.querySelectorAll<HTMLElement>('[data-reply-key]')]
      .find((element) => element.dataset.replyKey === selectedKey)
    row?.focus({ preventScroll: true })
  }, [isDesktop, mobileDetail, selectedKey])

  // A browser Back or a deep link changes the open reply; follow it.
  useEffect(() => {
    if (openKey) setSelectedKey(openKey)
  }, [openKey])

  useEffect(() => {
    if (isDesktop && detailPaneRef.current) detailPaneRef.current.scrollTop = 0
  }, [isDesktop, selected?.id])

  const resetPaging = () => setShown(PAGE)
  const selectReply = (reply: WorkspaceRecentReply) => {
    const key = replyKey(reply)
    setSelectedKey(key)
    if (isDesktop) return
    listScroll.current = window.scrollY
    openedHere.current = true
    setSearchParams((current) => {
      const next = new URLSearchParams(current)
      next.set(OPEN_PARAM, key)
      return next
    })
  }
  const closeReply = () => {
    if (openedHere.current) {
      navigate(-1)
      return
    }
    setSearchParams((current) => {
      const next = new URLSearchParams(current)
      next.delete(OPEN_PARAM)
      return next
    }, { replace: true })
  }
  const resetFilters = () => {
    setView('all')
    setClientFilter(ALL_CLIENTS)
    setSearch('')
    setIncludeAutomatic(false)
    setSort('newest')
    resetPaging()
  }

  const baseHref = isPlatformWorkspace ? selectedWorkspaceBaseHref(selectedWorkspaceId) : MY_WORKSPACE_BASE_HREF
  const selectedWorkspace = selectedWorkspaceQuery.data?.workspace
  const platformWorkspace: PlatformWorkspaceConfig | undefined = isPlatformWorkspace
    ? {
        workspaceId,
        workspaceName: selectedWorkspace?.name || 'Client workspace',
        logoUrl: workspaceLogoUrl(selectedWorkspace?.id, selectedWorkspace?.logo_path, selectedWorkspace?.logo_updated_at),
        baseHref,
      }
    : undefined

  if (!validWorkspaceId || (isPlatformWorkspace && selectedWorkspaceQuery.error)) {
    return (
      <WorkspaceLayout platformWorkspace={platformWorkspace}>
        <Card>
          <CardHeader>
            <CardTitle>Workspace unavailable</CardTitle>
            <CardDescription>
              {selectedWorkspaceQuery.error instanceof Error
                ? selectedWorkspaceQuery.error.message
                : 'Your account does not have an active workspace.'}
            </CardDescription>
          </CardHeader>
        </Card>
      </WorkspaceLayout>
    )
  }

  return (
    <WorkspaceLayout platformWorkspace={platformWorkspace}>
      <div className="mx-auto max-w-[1590px]">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-4xl font-bold leading-none tracking-tight sm:text-5xl">
              Replies<span className="text-primary">.</span>
            </h1>
            <p className="mt-2 text-sm text-muted-foreground sm:text-base">
              Review host responses and keep the connections that matter.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Select value={effectiveClient} onValueChange={(value) => { setClientFilter(value); resetPaging() }}>
              <SelectTrigger className="w-full min-w-0 sm:w-52" aria-label="Client"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL_CLIENTS}>All clients</SelectItem>
                {clients.map((client) => <SelectItem key={client.id} value={client.id}>{client.name}</SelectItem>)}
              </SelectContent>
            </Select>
            <Button type="button" variant="outline" onClick={() => void repliesQuery.refetch()} disabled={repliesQuery.isFetching}>
              {repliesQuery.isFetching ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <RefreshCw className="mr-2 h-4 w-4" />}Refresh
            </Button>
          </div>
        </div>

        {repliesQuery.isPending ? (
          <div className="mt-6 space-y-3" role="status" aria-label="Loading replies">
            <Skeleton className="h-14 w-full" />
            <Skeleton className="h-14 w-full" />
            <Skeleton className="h-14 w-full" />
          </div>
        ) : repliesQuery.isError ? (
          <div role="alert" className="mt-6 flex flex-col gap-3 rounded-md border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900 sm:flex-row sm:items-center sm:justify-between">
            <p className="flex items-start gap-2">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              {repliesQuery.error instanceof Error ? repliesQuery.error.message : 'Replies could not be read.'}
            </p>
            <Button type="button" size="sm" variant="outline" onClick={() => void repliesQuery.refetch()}>Try again</Button>
          </div>
        ) : data && !data.supported ? (
          <p className="mt-6 rounded-lg border border-dashed p-6 text-sm text-muted-foreground">
            {data.provider_label} does not let us read campaign replies yet. Read them in {data.provider_label}.
          </p>
        ) : (
          <>
            <div hidden={mobileDetail}>
              <ReplyViewTabs view={view} counts={counts} onChange={(next) => { setView(next); resetPaging() }} />
            </div>
            <div
              ref={inboxRef}
              className="overflow-hidden rounded-xl border bg-card shadow-sm lg:grid lg:h-[calc(100dvh-17rem)] lg:max-h-[950px] lg:min-h-[560px] lg:grid-cols-[minmax(300px,0.85fr)_minmax(0,1.35fr)]"
            >
              <div hidden={mobileDetail} className="min-h-0 lg:flex lg:flex-col">
                <ReplyQueue
                  replies={visible}
                  shown={shown}
                  onShowMore={() => setShown((value) => value + PAGE)}
                  selectedKey={selected ? replyKey(selected) : selectedKey}
                  onSelect={selectReply}
                  isSaved={(reply) => Boolean(saves.relationshipOf(reply))}
                  isTeam={isTeam}
                  search={search}
                  onSearch={(value) => { setSearch(value); resetPaging() }}
                  includeAutomatic={includeAutomatic}
                  onIncludeAutomatic={(value) => { setIncludeAutomatic(value); resetPaging() }}
                  automaticCount={automaticCount}
                  sort={sort}
                  onSort={(value) => { setSort(value); resetPaging() }}
                  view={view}
                  inboxEmpty={(data?.replies.length ?? 0) === 0}
                  onReset={resetFilters}
                />
              </div>
              {(isDesktop || mobileDetail) && (
                <section ref={detailPaneRef} aria-label="Selected conversation" className="min-w-0 lg:overflow-auto">
                  {selected ? (
                    <ReplyDetail
                      ref={headingRef}
                      reply={selected}
                      team={isTeam(selected)}
                      relationshipId={saves.relationshipOf(selected)}
                      save={saves.stateOf(selected)}
                      canManage={canManage}
                      baseHref={baseHref}
                      onSave={(reply) => void saves.save(reply)}
                      onBack={isDesktop ? undefined : closeReply}
                    />
                  ) : (
                    <p className="p-7 text-sm text-muted-foreground">Select a conversation to read its reply.</p>
                  )}
                </section>
              )}
            </div>
            {data && (data.truncated || data.failed_campaigns > 0) && (
              <p className="mt-3 text-xs text-muted-foreground">
                {data.failed_campaigns > 0
                  ? `${data.failed_campaigns} campaign${data.failed_campaigns === 1 ? '' : 's'} could not be read this time. `
                  : ''}
                Showing the newest replies from the most recently active campaigns; each campaign's Replies tab has its full list.
              </p>
            )}
          </>
        )}
      </div>
    </WorkspaceLayout>
  )
}

export default WorkspaceReplies
