import type { ClientPodcastSystemClient, ClientPodcastSystemItem } from '@/services/clientPodcastSystem'

/** Where a queue action is done: a shortlist row, a tab on the client record, or another page. */
export type ActionTarget =
  | { kind: 'item'; itemId: string }
  | { kind: 'record'; tab: 'profile' | 'shortlist' | 'intake'; filter?: 'not_reviewed' }
  | { kind: 'href'; href: string }

/*
 * What kind of work an action is, which is also its place in the queue: an
 * outreach issue blocks everything after it, a recorded episode is waiting on
 * one fact, a booked recording has a date coming, a host reply has a person
 * waiting, and a review batch waits on the client. Client-level work comes last.
 */
export type ActionKind = 'issue' | 'recorded' | 'booked' | 'review' | 'client'

const KIND_RANK: Record<ActionKind, number> = {
  issue: 0,
  recorded: 1,
  booked: 2,
  review: 4,
  client: 5,
}

export interface PipelineAction {
  /** Stable across renders, so the card chip can find its row. */
  id: string
  kind: ActionKind
  client: ClientPodcastSystemClient
  title: string
  detail: string
  /** The button: a verb and a count, never "Open". */
  verb: string
  /** Only a true blocker is drawn red. */
  blocking: boolean
  /** Days past the date this step was due; set only when it is late. */
  overdueDays?: number
  /** The day this step is for (YYYY-MM-DD): a recording or a release. Undated work has none. */
  due?: string
  /** The row's short context: the date, or what is waiting. */
  reason: string
  /** The shortlist row the action is about, for its artwork and its panel. */
  item?: ClientPodcastSystemItem
  /** Recording prep that is not marked sent, on a date that has not passed. */
  prep?: boolean
  target: ActionTarget
}

export interface ClientRollup {
  client: ClientPodcastSystemClient
  items: ClientPodcastSystemItem[]
  awaitingReview: number
  preparation: number
  activeOutreach: number
  conversations: number
  placements: number
  published: number
  upcomingRecordings: number
  /** Every queue row this client owns, most pressing first. Empty unless active. */
  actions: PipelineAction[]
  needsAttention: boolean
  lastActivityAt: string | null
  /** Outreach, a booking or a later stage exists, so the client is underway. */
  pipelineStarted: boolean
}

// Stages that mean the client is already underway, so a missing intake was done some other way.
const STARTED_STAGES = new Set(['outreach', 'conversation', 'booked', 'recorded', 'published'])

const plural = (count: number, one: string, many: string) => `${count.toLocaleString()} ${count === 1 ? one : many}`

/** The client's first name as a possessive: "Dallas's". */
export function possessive(name: string): string {
  return `${name.trim().split(/\s+/u)[0] || name}'s`
}

/*
 * The work on one active client that needs a person today. Prep work that
 * moves at the operator's own pace (finding an email, finishing a pitch,
 * launching outreach) is not here: it lives behind the Approved count on the
 * card. Host brief and onboarding gaps live on the Setup chip. Listing them
 * again here was how the page came to say the same thing four times.
 */
/** Whole days from a YYYY-MM-DD (or ISO) date to today; positive when it is past. */
export function daysPast(value: string | null | undefined, today: string): number {
  if (!value) return 0
  const due = Date.parse(`${value.slice(0, 10)}T00:00:00.000Z`)
  const now = Date.parse(`${today.slice(0, 10)}T00:00:00.000Z`)
  if (Number.isNaN(due) || Number.isNaN(now)) return 0
  return Math.max(0, Math.round((now - due) / DAY_MS))
}

const daysLate = (days: number) => `${plural(days, 'day', 'days')} overdue`

const dayOnly = (value: string | null | undefined): string | undefined => {
  const day = (value || '').slice(0, 10)
  return /^\d{4}-\d{2}-\d{2}$/u.test(day) ? day : undefined
}

/** A day as the queue says it: Today, Tomorrow, or "Dec 23" (with the year once it differs). */
export function relativeDay(value: string | null | undefined, today: string): string {
  const day = dayOnly(value)
  if (!day) return 'No date'
  const distance = Math.round((Date.parse(`${day}T00:00:00.000Z`) - Date.parse(`${today.slice(0, 10)}T00:00:00.000Z`)) / DAY_MS)
  if (distance === 0) return 'Today'
  if (distance === 1) return 'Tomorrow'
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    ...(day.slice(0, 4) === today.slice(0, 4) ? {} : { year: 'numeric' }),
    timeZone: 'UTC',
  }).format(new Date(`${day}T00:00:00.000Z`))
}

/*
 * A date that has passed is not today's work as it was first described. A
 * recording three months gone is not "prep not sent", it is a booking nobody
 * closed out. Late rows say how late, ask for the fact that settles them, and
 * sort ahead of the rest of their kind.
 */
export function clientActions(
  client: ClientPodcastSystemClient,
  items: ClientPodcastSystemItem[],
  baseHref: string,
  today: string,
): PipelineAction[] {
  if (client.status !== 'active') return []
  const open = items.filter((item) => !item.terminal)
  const actions: PipelineAction[] = []
  const issues = open.filter((item) => item.has_conflict || item.campaign?.status === 'failed')
  if (issues.length > 0) {
    actions.push({
      id: `${client.id}:issue`,
      kind: 'issue',
      client,
      title: 'Resolve an outreach history issue',
      detail: `${plural(issues.length, 'podcast record needs', 'podcast records need')} review before more outreach.`,
      verb: `Review ${plural(issues.length, 'record', 'records')}`,
      blocking: true,
      reason: `${plural(issues.length, 'record needs', 'records need')} review before more outreach`,
      item: issues[0],
      target: { kind: 'item', itemId: issues[0].id },
    })
  }
  const flagged = new Set(issues.map((item) => item.id))
  for (const item of open) {
    if (flagged.has(item.id) || item.stage !== 'recorded') continue
    const publishDate = item.booking?.publish_date
    const late = daysPast(publishDate, today)
    actions.push({
      id: `${client.id}:recorded:${item.id}`,
      kind: 'recorded',
      client,
      title: item.podcast.name,
      detail: !publishDate
        ? 'Recorded. Confirm when the episode goes live.'
        : late > 0
          ? `${daysLate(late)}. Was due to go live ${formattedDate(publishDate)}. Add the link or update the date.`
          : `Recorded. Add the episode link once it is live on ${formattedDate(publishDate)}.`,
      verb: publishDate ? 'Add episode link' : 'Confirm publish date',
      blocking: false,
      ...(late > 0 ? { overdueDays: late } : {}),
      ...(dayOnly(publishDate) ? { due: dayOnly(publishDate) } : {}),
      reason: !publishDate
        ? 'Recorded · no release date'
        : late > 0 ? `${daysLate(late)} · was due live ${relativeDay(publishDate, today)}` : `Goes live ${relativeDay(publishDate, today).replace(/^T/u, 't')}`,
      item,
      target: { kind: 'item', itemId: item.id },
    })
  }
  for (const item of open) {
    if (flagged.has(item.id) || item.stage !== 'booked') continue
    const recording = item.booking?.recording_date || item.booking?.scheduled_date
    const late = daysPast(recording, today)
    // Once the date has passed, prep no longer matters: whether or not it was
    // sent, the booking needs closing out as recorded, rescheduled or cancelled.
    if (late === 0 && item.booking?.prep_sent) continue
    actions.push({
      id: `${client.id}:booked:${item.id}`,
      kind: 'booked',
      client,
      title: item.podcast.name,
      detail: late > 0
        ? `${daysLate(late)}. Recording was set for ${formattedDate(recording)}. Mark it recorded, or reschedule.`
        : recording ? `Booked for ${formattedDate(recording)}. Prep is not marked sent.` : 'Booked. Prep is not marked sent.',
      verb: late > 0 ? 'Update booking' : 'Prep client',
      blocking: false,
      ...(late > 0 ? { overdueDays: late } : {}),
      ...(dayOnly(recording) ? { due: dayOnly(recording) } : {}),
      reason: late > 0
        ? `${daysLate(late)} · was set for ${relativeDay(recording, today)}`
        : recording ? `Records ${relativeDay(recording, today).replace(/^T/u, 't')}` : 'Booked · no recording date',
      item,
      ...(late === 0 ? { prep: true } : {}),
      target: { kind: 'item', itemId: item.id },
    })
  }
  const awaitingReview = open.filter((item) => !flagged.has(item.id) && item.stage === 'awaiting_review')
  if (awaitingReview.length > 0) {
    actions.push({
      id: `${client.id}:review`,
      kind: 'review',
      client,
      title: `${plural(awaitingReview.length, 'podcast', 'podcasts')} waiting on ${possessive(client.name)} review`,
      detail: 'One batch on the client’s approval list.',
      verb: 'Review shows',
      blocking: false,
      reason: `${plural(awaitingReview.length, 'podcast', 'podcasts')} to review`,
      target: { kind: 'record', tab: 'shortlist', filter: 'not_reviewed' },
    })
  }
  if (client.onboarding?.status === 'submitted') {
    actions.push({
      id: `${client.id}:onboarding`,
      kind: 'client',
      client,
      title: 'Onboarding submitted',
      detail: 'The client sent their intake for review.',
      verb: 'Review onboarding',
      blocking: false,
      reason: 'Intake submitted for review',
      target: { kind: 'record', tab: 'intake' },
    })
  }
  if (items.length === 0) {
    actions.push({
      id: `${client.id}:first-podcasts`,
      kind: 'client',
      client,
      title: 'No podcasts yet',
      detail: 'Start a focused shortlist for this client.',
      verb: 'Add podcasts',
      blocking: false,
      reason: 'Start a shortlist',
      // Podcast Finder with this client already chosen, so a show can only land on their list.
      target: { kind: 'href', href: `${baseHref}/podcast-finder?client=${encodeURIComponent(client.id)}` },
    })
  }
  return actions
}

export function buildClientRollup(
  client: ClientPodcastSystemClient,
  allItems: ClientPodcastSystemItem[],
  today: string,
  baseHref: string,
): ClientRollup {
  const items = allItems.filter((item) => item.client.id === client.id)
  const open = items.filter((item) => !item.terminal)
  const actions = clientActions(client, items, baseHref, today)
  return {
    client,
    items,
    awaitingReview: open.filter((item) => item.stage === 'awaiting_review').length,
    preparation: open.filter((item) => ['approved', 'contact_needed', 'research_needed', 'ready'].includes(item.stage)).length,
    activeOutreach: open.filter((item) => item.stage === 'outreach').length,
    conversations: open.filter((item) => item.stage === 'conversation').length,
    placements: items.filter((item) => item.booking && item.booking.status !== 'cancelled').length,
    published: items.filter((item) => item.stage === 'published').length,
    upcomingRecordings: open.filter((item) => (
      Boolean(item.booking?.recording_date) && item.booking!.recording_date! >= today
    )).length,
    actions,
    needsAttention: actions.length > 0,
    // The server's client-level value counts only real events; folding in
    // each item's last_activity_at brought back shortlist edits and backfills.
    lastActivityAt: client.last_activity_at,
    pipelineStarted: items.some((item) => (
      Boolean(item.booking || item.legacy_outreach_at || item.campaign?.launched_at)
      || STARTED_STAGES.has(item.stage)
    )),
  }
}

/** The five portfolio stats. */
export type PipelineKpi = 'active' | 'attention' | 'conversations' | 'recordings' | 'published'

export const PIPELINE_KPI_LABELS: Record<PipelineKpi, string> = {
  active: 'Active clients',
  attention: 'Need attention',
  conversations: 'Open conversations',
  recordings: 'Upcoming recordings',
  published: 'Published episodes',
}

/*
 * The records behind each portfolio stat, by the same rules that count them,
 * so a number and the list it opens can never disagree.
 */
export function conversationItems(rollup: ClientRollup): ClientPodcastSystemItem[] {
  return rollup.items.filter((item) => !item.terminal && item.stage === 'conversation')
}

export function upcomingRecordingItems(rollup: ClientRollup, today: string): ClientPodcastSystemItem[] {
  return rollup.items.filter((item) => (
    !item.terminal && Boolean(item.booking?.recording_date) && item.booking!.recording_date! >= today
  ))
}

export function publishedItems(rollup: ClientRollup): ClientPodcastSystemItem[] {
  return rollup.items.filter((item) => item.stage === 'published')
}

/** The shortlist rows behind one funnel count on a client. */
export function stageItems(rollup: ClientRollup, key: FunnelStage['key']): ClientPodcastSystemItem[] {
  const open = rollup.items.filter((item) => !item.terminal)
  if (key === 'podcasts') return rollup.items
  if (key === 'review') return open.filter((item) => item.stage === 'awaiting_review')
  if (key === 'approved') return open.filter((item) => ['approved', 'contact_needed', 'research_needed', 'ready'].includes(item.stage))
  if (key === 'outreach') return open.filter((item) => item.stage === 'outreach')
  return rollup.items.filter((item) => item.booking && item.booking.status !== 'cancelled')
}

/** "Need attention" is the queue's own length, so the two can never disagree. */
export function kpiCounts(rollups: ClientRollup[], queue: PipelineAction[]): Record<PipelineKpi, number> {
  const active = rollups.filter((rollup) => rollup.client.status === 'active')
  return {
    active: active.length,
    attention: queue.length,
    conversations: active.reduce((sum, rollup) => sum + rollup.conversations, 0),
    recordings: active.reduce((sum, rollup) => sum + rollup.upcomingRecordings, 0),
    published: rollups.reduce((sum, rollup) => sum + rollup.published, 0),
  }
}

/*
 * Every action across clients, in the order it is due. A blocking issue leads,
 * since nothing after it can move. Dated work follows by its own day, earliest
 * first, so a recording tomorrow is ahead of one next week whoever the client
 * is and a date already passed is ahead of both. Work with no date comes last,
 * by kind and then by the client left longest. Every tie ends on the row's id,
 * so the order never shuffles between renders.
 */
export function actionQueue(rollups: ClientRollup[]): PipelineAction[] {
  const lastActivity = new Map(rollups.map((rollup) => [rollup.client.id, rollup.lastActivityAt || '']))
  const group = (action: PipelineAction) => (action.blocking ? 0 : action.due ? 1 : 2)
  return rollups
    .flatMap((rollup) => rollup.actions)
    .sort((left, right) => (
      group(left) - group(right)
      || (left.due || '').localeCompare(right.due || '')
      || KIND_RANK[left.kind] - KIND_RANK[right.kind]
      || (lastActivity.get(left.client.id) || '').localeCompare(lastActivity.get(right.client.id) || '')
      || left.client.name.localeCompare(right.client.name)
      || left.title.localeCompare(right.title)
      || left.id.localeCompare(right.id)
    ))
}

/** Each client's place in the queue: the index of its first row, or Infinity with nothing due. */
export function queueRanks(queue: PipelineAction[]): Map<string, number> {
  const ranks = new Map<string, number>()
  queue.forEach((action, index) => {
    if (!ranks.has(action.client.id)) ranks.set(action.client.id, index)
  })
  return ranks
}

export function actionHref(action: PipelineAction, baseHref: string): string | null {
  const { target } = action
  if (target.kind === 'href') return target.href
  if (target.kind === 'record') {
    const params = new URLSearchParams({ tab: target.tab })
    if (target.filter) params.set('filter', target.filter)
    return `${baseHref}/clients/${encodeURIComponent(action.client.id)}?${params.toString()}`
  }
  return null
}

export interface FunnelStage {
  key: 'podcasts' | 'review' | 'approved' | 'outreach' | 'placements'
  label: string
  count: number
  /** That client's list, filtered to this stage. */
  href: string
}

export function funnelStages(rollup: ClientRollup, baseHref: string): FunnelStage[] {
  const id = encodeURIComponent(rollup.client.id)
  const record = `${baseHref}/clients/${id}`
  return [
    { key: 'podcasts', label: 'Podcasts', count: rollup.items.length, href: `${record}?tab=shortlist` },
    { key: 'review', label: 'To review', count: rollup.awaitingReview, href: `${record}?tab=shortlist&filter=not_reviewed` },
    { key: 'approved', label: 'Approved', count: rollup.preparation, href: `${record}?tab=shortlist&filter=approved` },
    { key: 'outreach', label: 'Outreach', count: rollup.activeOutreach, href: `${baseHref}/client-campaigns/${id}` },
    { key: 'placements', label: 'Placements', count: rollup.placements, href: `${record}?tab=placements` },
  ]
}

export function initials(value: string): string {
  return value.split(/\s+/u).filter(Boolean).slice(0, 2).map((part) => part[0]?.toUpperCase()).join('') || 'C'
}

export function formattedDate(value: string | null | undefined, includeTime = false): string {
  if (!value) return 'Not set'
  const date = new Date(value.length === 10 ? `${value}T00:00:00.000Z` : value)
  if (Number.isNaN(date.getTime())) return 'Not set'
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    ...(includeTime ? { hour: 'numeric', minute: '2-digit' } : {}),
    timeZone: 'UTC',
  }).format(date)
}

export function statusClassName(status: string): string {
  if (status === 'active') return 'border-emerald-200 bg-emerald-50 text-emerald-800'
  if (status === 'paused') return 'border-amber-200 bg-amber-50 text-amber-800'
  return 'border-slate-200 bg-slate-50 text-slate-700'
}

/**
 * With no intake on record, a client already in outreach or with placements
 * was onboarded before the intake form existed, or outside it. Calling that
 * "not started" contradicts the rest of the card.
 */
export function onboardingLabel(client: ClientPodcastSystemClient, pipelineStarted: boolean): string {
  if (!client.onboarding) return pipelineStarted ? 'Done outside intake' : 'Not started'
  if (client.onboarding.status === 'changes_requested') return 'Changes requested'
  if (client.onboarding.status === 'in_progress') return 'In progress'
  return client.onboarding.status.charAt(0).toUpperCase() + client.onboarding.status.slice(1)
}

/** Days without activity before an active client reads as stale. */
export const STALE_CLIENT_DAYS = 14

const DAY_MS = 86_400_000

export function daysSince(value: string | null, now = Date.now()): number | null {
  if (!value) return null
  const time = new Date(value).getTime()
  if (Number.isNaN(time)) return null
  return Math.max(0, Math.floor((now - time) / DAY_MS))
}

/** Only an active client can go stale; paused and churned are quiet on purpose. */
export function isStale(rollup: ClientRollup, now = Date.now()): boolean {
  const days = daysSince(rollup.lastActivityAt, now)
  return rollup.client.status === 'active' && days !== null && days > STALE_CLIENT_DAYS
}

export interface SetupItem {
  key: 'profile' | 'onboarding' | 'dashboard' | 'portal'
  label: string
  detail: string
  /** Null when it is not this person's to see, so it neither counts nor links. */
  done: boolean | null
  tab: 'profile' | 'intake' | 'sharing'
}

export function setupItems(client: ClientPodcastSystemClient, canManage: boolean, pipelineStarted: boolean): SetupItem[] {
  return [
    {
      key: 'profile',
      label: 'Host brief',
      // The client page's measure: required sections approved, not sections with text.
      detail: client.profile.brief
        ? client.profile.brief.ready ? 'Host brief ready' : `${client.profile.brief.approved_required} of ${client.profile.brief.total_required} required`
        : client.profile.ready ? 'Host brief ready' : `${client.profile.completed_fields}/${client.profile.total_fields} sections complete`,
      done: client.profile.brief ? client.profile.brief.ready : client.profile.ready,
      tab: 'profile',
    },
    {
      key: 'onboarding',
      label: 'Onboarding',
      detail: canManage ? onboardingLabel(client, pipelineStarted) : 'Owner/admin only',
      done: canManage ? client.onboarding?.status === 'approved' || (!client.onboarding && pipelineStarted) : null,
      tab: 'intake',
    },
    {
      key: 'dashboard',
      label: 'Approval dashboard',
      detail: client.dashboard_configured ? 'Live' : 'Not set up',
      done: client.dashboard_configured,
      tab: 'sharing',
    },
    {
      key: 'portal',
      label: 'Client portal',
      detail: client.portal.enabled ? 'Enabled' : 'Off',
      done: client.portal.enabled,
      tab: 'sharing',
    },
  ]
}
