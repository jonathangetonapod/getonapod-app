import { hasOwnAiKey } from '@/lib/aiKeyUsage'
import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import {
  Activity,
  ArrowLeft,
  ArrowRight,
  BookOpenCheck,
  CalendarDays,
  CheckCircle2,
  Clock3,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  KeyRound,
  LayoutDashboard,
  Link as LinkIcon,
  Loader2,
  Mail,
  Mic2,
  Pencil,
  Plus,
  Radio,
  RefreshCw,
  Search,
  ThumbsDown,
  ThumbsUp,
  UserRound,
  Video,
} from 'lucide-react'
import { toast } from 'sonner'
import { WorkspaceLayout, type PlatformWorkspaceConfig } from '@/components/workspace/WorkspaceLayout'
import { ClientActivityCalendar } from '@/components/workspace/ClientActivityCalendar'
import { ClientBookingDialog } from '@/components/workspace/ClientBookingDialog'
import { activitiesFromBookings } from '@/components/workspace/clientActivity'
import { ClientInstantlyCampaignsCard } from '@/components/workspace/ClientInstantlyCampaignsCard'
import { ClientMailboxesCard } from '@/components/workspace/ClientMailboxesCard'
import { ClientSdrPromptsCard } from '@/components/workspace/ClientSdrPromptsCard'
import { ClientShortlistEditor, type SharedShow } from '@/components/workspace/ClientShortlistEditor'
import { approvalShareUrl } from '@/lib/approvalShare'
import { OpportunityDetailSheet } from '@/components/workspace/OpportunityDetailSheet'
import { ClientFunnel } from '@/components/workspace/client/ClientFunnel'
import { ClientHeaderActions } from '@/components/workspace/client/ClientHeaderActions'
import { ShareApprovalLinkDialog } from '@/components/workspace/client/ShareApprovalLinkDialog'
import { ClientHostBriefCard } from '@/components/workspace/client/ClientHostBriefCard'
import { ClientTimeZoneCard } from '@/components/workspace/client/ClientTimeZoneCard'
import { ClientSourceProfileCard } from '@/components/workspace/client/ClientSourceProfileCard'
import { ClientSetupCard } from '@/components/workspace/client/ClientSetupCard'
import { ClientUpcomingCard } from '@/components/workspace/client/ClientUpcomingCard'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Textarea } from '@/components/ui/textarea'
import { getWorkspaceProspects } from '@/services/prospectDashboards'
import { getWorkspaceClientPodcastSystem, type ClientPodcastSystemItem } from '@/services/clientPodcastSystem'
import { useAuth } from '@/contexts/AuthContext'
import { placementOverdueDays } from '@/lib/placementStatus'
import { formatLocalDateKey } from '@/lib/localDate'
import {
  clientCampaignStatusLabel,
  getClientCampaignStep,
  getClientFunnel,
  getClientNextStep,
  getClientSetupItems,
  getClientUpcoming,
  hasOutreachStarted,
  type SetupItemTarget,
} from '@/lib/clientNextStep'
import { creditCostSuffix } from '@/lib/creditCosts'
import { repairableExternalUrl, safeExternalUrl } from '@/lib/externalUrl'
import { ClientPictures } from '@/components/workspace/client/ClientPictures'
import { workspaceLogoUrl } from '@/lib/workspaceLogo'
import { MY_WORKSPACE_BASE_HREF, selectedWorkspaceBaseHref } from '@/lib/workspaceRoutes'
import {
  getWorkspaceClientDetail,
  generatePassword,
  rotateWorkspaceClientDashboardSlug,
  createWorkspaceClientPortalSetupLink,
  enableWorkspaceClientPortal,
  sendWorkspaceClientPortalInvite,
  linkWorkspaceClientProspect,
  setWorkspaceClientPassword,
  updateWorkspaceClient,
  updateWorkspaceClientProfile,
  type WorkspaceClientBooking,
  type WorkspaceClientOnboardingSummary,
} from '@/services/clients'
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog'
import { clientBriefStatus } from '@/lib/clientSdrProfile'
import { possessive } from '@/lib/clientName'
import { getWorkspaceCampaign } from '@/services/workspaceCampaigns'
import { openClientPortalPreview, PORTAL_POPUP_BLOCKED_MESSAGE } from '@/lib/clientPortalPreview'
import { ClientPortalAccessCard, type ClientPortalBusyAction } from '@/components/workspace/client/ClientPortalAccessCard'

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const CLIENT_DETAIL_TABS = new Set(['overview', 'brief', 'shortlist', 'placements', 'sharing', 'outbound'])
/*
 * The ids this page used before it became the one client record. Other
 * modules, bookmarks and the inbox still link with them, so each lands on the
 * tab that now holds that content.
 */
const LEGACY_TAB_ALIASES: Record<string, string> = {
  'ai-sdr': 'brief',
  profile: 'brief',
  approval: 'shortlist',
  podcasts: 'placements',
  calendar: 'placements',
  portal: 'sharing',
  files: 'brief',
  intake: 'brief',
}

function resolveClientDetailTab(requested: string | null): string {
  const candidate = LEGACY_TAB_ALIASES[requested || ''] ?? requested ?? 'overview'
  return CLIENT_DETAIL_TABS.has(candidate) ? candidate : 'overview'
}

interface WorkspaceClientDetailProps {
  platformWorkspaceId?: string
}

const bookingStatusStyles: Record<WorkspaceClientBooking['status'], string> = {
  conversation_started: 'border-amber-200 bg-amber-50 text-amber-800',
  in_progress: 'border-yellow-200 bg-yellow-50 text-yellow-800',
  booked: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  recorded: 'border-blue-200 bg-blue-50 text-blue-800',
  published: 'border-violet-200 bg-violet-50 text-violet-800',
  cancelled: 'border-slate-200 bg-slate-50 text-slate-600',
}

const onboardingStatusStyles: Record<WorkspaceClientOnboardingSummary['status'], string> = {
  invited: 'border-sky-200 bg-sky-50 text-sky-800',
  in_progress: 'border-amber-200 bg-amber-50 text-amber-800',
  submitted: 'border-violet-200 bg-violet-50 text-violet-800',
  changes_requested: 'border-orange-200 bg-orange-50 text-orange-800',
  approved: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  expired: 'border-slate-200 bg-slate-50 text-slate-600',
  revoked: 'border-red-200 bg-red-50 text-red-800',
}

/**
 * Starts a clipboard write inside the click that asked for it, for text that
 * only exists once a request finishes. Safari refuses writeText once an await
 * has broken the user gesture; a ClipboardItem holding a promise is written
 * synchronously and filled in when the text arrives. Resolves false rather
 * than throwing, so the caller can show the text instead of losing it.
 */
function copyTextWhenReady(text: Promise<string>): Promise<boolean> {
  try {
    if (typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
      return navigator.clipboard
        .write([new ClipboardItem({
          'text/plain': text.then((value) => new Blob([value], { type: 'text/plain' })),
        })])
        .then(() => true, () => false)
    }
    if (navigator.clipboard?.writeText) {
      return text.then((value) => navigator.clipboard.writeText(value)).then(() => true, () => false)
    }
  } catch {
    // Fall through: the caller shows the text.
  }
  return Promise.resolve(false)
}

function labelForStatus(value: string): string {
  return value
    .split('_')
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ')
}

function formatDate(value: string | null | undefined): string {
  if (!value) return 'Not set'
  // A date-only value (YYYY-MM-DD) is a calendar day, not an instant. Parsing
  // it as local time rendered it a day early for every negative-UTC zone (all
  // of the Americas), and disagreed with the pipeline, which pins these
  // to UTC. Read a bare date in UTC; keep full timestamps as-is.
  const isDateOnly = value.length === 10
  const date = new Date(isDateOnly ? `${value}T00:00:00.000Z` : value)
  if (Number.isNaN(date.getTime())) return 'Not set'
  return date.toLocaleDateString(undefined, {
    month: 'short', day: 'numeric', year: 'numeric',
    ...(isDateOnly ? { timeZone: 'UTC' } : {}),
  })
}

function formatDateTime(value: string | null | undefined): string {
  if (!value) return 'Not yet'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return 'Not yet'
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })
}

function scheduledDate(booking: WorkspaceClientBooking): string | null {
  return booking.recording_date || booking.scheduled_date
}

function ConnectedResource({
  icon: Icon,
  title,
  description,
  status,
  statusClassName,
  children,
}: {
  icon: typeof BookOpenCheck
  title: string
  description: string
  status: string
  statusClassName?: string
  children: React.ReactNode
}) {
  return (
    <div className="flex min-w-0 flex-col p-4 sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <div className="shrink-0 rounded-lg bg-primary/10 p-2 text-primary"><Icon className="h-4 w-4" /></div>
          <div className="min-w-0">
            <p className="font-medium leading-6">{title}</p>
            <p className="mt-0.5 line-clamp-2 text-sm leading-5 text-muted-foreground">{description}</p>
          </div>
        </div>
        <Badge variant="outline" className={`shrink-0 ${statusClassName || ''}`}>{status}</Badge>
      </div>
      <div className="mt-3 pl-11">{children}</div>
    </div>
  )
}

function normalizedText(value: string): string {
  return value.replace(/\s+/gu, ' ').trim()
}

function textPreview(value: string, maxLength: number): string {
  const normalized = normalizedText(value)
  if (normalized.length <= maxLength) return normalized

  const candidate = normalized.slice(0, maxLength + 1)
  const lastWordBoundary = candidate.lastIndexOf(' ')
  const end = lastWordBoundary >= Math.floor(maxLength * 0.75) ? lastWordBoundary : maxLength
  return `${candidate.slice(0, end).trimEnd()}…`
}

function wordCount(value: string): number {
  const normalized = normalizedText(value)
  return normalized ? normalized.split(/\s+/u).length : 0
}

function MetricCard({
  icon: Icon,
  label,
  value,
  detail,
  iconClassName,
}: {
  icon: typeof BookOpenCheck
  label: string
  value: number | string
  detail?: string
  iconClassName: string
}) {
  return (
    <Card>
      <CardContent className="flex items-center justify-between gap-4 p-5">
        <div className="min-w-0">
          <p className="text-sm text-muted-foreground">{label}</p>
          <p className="mt-1 text-3xl font-bold">{value}</p>
          {detail && <p className="mt-1 truncate text-xs text-muted-foreground">{detail}</p>}
        </div>
        <div className={`shrink-0 rounded-xl p-3 ${iconClassName}`}><Icon className="h-5 w-5" /></div>
      </CardContent>
    </Card>
  )
}

function DetailRow({
  label,
  value,
}: {
  label: string
  value: React.ReactNode
}) {
  return (
    <div className="flex items-start justify-between gap-4 border-b py-3 last:border-b-0">
      <span className="text-sm text-muted-foreground">{label}</span>
      <span className="max-w-[65%] break-words text-right text-sm font-medium">{value}</span>
    </div>
  )
}

const WorkspaceClientDetail = ({ platformWorkspaceId }: WorkspaceClientDetailProps) => {
  const { clientId = '' } = useParams<{ clientId: string }>()
  const [searchParams, setSearchParams] = useSearchParams()
  const { user, workspace } = useAuth()
  const [portalPasswordOpen, setPortalPasswordOpen] = useState(false)
  const [portalPassword, setPortalPassword] = useState('')
  const [sdrModeBusy, setSdrModeBusy] = useState(false)
  const [bookingDialogOpen, setBookingDialogOpen] = useState(false)
  const [editingBooking, setEditingBooking] = useState<WorkspaceClientBooking | null>(null)
  const [portalPasswordConfirm, setPortalPasswordConfirm] = useState('')
  const [portalPasswordVisible, setPortalPasswordVisible] = useState(false)
  const [portalPasswordCommitted, setPortalPasswordCommitted] = useState(false)
  const [portalPasswordCopied, setPortalPasswordCopied] = useState(false)
  const [portalPasswordSaved, setPortalPasswordSaved] = useState(false)
  const [portalPasswordError, setPortalPasswordError] = useState<string | null>(null)
  const [portalPasswordBusy, setPortalPasswordBusy] = useState(false)
  const [slugRotateOpen, setSlugRotateOpen] = useState(false)
  const [slugRotateBusy, setSlugRotateBusy] = useState(false)
  // One portal action at a time: opening, copying or emailing a link, turning it on.
  const [portalBusy, setPortalBusy] = useState<ClientPortalBusyAction>(null)
  // A link the clipboard refused, shown so it is never lost.
  const [shareApprovalOpen, setShareApprovalOpen] = useState(false)
  // Null shares the whole shortlist; a list shares a link to just those shows.
  const [sharedShows, setSharedShows] = useState<SharedShow[] | null>(null)
  const openShareApproval = (shows: SharedShow[] | null = null) => {
    setSharedShows(shows)
    setShareApprovalOpen(true)
  }
  const [revealedLink, setRevealedLink] = useState<{ title: string; description: string; url: string } | null>(null)
  const [profileEditorOpen, setProfileEditorOpen] = useState(false)
  const [prospectPickerOpen, setProspectPickerOpen] = useState(false)
  const [prospectSearch, setProspectSearch] = useState('')
  const [profileDraft, setProfileDraft] = useState('')
  const [profileExpectedUpdatedAt, setProfileExpectedUpdatedAt] = useState('')
  const [profileBusy, setProfileBusy] = useState(false)
  const [profileError, setProfileError] = useState<string | null>(null)
  const [notesEditing, setNotesEditing] = useState(false)
  const [notesExpanded, setNotesExpanded] = useState(false)
  const [notesDraft, setNotesDraft] = useState('')
  const [notesBusy, setNotesBusy] = useState(false)
  const isPlatformWorkspace = platformWorkspaceId !== undefined
  const workspaceId = (isPlatformWorkspace ? platformWorkspaceId : workspace?.id || '').toLowerCase()
  const canonicalClientId = clientId.toLowerCase()
  const validAddress = UUID_PATTERN.test(workspaceId) && UUID_PATTERN.test(canonicalClientId)
  const baseHref = isPlatformWorkspace
    ? selectedWorkspaceBaseHref(workspaceId)
    : MY_WORKSPACE_BASE_HREF

  const detailQuery = useQuery({
    queryKey: [isPlatformWorkspace ? 'platform' : 'tenant', user?.id || 'unknown', 'workspace', workspaceId, 'client', canonicalClientId],
    queryFn: () => getWorkspaceClientDetail(workspaceId, canonicalClientId),
    enabled: validAddress,
    retry: false,
    gcTime: isPlatformWorkspace ? 0 : undefined,
  })

  // What the campaign button says depends on the campaign itself — started,
  // live, paused, waiting on staged pitches — which the client record does not
  // carry. Shares its key prefix with the campaign list, so a change made
  // there (launch, pause, delete) refreshes this too.
  const campaignSummaryQuery = useQuery({
    queryKey: ['workspace-client-campaigns', workspaceId, 'client-summary', canonicalClientId],
    queryFn: () => getWorkspaceCampaign(workspaceId, canonicalClientId),
    enabled: validAddress,
    retry: false,
  })

  // Loaded only when the picker opens: most visits never link a prospect page,
  // and this is a separate workspace-wide query.
  const prospectsQuery = useQuery({
    queryKey: [isPlatformWorkspace ? 'platform' : 'tenant', user?.id || 'unknown', 'workspace', workspaceId, 'prospects'],
    queryFn: () => getWorkspaceProspects(workspaceId),
    enabled: prospectPickerOpen && validAddress,
    retry: false,
  })
  const [prospectLinkBusy, setProspectLinkBusy] = useState(false)
  const activeTab = resolveClientDetailTab(searchParams.get('tab'))

  // The shortlist rows behind this client's placements come from the
  // pipeline function, filtered to this client so the page never downloads
  // the whole workspace for one record. Keyed under the pipeline's prefix so
  // invalidating the pipeline refreshes this too. Fetched only once the
  // Placements tab is open: most visits never need it.
  const systemQuery = useQuery({
    queryKey: ['workspace-client-podcast-system', user?.id || 'unknown', workspaceId, 'client', canonicalClientId],
    queryFn: () => getWorkspaceClientPodcastSystem(workspaceId, { clientId: canonicalClientId }),
    enabled: validAddress && activeTab === 'placements',
    retry: false,
    staleTime: 30_000,
  })
  const [opportunityItem, setOpportunityItem] = useState<ClientPodcastSystemItem | null>(null)

  const detail = detailQuery.data
  const client = detail?.client
  const bookings = useMemo(() => detail?.bookings || [], [detail?.bookings])
  const onboarding = detail?.onboarding || null
  const upcomingItems = useMemo(() => getClientUpcoming(bookings), [bookings])
  // Built from the bookings this page already holds, so the calendar costs no
  // request of its own.
  const clientActivities = useMemo(
    () => (detail?.client
      ? activitiesFromBookings(bookings, { id: detail.client.id, name: detail.client.name })
      : []),
    [bookings, detail?.client],
  )
  const progress = useMemo(() => ({
    booked: bookings.filter((booking) => booking.status === 'booked').length,
    inProgress: bookings.filter((booking) => ['conversation_started', 'in_progress'].includes(booking.status)).length,
    recorded: bookings.filter((booking) => booking.status === 'recorded').length,
    published: bookings.filter((booking) => booking.status === 'published').length,
  }), [bookings])

  const effectiveWorkspace = detail?.workspace
  const platformWorkspace: PlatformWorkspaceConfig | undefined = isPlatformWorkspace
    ? {
        workspaceId,
        workspaceName: effectiveWorkspace?.name || 'Client workspace',
        logoUrl: workspaceLogoUrl(
          effectiveWorkspace?.id,
          effectiveWorkspace?.logo_path,
          effectiveWorkspace?.logo_updated_at,
        ),
        baseHref,
      }
    : undefined

  if (!isPlatformWorkspace && !workspace) {
    return <WorkspaceLayout><Card><CardHeader><CardTitle>Workspace unavailable</CardTitle><CardDescription>Your account does not have an active workspace.</CardDescription></CardHeader></Card></WorkspaceLayout>
  }

  if (!validAddress) {
    return (
      <WorkspaceLayout platformWorkspace={platformWorkspace}>
        <Card><CardHeader><CardTitle>Client unavailable</CardTitle><CardDescription>The client address is invalid.</CardDescription></CardHeader><CardContent><Button asChild variant="outline"><Link to={`${baseHref}/clients`}>Back to clients</Link></Button></CardContent></Card>
      </WorkspaceLayout>
    )
  }

  if (detailQuery.isLoading) {
    return <WorkspaceLayout platformWorkspace={platformWorkspace}><div className="flex min-h-72 items-center justify-center"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div></WorkspaceLayout>
  }

  if (detailQuery.error || !detail || !client) {
    return (
      <WorkspaceLayout platformWorkspace={platformWorkspace}>
        <Card><CardHeader><CardTitle>Client unavailable</CardTitle><CardDescription>{detailQuery.error instanceof Error ? detailQuery.error.message : 'This client could not be loaded.'}</CardDescription></CardHeader><CardContent className="flex gap-2"><Button asChild variant="outline"><Link to={`${baseHref}/clients`}>Back to clients</Link></Button><Button variant="outline" onClick={() => void detailQuery.refetch()}>Try again</Button></CardContent></Card>
      </WorkspaceLayout>
    )
  }

  const canManage = detail.can_manage
  // Undefined while loading or on failure: the button then keeps its generic
  // words rather than guessing at a campaign it has not read.
  const campaignSummary = campaignSummaryQuery.data
  const campaignStep = campaignSummary
    ? getClientCampaignStep(campaignSummary.campaign, campaignSummary.targets || [])
    : null
  const baseNextStep = getClientNextStep(detail)
  // While the campaign is still loading, a neutral label: "Launch campaign"
  // first and something else a moment later read as the page changing its mind.
  const nextStep = baseNextStep.action === 'launch_campaign'
    ? { ...baseNextStep, label: campaignStep?.label ?? 'Open campaign' }
    : baseNextStep
  // Outreach counted from the legacy message log misses a campaign sending
  // through the platform, so the pending line has to ask the campaign too.
  const campaignStatus = campaignSummary?.campaign?.status
  const outreachPendingText = campaignStatus === 'active'
    ? 'The campaign is live.'
    : campaignStatus === 'paused'
      ? 'The campaign is paused.'
      : campaignStatus === 'completed'
        ? 'The campaign has finished.'
        : 'Outreach starts once the shortlist is approved.'
  const setupItems = getClientSetupItems(detail)
  const setupComplete = setupItems.every((item) => item.status === 'done')
  const outreachStarted = hasOutreachStarted(detail)
  const funnelSteps = getClientFunnel(detail)
  const dashboard = detail.dashboard
  const mediaKitUrl = client.media_kit_url ? safeExternalUrl(client.media_kit_url) : null
  // repairable: a website saved as a bare domain ("missioninbox.com") still links.
  const websiteUrl = client.website ? repairableExternalUrl(client.website) : null
  const linkedInUrl = client.linkedin_url ? safeExternalUrl(client.linkedin_url) : null
  const calendarUrl = client.calendar_link ? safeExternalUrl(client.calendar_link) : null
  const dashboardPreviewHref = client.dashboard_slug
    ? `/client/${encodeURIComponent(client.dashboard_slug)}`
    : null
  const dashboardHref = dashboardPreviewHref
  const dashboardAdminPreviewHref = dashboardHref
    ? `${dashboardHref}?preview=1`
    : null
  // A linked page that is inactive or unpublished opens as "Dashboard not
  // found", so it is shown as linked but never offered as a link.
  const todayKey = formatLocalDateKey(new Date())
  const prospectPageOffline = Boolean(client.prospect_dashboard_slug) && detail.prospect_page_live === false
  const prospectDashboardHref = client.prospect_dashboard_slug && !prospectPageOffline
    ? `/prospect/${encodeURIComponent(client.prospect_dashboard_slug)}`
    : null
  const onboardingHref = `${baseHref}/onboarding?client=${encodeURIComponent(client.id)}${onboarding ? `&instance=${encodeURIComponent(onboarding.id)}` : ''}`
  const finderHref = `${baseHref}/podcast-finder?client=${encodeURIComponent(client.id)}`
  const databaseHref = `${baseHref}/podcast-database?client=${encodeURIComponent(client.id)}`
  const podcastSystemHref = `${baseHref}/client-podcast-system?client=${encodeURIComponent(client.id)}`
  const campaignPageHref = `${baseHref}/client-campaigns/${encodeURIComponent(client.id)}`
  const campaignHref = campaignStep?.tab ? `${campaignPageHref}?tab=${campaignStep.tab}` : campaignPageHref
  const campaignMenuLabel = campaignSummary
    ? `Campaign (${clientCampaignStatusLabel(campaignSummary.campaign)})`
    : 'Client Campaigns'
  const nextStepHref = {
    start_onboarding: onboardingHref,
    continue_onboarding: onboardingHref,
    review_onboarding: onboardingHref,
    build_shortlist: finderHref,
    launch_campaign: campaignHref,
    view_pipeline: podcastSystemHref,
  }[nextStep.action]
  // Tab rows link to this same record, so they land on the tab with the
  // history entry Back expects.
  const setupHrefFor = (target: SetupItemTarget) => (target === 'onboarding' ? onboardingHref : `?tab=${target}`)
  const setupCard = <ClientSetupCard items={setupItems} hrefFor={setupHrefFor} />
  // The CRM is workspace-scoped, so it follows baseHref like every other
  // destination here. Billing is not: a platform admin acts on a tenant's
  // credit from the platform screen, the same split the header chip makes.
  const relationshipsHref = `${baseHref}/relationships`
  const billingHref = isPlatformWorkspace ? '/app/platform/billing' : '/app/settings/billing'
  const briefStatus = clientBriefStatus(client.ai_sdr_profile, client.ai_sdr_profile_approved_fields)
  const generateCost = creditCostSuffix('pitch_profile', { byo: hasOwnAiKey(detail.ai_keys) })
  const profileDraftWordCount = wordCount(profileDraft)
  const profileDraftChanged = profileDraft.trim() !== (client.bio || '').trim()
  const normalizedNotes = client.notes ? normalizedText(client.notes) : ''
  const notesPreview = client.notes ? textPreview(client.notes, 320) : ''
  const notesAreTruncated = normalizedNotes.length > 320
  const clientInitials = client.name.split(/\s+/u).filter(Boolean).slice(0, 2).map((part) => part[0]?.toUpperCase()).join('') || 'C'
  const dashboardStatus = dashboard.configured
    ? 'Live'
    : 'Needs setup'
  const dashboardStatusClassName = dashboard.configured
    ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
    : undefined
  const canManageCredentials = detail.viewer_role === 'owner'
    || detail.viewer_role === 'platform_admin'
  const portalPasswordValid = portalPassword.length >= 12
    && portalPassword.length <= 72
    && portalPassword === portalPasswordConfirm
  const systemItems = systemQuery.data?.items || []
  // A placement is matched to its shortlist row by the booking the function
  // already paired, then by show for a legacy booking paired by name.
  const opportunityForBooking = (booking: WorkspaceClientBooking): ClientPodcastSystemItem | null => {
    const clientItems = systemItems.filter((item) => item.client.id === canonicalClientId)
    return clientItems.find((item) => item.booking?.id === booking.id)
      || (booking.podcast_id
        ? clientItems.find((item) => item.podcast.podscan_id.toLowerCase() === booking.podcast_id!.toLowerCase()) || null
        : null)
  }

  const selectClientDetailTab = (nextTab: string) => {
    const next = new URLSearchParams(searchParams)
    if (nextTab === 'overview') next.delete('tab')
    else next.set('tab', nextTab)
    setSearchParams(next, { replace: true })
  }

  const clearPortalPasswordDialog = () => {
    setPortalPasswordOpen(false)
    setPortalPassword('')
    setPortalPasswordConfirm('')
    setPortalPasswordVisible(false)
    setPortalPasswordCommitted(false)
    setPortalPasswordCopied(false)
    setPortalPasswordSaved(false)
    setPortalPasswordError(null)
    setPortalPasswordBusy(false)
  }

  const generatePortalPassword = () => {
    const generated = generatePassword(18)
    setPortalPassword(generated)
    setPortalPasswordConfirm(generated)
    setPortalPasswordVisible(true)
    setPortalPasswordCopied(false)
    setPortalPasswordError(null)
  }

  const openPortalPasswordDialog = () => {
    clearPortalPasswordDialog()
    const generated = generatePassword(18)
    setPortalPassword(generated)
    setPortalPasswordConfirm(generated)
    setPortalPasswordVisible(true)
    setPortalPasswordOpen(true)
  }

  const copyPortalPassword = async () => {
    try {
      if (!navigator.clipboard) throw new Error('Clipboard unavailable')
      await navigator.clipboard.writeText(portalPassword)
      setPortalPasswordCopied(true)
      setPortalPasswordError(null)
    } catch {
      setPortalPasswordError('Copy failed. Reveal the password and copy it manually.')
    }
  }

  // Keep the plaintext only in component state. Using a React Query mutation
  // here would retain it as a cached mutation variable after the request.
  const savePortalPassword = async () => {
    if (!portalPasswordValid || portalPasswordBusy) return
    setPortalPasswordBusy(true)
    setPortalPasswordError(null)
    try {
      await setWorkspaceClientPassword(workspaceId, canonicalClientId, portalPassword)
      setPortalPasswordCommitted(true)
      setPortalPasswordCopied(false)
      setPortalPasswordSaved(false)
      await detailQuery.refetch()
      toast.success('Client portal password updated.')
    } catch (error) {
      setPortalPasswordError(
        error instanceof Error ? error.message : 'The client portal password could not be set.',
      )
    } finally {
      setPortalPasswordBusy(false)
    }
  }

  const copyPortalSetupLink = async () => {
    if (portalBusy) return
    setPortalBusy('copy')
    // The clipboard write starts here, inside the click, before any await.
    const setupPromise = createWorkspaceClientPortalSetupLink(workspaceId, canonicalClientId)
    const copied = copyTextWhenReady(setupPromise.then((setup) => setup.url))
    try {
      const setup = await setupPromise
      void detailQuery.refetch()
      // A link was just minted server-side; when the clipboard refuses it,
      // show the URL instead of implying nothing happened.
      if (await copied) {
        toast.success('Setup link copied. Share it with the client so they can set their own password. It expires in 7 days.')
      } else {
        setRevealedLink({
          title: 'Client setup link',
          description: 'Copy this link and share it with the client. They set their own password. It expires in 7 days.',
          url: setup.url,
        })
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'The setup link could not be created.')
    } finally {
      setPortalBusy(null)
    }
  }

  const emailPortalSetupLink = async () => {
    if (portalBusy) return
    setPortalBusy('email')
    try {
      const delivery = await sendWorkspaceClientPortalInvite(workspaceId, canonicalClientId)
      void detailQuery.refetch()
      if (delivery === 'sent') {
        toast.success(`Setup link emailed to ${client.email}. It expires in 7 days.`)
      } else {
        // The link was issued but not delivered; the copied link still works.
        toast.error('The setup email could not be sent. Use Copy setup link and share it yourself.')
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'The setup email could not be sent.')
    } finally {
      setPortalBusy(null)
    }
  }

  const turnOnPortal = async () => {
    if (portalBusy) return
    setPortalBusy('enable')
    try {
      await enableWorkspaceClientPortal(workspaceId, canonicalClientId)
      await detailQuery.refetch()
      toast.success('Client portal turned on. Send a setup link so the client can choose a password.')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'The client portal could not be turned on.')
    } finally {
      setPortalBusy(null)
    }
  }

  const openPortalPreview = async () => {
    if (portalBusy) return
    setPortalBusy('open')
    try {
      if (!(await openClientPortalPreview(workspaceId, canonicalClientId))) {
        toast.error(PORTAL_POPUP_BLOCKED_MESSAGE)
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'The portal preview could not be started.')
    } finally {
      setPortalBusy(null)
      // Opening a portal that was off switches it on; show that here.
      if (!client.portal_access_enabled) void detailQuery.refetch()
    }
  }

  const rotateDashboardLink = async () => {
    if (slugRotateBusy) return
    setSlugRotateBusy(true)
    try {
      await rotateWorkspaceClientDashboardSlug(workspaceId, canonicalClientId)
      await detailQuery.refetch()
      toast.success('New dashboard link generated. The old link no longer works.')
      setSlugRotateOpen(false)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'The dashboard link could not be regenerated.')
    } finally {
      setSlugRotateBusy(false)
    }
  }

  // The sign-in link a client is sent: the agency's own domain and branding
  // (white-label agencies must never send a platform address), with the
  // client's email filled in so they only type the password.
  const portalSignInUrl = () => {
    const origin = detail?.public_base_url || import.meta.env.VITE_APP_URL || window.location.origin
    const url = new URL('/portal/login', origin)
    if (client.dashboard_slug) url.searchParams.set('b', client.dashboard_slug)
    if (client.email) url.searchParams.set('email', client.email)
    return url.toString()
  }
  // A ready-to-send note in the agency's name, never the platform's.
  const portalSignInMessage = () => {
    const firstName = (client.contact_person || client.name).trim().split(/\s+/u)[0] || 'there'
    const agency = detail?.workspace.name?.trim() || 'our team'
    return [
      `Hi ${firstName},`,
      '',
      `Your client portal with ${agency} is ready. You can follow your podcast bookings, outreach and resources there.`,
      '',
      `Sign in: ${portalSignInUrl()}`,
      `Email: ${client.email}`,
      `Password: ${portalPassword}`,
      '',
      'You can change your password any time from the sign-in page.',
    ].join('\n')
  }
  const copyPortalSignInMessage = async () => {
    try {
      if (!navigator.clipboard) throw new Error('Clipboard unavailable')
      await navigator.clipboard.writeText(portalSignInMessage())
      setPortalPasswordCopied(true)
      setPortalPasswordError(null)
      toast.success('Sign-in message copied. Paste it to the client.')
    } catch {
      setPortalPasswordError('Copy failed. Select the message and copy it manually.')
    }
  }

  // Built on the agency's own domain when one is serving, the same origin
  // the client's emails use, so a white-label client never gets a platform
  // address. The app URL is only the fallback for an older function build.
  const publicUrl = (path: string) =>
    new URL(path, detail?.public_base_url || import.meta.env.VITE_APP_URL || window.location.origin).toString()

  const copyPublicLink = async (path: string, label: string) => {
    const url = publicUrl(path)
    if (await copyTextWhenReady(Promise.resolve(url))) {
      toast.success(`${label} copied.`)
    } else {
      setRevealedLink({ title: label, description: 'Copy this link to share it.', url })
    }
  }

  const openProfileEditor = () => {
    if (!canManage) return
    setProfileDraft(client.bio || '')
    setProfileExpectedUpdatedAt(client.updated_at)
    setProfileError(null)
    setProfileEditorOpen(true)
  }

  const closeProfileEditor = () => {
    if (profileBusy) return
    setProfileEditorOpen(false)
    setProfileError(null)
  }

  const saveClientProfile = async () => {
    if (!canManage || profileBusy || !profileDraftChanged || !profileExpectedUpdatedAt) return
    setProfileBusy(true)
    setProfileError(null)
    try {
      await updateWorkspaceClientProfile(
        workspaceId,
        canonicalClientId,
        profileDraft,
        profileExpectedUpdatedAt,
      )
      await detailQuery.refetch()
      setProfileEditorOpen(false)
      toast.success(profileDraft.trim() ? 'Source profile updated.' : 'Source profile removed.')
    } catch (error) {
      const message = error instanceof Error ? error.message : 'The source profile could not be updated.'
      setProfileError(message)
      if (/changed since you opened/i.test(message)) await detailQuery.refetch()
    } finally {
      setProfileBusy(false)
    }
  }

  const prospectMatches = (prospectsQuery.data?.dashboards ?? []).filter((prospect) => {
    const term = prospectSearch.trim().toLowerCase()
    if (!term) return true
    return [prospect.prospect_name, prospect.prospect_company, prospect.prospect_email, prospect.slug]
      .filter(Boolean).join(' ').toLowerCase().includes(term)
  })
  const linkProspectPage = async (slug: string | null) => {
    if (!canManage || prospectLinkBusy) return
    setProspectLinkBusy(true)
    try {
      await linkWorkspaceClientProspect(workspaceId, canonicalClientId, slug)
      await detailQuery.refetch()
      setProspectPickerOpen(false)
      setProspectSearch('')
      toast.success(slug ? 'Prospect page linked.' : 'Prospect page unlinked.')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'The prospect page could not be linked.')
    } finally {
      setProspectLinkBusy(false)
    }
  }

  const beginEditingNotes = () => {
    setNotesDraft(client.notes || '')
    setNotesExpanded(false)
    setNotesEditing(true)
  }

  const saveInternalNotes = async () => {
    if (!canManage || notesBusy) return
    setNotesBusy(true)
    try {
      // The update action overwrites the whole core record, so building the
      // payload from the snapshot this page loaded with silently reverted any
      // name/email/status edit made elsewhere since. Rebuild from the freshest
      // server record and change only the notes.
      const latest = (await detailQuery.refetch()).data?.client ?? client
      await updateWorkspaceClient(workspaceId, canonicalClientId, {
        name: latest.name,
        email: latest.email || '',
        contact_person: latest.contact_person || '',
        linkedin_url: latest.linkedin_url || '',
        website: latest.website || '',
        status: latest.status,
        notes: notesDraft,
      })
      await detailQuery.refetch()
      setNotesEditing(false)
      toast.success('Internal notes updated.')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Internal notes could not be updated.')
    } finally {
      setNotesBusy(false)
    }
  }

  return (
    <WorkspaceLayout platformWorkspace={platformWorkspace}>
      <div className="mx-auto w-full max-w-[1500px] space-y-6 pb-16">
        <Button asChild variant="ghost" size="sm" className="-ml-2 w-fit text-muted-foreground">
          <Link to={`${baseHref}/clients`}><ArrowLeft className="mr-2 h-4 w-4" />Back to clients</Link>
        </Button>

        <section className="overflow-hidden rounded-2xl border bg-card shadow-sm">
          <div className="h-1.5 bg-gradient-to-r from-primary via-violet-500 to-fuchsia-400" />
          <div className="flex flex-col gap-5 p-5 sm:p-6 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex min-w-0 items-start gap-4">
              <ClientPictures
                workspaceId={workspaceId}
                client={client}
                initials={clientInitials}
                canManage={canManage}
                onboardingId={onboarding?.id ?? null}
                onChanged={() => detailQuery.refetch()}
              />
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="truncate text-2xl font-bold tracking-tight sm:text-3xl">{client.name}</h1>
                  <Badge variant={client.status === 'active' ? 'default' : 'secondary'} className="capitalize">{client.status}</Badge>
                  {briefStatus.ready && (
                    <Badge variant="outline" className="border-emerald-200 bg-emerald-50 text-emerald-800">
                      <CheckCircle2 className="mr-1 h-3.5 w-3.5" aria-hidden="true" />Brief ready
                    </Badge>
                  )}
                </div>
                <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
                  {client.contact_person && <span className="inline-flex items-center gap-1.5"><UserRound className="h-3.5 w-3.5" />{client.contact_person}</span>}
                  {client.email && <span className="inline-flex items-center gap-1.5"><Mail className="h-3.5 w-3.5" />{client.email}</span>}
                  <span>Added {formatDate(client.created_at)}</span>
                </div>
              </div>
            </div>
            <ClientHeaderActions
              nextStep={nextStep}
              nextStepHref={nextStepHref}
              onboardingHref={onboardingHref}
              pipelineHref={podcastSystemHref}
              campaignHref={campaignHref}
              campaignLabel={campaignMenuLabel}
              finderHref={finderHref}
              briefReady={briefStatus.ready}
              onOpenPortal={canManageCredentials && client.email ? () => void openPortalPreview() : undefined}
              portalBusy={portalBusy === 'open'}
              onShareApproval={dashboardHref ? () => openShareApproval() : undefined}
            />
          </div>
        </section>

        <Tabs value={activeTab} onValueChange={selectClientDetailTab} className="space-y-5">
          <div className="overflow-x-auto pb-1">
            <TabsList aria-label="Client record sections" className="h-auto min-w-max justify-start gap-1 p-1">
              {/* Tab ids are stable: ?tab= links elsewhere depend on them, and
                  LEGACY_TAB_ALIASES keeps the previous ids landing here. */}
              <TabsTrigger value="overview">Overview</TabsTrigger>
              <TabsTrigger value="brief">Guest brief</TabsTrigger>
              <TabsTrigger value="shortlist">Shortlist</TabsTrigger>
              <TabsTrigger value="placements">Placements</TabsTrigger>
              <TabsTrigger value="sharing">Sharing</TabsTrigger>
              <TabsTrigger value="outbound">Outbound setup</TabsTrigger>
            </TabsList>
          </div>

          <TabsContent value="overview" className="mt-0 space-y-6">
            {!setupComplete && setupCard}

            {outreachStarted ? (
              <ClientFunnel
                steps={funnelSteps}
                pipelineHref={podcastSystemHref}
                lastSentAt={detail.outreach.last_sent_at}
                emailsSent={detail.outreach.initial_emails_sent}
                failedCount={detail.outreach.failed_count}
                pendingReviewCount={detail.outreach.pending_review_count}
                campaignHref={campaignPageHref}
              />
            ) : (
              <p
                data-testid="client-outreach-pending"
                className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-dashed bg-muted/20 px-4 py-3 text-sm text-muted-foreground"
              >
                <span>{outreachPendingText}</span>
                <Link to={nextStepHref} className="inline-flex items-center gap-1 font-medium text-primary underline-offset-4 hover:underline">
                  {nextStep.label}<ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </p>
            )}

            {setupComplete && setupCard}

            <ClientUpcomingCard items={upcomingItems} pipelineHref={podcastSystemHref} formatDate={formatDate} />
          </TabsContent>

          <TabsContent value="brief" className="mt-0 space-y-5">
            {/* One flow, top to bottom: the intake, the source, the brief drafted from it,
                and the prompts that read the brief, folded away by default. */}
            <Card aria-labelledby="client-resources-heading" className="overflow-hidden">
              <CardHeader className="pb-4">
                <CardTitle id="client-resources-heading">Onboarding and connected files</CardTitle>
                <CardDescription>The source material behind research, outreach, and client delivery.</CardDescription>
              </CardHeader>
              <CardContent className="grid divide-y border-t p-0 lg:grid-cols-2 lg:divide-x lg:divide-y-0">
                <ConnectedResource icon={BookOpenCheck} title="Onboarding form" description={onboarding ? `Latest activity for ${onboarding.recipient_name}.` : 'Start or review this client’s intake and approved profile.'} status={onboarding ? labelForStatus(onboarding.status) : 'Not started'} statusClassName={onboarding ? onboardingStatusStyles[onboarding.status] : undefined}>
                  <Button asChild variant="ghost" size="sm" className="-ml-3 h-8"><Link to={onboardingHref}>{onboarding ? 'Review onboarding' : 'Open onboarding'}</Link></Button>
                </ConnectedResource>
                <ConnectedResource icon={Activity} title="Media kit" description="Approved bio, positioning, and speaking assets shared with hosts." status={mediaKitUrl ? 'Connected' : 'Not connected'} statusClassName={mediaKitUrl ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : undefined}>
                  {mediaKitUrl ? <Button asChild variant="ghost" size="sm" className="-ml-3 h-8"><a href={mediaKitUrl} target="_blank" rel="noreferrer">Open media kit<ExternalLink className="ml-2 h-3.5 w-3.5" /></a></Button> : <span className="text-xs text-muted-foreground">No file connected</span>}
                </ConnectedResource>
              </CardContent>
            </Card>
            <ClientTimeZoneCard
              workspaceId={workspaceId}
              clientId={client.id}
              timeZone={client.time_zone}
              canManage={canManage}
              onSaved={() => detailQuery.refetch()}
            />
            <ClientSourceProfileCard
              bio={client.bio}
              websiteUrl={websiteUrl}
              linkedInUrl={linkedInUrl}
              calendarUrl={calendarUrl}
              canManage={canManage}
              onEdit={openProfileEditor}
            />
            <ClientHostBriefCard
              workspaceId={workspaceId}
              clientId={client.id}
              bio={client.bio}
              profile={client.ai_sdr_profile}
              approvedFields={client.ai_sdr_profile_approved_fields}
              profileUpdatedAt={client.ai_sdr_profile_updated_at}
              canManage={canManage}
              generateCostSuffix={generateCost === '· Included' ? '' : ` ${generateCost}`}
              onSaved={() => detailQuery.refetch()}
            />
            <ClientSdrPromptsCard
              workspaceId={workspaceId}
              clientId={client.id}
              clientName={client.name}
              canManage={canManage && ['owner', 'platform_admin'].includes(detail.viewer_role)}
            />
          </TabsContent>

          <TabsContent value="shortlist" className="mt-0 space-y-6">
            <Card className="overflow-hidden border-primary/20">
              <div className="bg-gradient-to-br from-primary/10 via-violet-500/5 to-fuchsia-400/10 p-5 sm:p-7">
                <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
                  <div className="max-w-3xl">
                    <div className="mb-3 flex flex-wrap items-center gap-2">
                      <div className="rounded-xl bg-primary/10 p-2.5 text-primary"><LayoutDashboard className="h-5 w-5" /></div>
                      <Badge variant="outline" className={dashboardStatusClassName}>{dashboardStatus}</Badge>
                      {dashboard.podcast_count > 0 && <Badge variant="secondary">{dashboard.podcast_count} podcasts</Badge>}
                    </div>
                    <h2 className="text-2xl font-bold tracking-tight">Podcast approval dashboard</h2>
                    <p className="mt-2 leading-6 text-muted-foreground">
                      {dashboard.tagline || `A dedicated shortlist where ${client.name} can review, approve, reject, and comment on podcast opportunities.`}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button type="button" onClick={() => (dashboardHref ? openShareApproval() : selectClientDetailTab('sharing'))}><LinkIcon className="mr-2 h-4 w-4" />Share with client</Button>
                  </div>
                </div>
              </div>
            </Card>

            {canManage && (
              <ClientShortlistEditor
                workspaceId={workspaceId}
                clientId={client.id}
                clientName={client.name}
                clientBio={client.bio}
                viewerRole={detail.viewer_role}
                databaseHref={databaseHref}
                finderHref={finderHref}
                initialFilter={searchParams.get('filter')}
                campaignHref={campaignPageHref}
                relationshipsHref={relationshipsHref}
                billingHref={billingHref}
                byoAi={hasOwnAiKey(detail.ai_keys)}
                onChanged={() => void detailQuery.refetch()}
                onShareShows={dashboardHref ? (shows) => openShareApproval(shows) : undefined}
              />
            )}
          </TabsContent>

          <TabsContent value="placements" className="mt-0 space-y-6">
            <section aria-labelledby="placements-heading">
              <div className="mb-3 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between"><div><h2 id="placements-heading" className="text-xl font-semibold">Placements</h2><p className="text-sm text-muted-foreground">Confirmed booking and publishing milestones for this client, with every date on the calendar below.</p></div><div className="flex items-center gap-2"><Badge variant="outline">{bookings.length} total</Badge>{canManage && <Button size="sm" onClick={() => { setEditingBooking(null); setBookingDialogOpen(true) }}><Plus className="mr-2 h-4 w-4" />Log a placement</Button>}<Button asChild variant="outline" size="sm"><Link to={podcastSystemHref}>Open pipeline<ArrowRight className="ml-2 h-4 w-4" /></Link></Button></div></div>
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                <MetricCard icon={CalendarDays} label="Booked" value={progress.booked} iconClassName="bg-emerald-50 text-emerald-600" />
                <MetricCard icon={Clock3} label="In progress" value={progress.inProgress} iconClassName="bg-amber-50 text-amber-600" />
                <MetricCard icon={Video} label="Recorded" value={progress.recorded} iconClassName="bg-blue-50 text-blue-600" />
                <MetricCard icon={Radio} label="Published" value={progress.published} iconClassName="bg-violet-50 text-violet-600" />
              </div>
            </section>

            {systemQuery.data?.truncated && (
              <p role="status" className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
                This client has more pipeline records than can be loaded at once, so only the most recent are linked here. Some placements may not open their shortlist details.
              </p>
            )}
            <Card>
              <CardHeader className="flex flex-row items-start justify-between gap-4"><div><CardTitle>All placements</CardTitle><CardDescription>Booked, in progress, recorded, published, and cancelled appearances. Details opens the shortlist row behind a placement.</CardDescription></div><Button asChild variant="outline" size="sm"><Link to={finderHref}><Search className="mr-2 h-4 w-4" />Find more</Link></Button></CardHeader>
              <CardContent>
                {bookings.length === 0 ? (
                  <div className="flex min-h-44 flex-col items-center justify-center text-center"><CheckCircle2 className="mb-3 h-9 w-9 text-muted-foreground/50" /><p className="font-medium">No placements yet</p><p className="text-sm text-muted-foreground">Log the first placement as soon as a host says yes, then move it along as it progresses.</p><div className="mt-4 flex flex-wrap justify-center gap-2">{canManage && <Button onClick={() => { setEditingBooking(null); setBookingDialogOpen(true) }}><Plus className="mr-2 h-4 w-4" />Log a placement</Button>}<Button asChild variant="outline"><Link to={podcastSystemHref}>Open pipeline</Link></Button><Button asChild variant="outline"><Link to={finderHref}>Open Podcast Finder</Link></Button></div></div>
                ) : (
                  <div className="overflow-x-auto">
                    <Table>
                      <TableHeader><TableRow><TableHead>Podcast</TableHead><TableHead>Host</TableHead><TableHead>Scheduled</TableHead><TableHead>Status</TableHead><TableHead>Episode</TableHead><TableHead className="text-right"><span className="sr-only">Actions</span></TableHead></TableRow></TableHeader>
                      <TableBody>{bookings.map((booking) => {
                        const podcastUrl = booking.podcast_url ? safeExternalUrl(booking.podcast_url) : null
                        const episodeUrl = booking.episode_url ? safeExternalUrl(booking.episode_url) : null
                        const opportunity = opportunityForBooking(booking)
                        const overdueDays = placementOverdueDays(booking, todayKey)
                        return (
                          <TableRow key={booking.id}>
                            <TableCell><div className="font-medium">{podcastUrl ? <a href={podcastUrl} target="_blank" rel="noreferrer" className="hover:text-primary hover:underline">{booking.podcast_name}</a> : booking.podcast_name}</div>{booking.notes && <p className="mt-1 max-w-md truncate text-xs text-muted-foreground">{booking.notes}</p>}</TableCell>
                            <TableCell>{booking.host_name || '—'}</TableCell>
                            <TableCell>{formatDate(scheduledDate(booking))}{booking.conversation_date && <p className="mt-1 whitespace-nowrap text-xs text-muted-foreground">Talking since {formatDate(booking.conversation_date)}</p>}</TableCell>
                            <TableCell><div className="flex flex-wrap items-center gap-1.5"><Badge variant="outline" className={bookingStatusStyles[booking.status]}>{labelForStatus(booking.status)}</Badge>{overdueDays > 0 && <Badge variant="outline" className="border-amber-300 bg-amber-50 text-amber-900" title={`${overdueDays} ${overdueDays === 1 ? 'day' : 'days'} past its date. Update the status or the date.`}>Overdue</Badge>}</div></TableCell>
                            <TableCell>{episodeUrl ? <a href={episodeUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-primary hover:underline">Listen<ExternalLink className="h-3.5 w-3.5" /></a> : '—'}</TableCell>
                            <TableCell className="whitespace-nowrap text-right">
                              {opportunity && <Button variant="ghost" size="sm" onClick={() => setOpportunityItem(opportunity)}>Details<span className="sr-only"> for {booking.podcast_name}</span></Button>}
                              {canManage && <Button variant="ghost" size="sm" onClick={() => { setEditingBooking(booking); setBookingDialogOpen(true) }}><Pencil className="h-3.5 w-3.5" /><span className="sr-only">Edit {booking.podcast_name}</span></Button>}
                            </TableCell>
                          </TableRow>
                        )
                      })}</TableBody>
                    </Table>
                  </div>
                )}
              </CardContent>
            </Card>

            <ClientActivityCalendar
              activities={clientActivities}
              showClientFilter={false}
              title={`${possessive(client.name)} schedule`}
              description="Every recording and release date on this client's placements. Select one for the detail, and to put it in your own calendar."
            />
          </TabsContent>

          <TabsContent value="sharing" className="mt-0 space-y-6">
            <div className="grid gap-6 xl:grid-cols-3">
              <Card>
                <CardHeader><CardTitle>Approval dashboard</CardTitle><CardDescription>The public shortlist link {client.name} reviews podcasts on.</CardDescription></CardHeader>
                <CardContent>
                  <DetailRow label="Status" value={<Badge variant="outline" className={dashboardStatusClassName}>{dashboardStatus}</Badge>} />
                  <DetailRow label="Podcasts" value={dashboard.podcast_count > 0 ? `${dashboard.reviewed_count} of ${dashboard.podcast_count} reviewed` : 'No shortlist yet'} />
                  <DetailRow label="Views" value={dashboard.view_count} />
                  <DetailRow label="Last viewed" value={formatDateTime(dashboard.last_viewed_at)} />
                  <div className="mt-5 space-y-3 rounded-xl border bg-muted/30 p-4">
                    <p className="text-sm leading-6 text-muted-foreground">The link is the credential: anyone holding it can review this shortlist. Generate a new one if it was shared too widely.</p>
                    {dashboardHref && <Button type="button" className="w-full" onClick={() => openShareApproval()}><LinkIcon className="mr-2 h-4 w-4" />Share with client</Button>}
                    {dashboardHref && <Button type="button" variant="outline" className="w-full" onClick={() => void copyPublicLink(dashboardHref, 'Dashboard link')}><Copy className="mr-2 h-4 w-4" />Copy link</Button>}
                    {dashboardAdminPreviewHref && <Button asChild variant="outline" className="w-full"><Link to={dashboardAdminPreviewHref}><Eye className="mr-2 h-4 w-4" />Preview as client</Link></Button>}
                    {canManage && dashboardHref && <Button type="button" variant="outline" className="w-full" onClick={() => setSlugRotateOpen(true)}><RefreshCw className="mr-2 h-4 w-4" />New link</Button>}
                    <Button type="button" variant="ghost" className="w-full" onClick={() => selectClientDetailTab('shortlist')}>Edit the shortlist<ArrowRight className="ml-2 h-4 w-4" /></Button>
                  </div>
                </CardContent>
              </Card>

              <ClientPortalAccessCard
                client={client}
                canManage={canManageCredentials}
                busy={portalBusy}
                onOpenPortal={() => void openPortalPreview()}
                onCopySetupLink={() => void copyPortalSetupLink()}
                onEmailSetupLink={() => void emailPortalSetupLink()}
                onSetPassword={openPortalPasswordDialog}
                onEnable={() => void turnOnPortal()}
                formatDate={formatDate}
                formatDateTime={formatDateTime}
              />

              <Card>
                <CardHeader><CardTitle>Original prospect page</CardTitle><CardDescription>The pre-client prospect page remains separate from active delivery.</CardDescription></CardHeader>
                <CardContent>
                  <DetailRow label="Status" value={prospectPageOffline
                    ? <Badge variant="outline" className="border-amber-200 bg-amber-50 text-amber-900">Not live</Badge>
                    : <Badge variant="outline" className={prospectDashboardHref ? 'border-sky-200 bg-sky-50 text-sky-800' : undefined}>{prospectDashboardHref ? 'Linked' : 'Not linked'}</Badge>} />
                  <DetailRow label="Page" value={client.prospect_dashboard_slug || 'None'} />
                  <div className="mt-5 space-y-3 rounded-xl border bg-muted/30 p-4">
                    {prospectPageOffline && (
                      <p className="text-sm text-muted-foreground">This page is deactivated or unpublished, so its link shows “Dashboard not found”. Publish it again from <Link className="font-medium underline underline-offset-4" to={`${baseHref}/prospects`}>Prospects</Link>, or link a different page.</p>
                    )}
                    {prospectDashboardHref && (
                      <Button asChild variant="outline" className="w-full">
                        <a href={prospectDashboardHref} target="_blank" rel="noreferrer">Open prospect page<ExternalLink className="ml-2 h-3.5 w-3.5" /></a>
                      </Button>
                    )}
                    {canManage ? (
                      <Button
                        type="button"
                        variant={prospectDashboardHref || prospectPageOffline ? 'ghost' : 'default'}
                        className="w-full"
                        onClick={() => setProspectPickerOpen(true)}
                      >
                        <Search className="mr-2 h-3.5 w-3.5" />
                        {prospectDashboardHref || prospectPageOffline ? 'Change' : 'Link a prospect page'}
                      </Button>
                    ) : !prospectDashboardHref && !prospectPageOffline && (
                      <p className="text-sm text-muted-foreground">No prospect page linked.</p>
                    )}
                  </div>
                </CardContent>
              </Card>
            </div>
          </TabsContent>

          <TabsContent value="outbound" className="mt-0 space-y-6">
            <ClientInstantlyCampaignsCard
              workspaceId={workspaceId}
              clientId={client.id}
              clientName={client.name}
              canManage={canManage}
            />

            <ClientMailboxesCard
              workspaceId={workspaceId}
              clientId={client.id}
              clientName={client.name}
              canManage={canManage}
              mailboxesHref={`${baseHref}/mailboxes`}
            />

            <Card>
              <CardHeader className="flex flex-row items-start justify-between gap-4">
                <div>
                  <CardTitle>Internal account notes</CardTitle>
                  <CardDescription>Workspace-only context for this client.</CardDescription>
                </div>
                {canManage && !notesEditing && (
                  <Button type="button" variant="outline" size="sm" onClick={beginEditingNotes}>
                    <Pencil className="mr-2 h-4 w-4" />
                    {client.notes ? 'Edit notes' : 'Add notes'}
                  </Button>
                )}
              </CardHeader>
              <CardContent>
                {notesEditing ? (
                  <div className="space-y-3">
                    <Label htmlFor="internal-client-notes">Internal account notes</Label>
                    <Textarea
                      id="internal-client-notes"
                      value={notesDraft}
                      maxLength={10_000}
                      rows={8}
                      placeholder="Add context, preferences, follow-ups, or anything your team should know."
                      disabled={notesBusy}
                      onChange={(event) => setNotesDraft(event.target.value)}
                    />
                    <p className="text-xs text-muted-foreground">Only workspace staff can see these notes.</p>
                    <div className="flex flex-wrap gap-2">
                      <Button type="button" size="sm" disabled={notesBusy} onClick={() => void saveInternalNotes()}>
                        {notesBusy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                        Save notes
                      </Button>
                      <Button type="button" size="sm" variant="ghost" disabled={notesBusy} onClick={() => setNotesEditing(false)}>
                        Cancel
                      </Button>
                    </div>
                  </div>
                ) : client.notes ? (
                  <div className="space-y-3">
                    <p className={`leading-7 text-muted-foreground ${notesExpanded ? 'whitespace-pre-wrap' : ''}`}>{notesExpanded ? client.notes : notesPreview}</p>
                    {notesAreTruncated && <Button type="button" variant="ghost" size="sm" className="-ml-3" onClick={() => setNotesExpanded((expanded) => !expanded)}>{notesExpanded ? 'Show less' : 'Show all notes'}</Button>}
                  </div>
                ) : (
                  <div className="rounded-xl border border-dashed p-4 text-sm text-muted-foreground">No internal notes have been added.</div>
                )}
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      </div>

      <Dialog
        open={profileEditorOpen}
        onOpenChange={(open) => {
          if (open) return
          closeProfileEditor()
        }}
      >
        <DialogContent
          className="grid max-h-[94vh] w-[calc(100%-1rem)] grid-rows-[auto_minmax(0,1fr)_auto] gap-0 overflow-hidden p-0 sm:max-w-4xl"
          onEscapeKeyDown={(event) => {
            if (profileBusy) event.preventDefault()
          }}
          onPointerDownOutside={(event) => {
            if (profileBusy) event.preventDefault()
          }}
        >
          <DialogHeader className="border-b py-5 pl-6 pr-12 text-left">
            <DialogTitle>{client.bio ? 'Edit source profile' : 'Add source profile'}</DialogTitle>
            <DialogDescription>
              The bio the host brief is generated from. Discovery and fit analysis read it too.
            </DialogDescription>
          </DialogHeader>
          <div className="min-h-0 space-y-4 overflow-y-auto px-6 py-5">
            <div className="rounded-xl border border-sky-200 bg-sky-50 p-4 text-sm text-sky-950">
              <p className="font-medium">Keep it focused and host-ready</p>
              <p className="mt-1 leading-6 text-sky-900">Aim for 150 to 500 words covering credible experience, specific expertise, strong story angles, and the audiences this client can help.</p>
            </div>
            <div className="space-y-2">
              <Label htmlFor="approved-client-profile">Source profile</Label>
              <Textarea
                id="approved-client-profile"
                value={profileDraft}
                maxLength={20_000}
                disabled={profileBusy}
                className="min-h-[340px] resize-y leading-7"
                placeholder="Summarize the client’s background, authority, strongest stories, areas of expertise, and ideal podcast audiences."
                onChange={(event) => {
                  setProfileDraft(event.target.value)
                  setProfileError(null)
                }}
              />
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                <span>{profileDraftWordCount.toLocaleString()} {profileDraftWordCount === 1 ? 'word' : 'words'} · {profileDraft.length.toLocaleString()} / 20,000 characters</span>
                {profileDraftWordCount > 600 && <span className="font-medium text-amber-700">Consider tightening this for stronger matching.</span>}
                {!profileDraft.trim() && client.bio && <span className="font-medium text-destructive">Saving an empty profile removes it from research and outreach.</span>}
              </div>
            </div>
            <p className="text-xs leading-5 text-muted-foreground">Approving a future onboarding response mapped to Client bio may replace this profile.</p>
            {profileError && <p className="rounded-md border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive" role="alert">{profileError}</p>}
          </div>
          <DialogFooter className="border-t px-6 py-4">
            <Button type="button" variant="outline" disabled={profileBusy} onClick={closeProfileEditor}>Cancel</Button>
            <Button type="button" disabled={profileBusy || !profileDraftChanged} onClick={() => void saveClientProfile()}>
              {profileBusy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Save profile
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={portalPasswordOpen}
        onOpenChange={(open) => {
          if (open) return
          if (portalPasswordBusy) return
          if (portalPasswordCommitted && !portalPasswordSaved) {
            setPortalPasswordError('Confirm that you saved the one-time password before closing.')
            return
          }
          clearPortalPasswordDialog()
        }}
      >
        <DialogContent
          onEscapeKeyDown={(event) => {
            if (portalPasswordBusy || (portalPasswordCommitted && !portalPasswordSaved)) {
              event.preventDefault()
            }
          }}
          onPointerDownOutside={(event) => {
            if (portalPasswordBusy || (portalPasswordCommitted && !portalPasswordSaved)) {
              event.preventDefault()
            }
          }}
        >
          <DialogHeader>
            <DialogTitle>{portalPasswordCommitted ? `Send ${client.name} their sign-in` : client.password_set_at ? 'Change portal password' : `Set up login for ${client.name}`}</DialogTitle>
            <DialogDescription>
              {portalPasswordCommitted
                ? 'Their portal is ready. Copy the message below and send it to them. The password is shown only this once.'
                : 'We generated a strong password, or type your own. Saving it turns the portal on and signs out any existing portal sessions. Next you get a message to send them.'}
            </DialogDescription>
          </DialogHeader>

          {portalPasswordCommitted ? (
            <div className="space-y-4">
              <div>
                <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Login email</p>
                <p className="font-medium">{client.email}</p>
              </div>
              <div className="space-y-2">
                <Label htmlFor="client-portal-saved-password">Portal password</Label>
                <div className="flex gap-2">
                  <div className="relative min-w-0 flex-1">
                    <Input
                      id="client-portal-saved-password"
                      type={portalPasswordVisible ? 'text' : 'password'}
                      value={portalPassword}
                      readOnly
                      autoComplete="off"
                      className="pr-10 font-mono"
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="absolute right-0 top-0 h-full px-3"
                      onClick={() => setPortalPasswordVisible((visible) => !visible)}
                      aria-label={portalPasswordVisible ? 'Hide portal password' : 'Reveal portal password'}
                    >
                      {portalPasswordVisible ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </Button>
                  </div>
                  <Button type="button" variant="outline" onClick={() => void copyPortalPassword()}>
                    <Copy className="mr-2 h-4 w-4" />{portalPasswordCopied ? 'Copied' : 'Copy'}
                  </Button>
                </div>
              </div>
              <div className="space-y-2 rounded-lg border bg-muted/30 p-3">
                <Label htmlFor="client-portal-signin-message">Message to send {client.name}</Label>
                <Textarea
                  id="client-portal-signin-message"
                  readOnly
                  rows={9}
                  value={portalSignInMessage()}
                  className="resize-none bg-background font-mono text-xs"
                  onFocus={(event) => event.currentTarget.select()}
                />
                <Button type="button" className="w-full" onClick={() => void copyPortalSignInMessage()}>
                  <Copy className="mr-2 h-4 w-4" />Copy sign-in message
                </Button>
                <p className="text-xs text-muted-foreground">The link opens their portal sign-in with their email filled in. Send it however you usually reach them.</p>
              </div>
              <p className="rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
                Once this window closes, the existing password cannot be retrieved. You can always set a new one here.
              </p>
              {portalPasswordError && <p className="text-sm text-destructive" role="alert">{portalPasswordError}</p>}
              <div className="flex items-start gap-2">
                <Checkbox
                  id="client-portal-password-saved"
                  checked={portalPasswordSaved}
                  onCheckedChange={(checked) => setPortalPasswordSaved(checked === true)}
                />
                <Label htmlFor="client-portal-password-saved" className="font-normal leading-5">
                  I sent it to the client or saved it somewhere secure.
                </Label>
              </div>
              <DialogFooter>
                <Button type="button" disabled={!portalPasswordSaved} onClick={clearPortalPasswordDialog}>Done</Button>
              </DialogFooter>
            </div>
          ) : (
            <form
              className="space-y-4"
              onSubmit={(event) => {
                event.preventDefault()
                if (portalPasswordValid) void savePortalPassword()
              }}
            >
              <div className="space-y-2">
                <Label htmlFor="client-portal-new-password">New password</Label>
                <div className="flex gap-2">
                  <div className="relative min-w-0 flex-1">
                    <Input
                      id="client-portal-new-password"
                      type={portalPasswordVisible ? 'text' : 'password'}
                      value={portalPassword}
                      minLength={12}
                      maxLength={72}
                      autoComplete="new-password"
                      disabled={portalPasswordBusy}
                      className="pr-10 font-mono"
                      onChange={(event) => {
                        setPortalPassword(event.target.value)
                        setPortalPasswordCopied(false)
                        setPortalPasswordError(null)
                      }}
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="absolute right-0 top-0 h-full px-3"
                      disabled={portalPasswordBusy}
                      onClick={() => setPortalPasswordVisible((visible) => !visible)}
                      aria-label={portalPasswordVisible ? 'Hide portal password' : 'Reveal portal password'}
                    >
                      {portalPasswordVisible ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </Button>
                  </div>
                  <Button type="button" variant="outline" disabled={portalPasswordBusy} onClick={generatePortalPassword}>
                    <RefreshCw className="mr-2 h-4 w-4" />Generate
                  </Button>
                </div>
                <p className="text-xs text-muted-foreground">Use at least 12 characters. A secure password is generated by default.</p>
              </div>
              <div className="space-y-2">
                <Label htmlFor="client-portal-confirm-password">Confirm password</Label>
                <Input
                  id="client-portal-confirm-password"
                  type={portalPasswordVisible ? 'text' : 'password'}
                  value={portalPasswordConfirm}
                  minLength={12}
                  maxLength={72}
                  autoComplete="new-password"
                  disabled={portalPasswordBusy}
                  className="font-mono"
                  onChange={(event) => {
                    setPortalPasswordConfirm(event.target.value)
                    setPortalPasswordError(null)
                  }}
                />
                {portalPasswordConfirm && portalPassword !== portalPasswordConfirm && (
                  <p className="text-xs text-destructive">Passwords do not match.</p>
                )}
              </div>
              {portalPasswordError && <p className="text-sm text-destructive" role="alert">{portalPasswordError}</p>}
              <DialogFooter>
                <Button type="button" variant="outline" disabled={portalPasswordBusy} onClick={clearPortalPasswordDialog}>Cancel</Button>
                <Button type="submit" disabled={!portalPasswordValid || portalPasswordBusy}>
                  {portalPasswordBusy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                  {client.password_set_at ? 'Save new password' : 'Save and turn on portal'}
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={prospectPickerOpen} onOpenChange={(open) => { if (!prospectLinkBusy) { setProspectPickerOpen(open); if (!open) setProspectSearch('') } }}>
        <DialogContent className="max-h-[80vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Link a prospect page</DialogTitle>
            <DialogDescription>
              Attach the sales dashboard this client came from, so the original pitch stays reachable
              from their record.
            </DialogDescription>
          </DialogHeader>
          <div className="relative mt-4">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              aria-label="Search prospect pages"
              placeholder="Search by name, company, or email"
              className="pl-9"
              value={prospectSearch}
              onChange={(event) => setProspectSearch(event.target.value)}
              autoFocus
            />
          </div>
          {prospectMatches.length > 0 && (
            <p className="mt-2 text-xs text-muted-foreground">
              {prospectMatches.length} {prospectMatches.length === 1 ? 'page' : 'pages'}
              {prospectSearch.trim() ? ' match' : ' available'}
            </p>
          )}
          <div className="mt-2 max-h-80 space-y-2 overflow-y-auto pr-1">
            {prospectsQuery.isLoading && (
              <p className="flex items-center gap-2 py-6 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" />Loading prospect pages…
              </p>
            )}
            {prospectsQuery.error && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-destructive/30 bg-destructive/5 p-3">
                <p className="text-sm text-destructive">Prospect pages could not be loaded.</p>
                <Button type="button" variant="outline" size="sm" onClick={() => void prospectsQuery.refetch()}>Try again</Button>
              </div>
            )}
            {!prospectsQuery.isLoading && !prospectsQuery.error && prospectMatches.length === 0 && (
              <div className="rounded-xl border border-dashed p-6 text-center">
                <p className="text-sm font-medium">
                  {(prospectsQuery.data?.dashboards ?? []).length === 0 ? 'No prospect pages yet' : 'Nothing matches that search'}
                </p>
                <p className="mx-auto mt-1 max-w-xs text-xs leading-5 text-muted-foreground">
                  {(prospectsQuery.data?.dashboards ?? []).length === 0
                    ? 'Prospect pages are built in Prospect Studio before a client signs.'
                    : 'Try a different name, company, or email.'}
                </p>
              </div>
            )}
            {prospectMatches.map((prospect) => {
              const isCurrent = prospect.slug === client.prospect_dashboard_slug
              return (
                <button
                  key={prospect.slug}
                  type="button"
                  disabled={prospectLinkBusy}
                  onClick={() => void linkProspectPage(prospect.slug)}
                  className={isCurrent
                    ? 'flex w-full items-center justify-between gap-3 rounded-xl border border-primary/40 bg-primary/5 p-3 text-left'
                    : 'flex w-full items-center justify-between gap-3 rounded-xl border p-3 text-left transition-colors hover:bg-muted/40'}
                >
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-medium">{prospect.prospect_name || 'Unnamed prospect'}</span>
                    <span className="mt-0.5 block truncate text-xs text-muted-foreground">
                      {[prospect.prospect_company, prospect.prospect_email].filter(Boolean).join(' · ') || prospect.slug}
                    </span>
                  </span>
                  {isCurrent
                    ? <Badge variant="outline" className="shrink-0 border-primary/40 bg-background text-primary">Linked</Badge>
                    : <span className="shrink-0 text-xs font-semibold text-primary">Link</span>}
                </button>
              )
            })}

          </div>
          <DialogFooter className="mt-4">
            {client.prospect_dashboard_slug && (
              <Button
                type="button"
                variant="ghost"
                className="mr-auto text-destructive hover:text-destructive"
                disabled={prospectLinkBusy}
                onClick={() => void linkProspectPage(null)}
              >
                Unlink current page
              </Button>
            )}
            <Button type="button" variant="outline" disabled={prospectLinkBusy} onClick={() => setProspectPickerOpen(false)}>Close</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={slugRotateOpen} onOpenChange={(open) => { if (!slugRotateBusy) setSlugRotateOpen(open) }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Generate a new dashboard link?</AlertDialogTitle>
            <AlertDialogDescription>
              The current approval dashboard link stops working immediately. Anyone the old link was
              shared with will need the new one, including {client.name}.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={slugRotateBusy}>Cancel</AlertDialogCancel>
            <AlertDialogAction disabled={slugRotateBusy} onClick={(event) => { event.preventDefault(); void rotateDashboardLink() }}>
              {slugRotateBusy ? 'Generating…' : 'Generate new link'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      {dashboardHref && (
        <ShareApprovalLinkDialog
          open={shareApprovalOpen}
          onOpenChange={setShareApprovalOpen}
          url={approvalShareUrl(publicUrl(dashboardHref), sharedShows?.map((show) => show.podcast_id))}
          clientName={client.name}
          contactPerson={client.contact_person}
          clientEmail={client.email}
          agencyName={detail.workspace.name}
          podcastCount={dashboard.podcast_count}
          reviewedCount={dashboard.reviewed_count}
          previewHref={dashboardAdminPreviewHref ? approvalShareUrl(dashboardAdminPreviewHref, sharedShows?.map((show) => show.podcast_id)) : null}
          showNames={sharedShows?.map((show) => show.podcast_name)}
        />
      )}

      <Dialog open={revealedLink !== null} onOpenChange={(open) => { if (!open) setRevealedLink(null) }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{revealedLink?.title}</DialogTitle>
            <DialogDescription>{revealedLink?.description}</DialogDescription>
          </DialogHeader>
          <Label htmlFor="revealed-link" className="sr-only">Link</Label>
          <Input
            id="revealed-link"
            readOnly
            value={revealedLink?.url ?? ''}
            onFocus={(event) => event.currentTarget.select()}
            autoFocus
          />
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                const url = revealedLink?.url
                if (!url) return
                void copyTextWhenReady(Promise.resolve(url)).then((ok) => {
                  if (ok) {
                    toast.success('Link copied.')
                    setRevealedLink(null)
                  } else {
                    toast.error('Copy is blocked here. Select the link and copy it manually.')
                  }
                })
              }}
            >
              <Copy className="mr-2 h-4 w-4" />Copy
            </Button>
            <Button type="button" onClick={() => setRevealedLink(null)}>Done</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <ClientBookingDialog
        open={bookingDialogOpen}
        onOpenChange={setBookingDialogOpen}
        workspaceId={workspaceId}
        clientId={client.id}
        clientName={client.name}
        booking={editingBooking}
        onSaved={() => { void detailQuery.refetch(); void systemQuery.refetch() }}
      />
      <OpportunityDetailSheet
        item={opportunityItem}
        baseHref={baseHref}
        canManage={canManage}
        onOpenChange={(open) => { if (!open) setOpportunityItem(null) }}
        onLogPlacement={(item) => {
          // The placement behind this row is already on the page: edit it in
          // place rather than seeding a second one.
          setOpportunityItem(null)
          setEditingBooking(bookings.find((booking) => booking.id === item.booking?.id) ?? null)
          setBookingDialogOpen(true)
        }}
      />
    </WorkspaceLayout>
  )
}

export default WorkspaceClientDetail
