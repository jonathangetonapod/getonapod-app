import type { WorkspaceRecentReply } from '@/services/workspaceCampaigns'

export type ReplyView = 'all' | 'interested' | 'not_in_relationships' | 'in_relationships'
export type ReplySort = 'newest' | 'oldest'

export const REPLY_VIEWS: Array<{ id: ReplyView; label: string }> = [
  { id: 'all', label: 'All replies' },
  { id: 'interested', label: 'Interested' },
  { id: 'not_in_relationships', label: 'Not in Relationships' },
  { id: 'in_relationships', label: 'In Relationships' },
]

export const ALL_CLIENTS = 'all'

// Podcast ids from the catalog or the book; anything else is added by address.
const PODCAST_ID_PATTERN = /^[a-zA-Z0-9_-]{1,200}$/

export interface ReplyFilters {
  search: string
  /** Already resolved to a client that exists in the list, or ALL_CLIENTS. */
  clientId: string
  includeAutomatic: boolean
  sort: ReplySort
}

export interface ReplyContext {
  relationshipOf: (reply: WorkspaceRecentReply) => string | null
  isTeam: (reply: WorkspaceRecentReply) => boolean
}

export function replyKey(reply: WorkspaceRecentReply): string {
  return `${reply.provider_campaign_id ?? ''}:${reply.id}`
}

export function normalizedEmail(value: string | null | undefined): string | null {
  const email = value?.trim().toLowerCase()
  return email && email.includes('@') ? email : null
}

function canonicalPodcastId(reply: WorkspaceRecentReply): string | null {
  const id = reply.target?.podcast_id
  return id && PODCAST_ID_PATTERN.test(id) ? id : null
}

/**
 * Every key that names this reply's host. Two replies sharing any key are the
 * same relationship, so saving one marks the others and a second save of the
 * same host cannot start while the first is in flight.
 */
export function hostKeys(reply: WorkspaceRecentReply): string[] {
  const keys: string[] = []
  const podcastId = canonicalPodcastId(reply)
  if (podcastId) keys.push(`podcast:${podcastId}`)
  const email = normalizedEmail(reply.from_email)
  if (email) keys.push(`email:${email}`)
  return keys
}

/** The relationship this reply would create: the pitched show when known, else the sender. */
export function relationshipInput(reply: WorkspaceRecentReply) {
  return {
    podcastId: canonicalPodcastId(reply),
    podcastName: reply.target?.podcast_name || null,
    hostName: reply.target?.host_name || reply.from_name || null,
    contactEmail: reply.from_email || null,
  }
}

export function campaignHref(baseHref: string, reply: WorkspaceRecentReply): string {
  const params = new URLSearchParams({ tab: 'replies' })
  if (reply.target) params.set('reply_podcast', reply.target.shortlist_podcast_id)
  return `${baseHref}/client-campaigns/${reply.client.id}?${params.toString()}`
}

/** The show when we know it; otherwise whoever wrote. */
export function replyTitle(reply: WorkspaceRecentReply): string {
  return reply.target?.podcast_name?.trim() || reply.from_name?.trim() || reply.from_email?.trim() || 'Unknown sender'
}

export function replySender(reply: WorkspaceRecentReply): string {
  return reply.from_name?.trim() || reply.target?.host_name?.trim() || reply.from_email?.trim() || 'Unknown sender'
}

function receivedTime(reply: WorkspaceRecentReply): number | null {
  if (!reply.received_at) return null
  const time = Date.parse(reply.received_at)
  return Number.isNaN(time) ? null : time
}

export function formatReceived(value: string | null): string {
  if (!value) return 'Date unknown'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return 'Date unknown'
  return date.toLocaleString(undefined, { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' })
}

/** Time today, "Yesterday", or a short date: what fits in a list row. */
export function formatShortReceived(value: string | null, now = new Date()): string {
  if (!value) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
  const days = Math.round((startOfDay(now) - startOfDay(date)) / 86_400_000)
  if (days === 0) return date.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
  if (days === 1) return 'Yesterday'
  return date.toLocaleDateString(undefined, {
    month: 'short', day: 'numeric', ...(date.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }),
  })
}

/**
 * The replies every view shares: one client scope, one search, and the
 * automatic-reply choice. View counts and the list are both cut from this, so
 * a count never disagrees with the list it labels.
 */
export function scopeReplies(replies: WorkspaceRecentReply[], filters: ReplyFilters): WorkspaceRecentReply[] {
  const term = filters.search.trim().toLowerCase()
  return replies.filter((reply) => (
    (filters.clientId === ALL_CLIENTS || reply.client.id === filters.clientId)
    && (filters.includeAutomatic || !reply.automated)
    && (!term || [
      reply.target?.podcast_name, reply.target?.host_name, reply.from_name, reply.from_email,
      reply.client.name, reply.subject, reply.body_text,
    ].filter(Boolean).join(' ').toLowerCase().includes(term))
  ))
}

export function inView(reply: WorkspaceRecentReply, view: ReplyView, context: ReplyContext): boolean {
  switch (view) {
    case 'interested':
      return reply.interested === true && !context.isTeam(reply)
    case 'not_in_relationships':
      return !context.isTeam(reply) && !context.relationshipOf(reply)
    case 'in_relationships':
      return Boolean(context.relationshipOf(reply))
    default:
      return true
  }
}

export function sortReplies(replies: WorkspaceRecentReply[], sort: ReplySort): WorkspaceRecentReply[] {
  // Undated replies always sink, whichever way the list runs.
  return [...replies].sort((a, b) => {
    const left = receivedTime(a)
    const right = receivedTime(b)
    if (left === null || right === null) return left === right ? 0 : left === null ? 1 : -1
    return sort === 'newest' ? right - left : left - right
  })
}

export function viewCounts(scoped: WorkspaceRecentReply[], context: ReplyContext): Record<ReplyView, number> {
  const counts = { all: 0, interested: 0, not_in_relationships: 0, in_relationships: 0 }
  for (const reply of scoped) {
    for (const { id } of REPLY_VIEWS) if (inView(reply, id, context)) counts[id] += 1
  }
  return counts
}

const COVER_TONES = [
  'bg-violet-200 text-violet-900',
  'bg-amber-200 text-amber-900',
  'bg-teal-200 text-teal-900',
  'bg-rose-200 text-rose-900',
  'bg-sky-200 text-sky-900',
  'bg-orange-200 text-orange-900',
]

/** A stable tile for a show without artwork: its initials on a colour picked from its name. */
export function coverFor(title: string): { initials: string; tone: string } {
  const words = title.replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter((word) => word && !/^(the|a|an)$/i.test(word))
  const initials = (words.slice(0, 2).map((word) => word[0]).join('') || '?').toUpperCase()
  let hash = 0
  for (const char of title) hash = (hash * 31 + char.charCodeAt(0)) >>> 0
  return { initials, tone: COVER_TONES[hash % COVER_TONES.length] }
}
