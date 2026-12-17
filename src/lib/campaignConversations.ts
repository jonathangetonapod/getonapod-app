import type {
  CampaignConversation,
  CampaignConversationCounts,
  CampaignConversationMessage,
  CampaignConversationStatus,
  SettableCampaignConversationStatus,
  WorkspaceClientCampaign,
} from '@/services/workspaceCampaigns'

/** Under the campaigns prefix, so a campaign sync's invalidation re-reads them too. */
export const conversationsQueryKey = (workspaceId: string, clientId: string) => (
  ['workspace-client-campaigns', workspaceId, 'conversations', clientId] as const
)
export const conversationCountsQueryKey = (workspaceId: string) => (
  ['workspace-client-campaigns', workspaceId, 'conversation-counts'] as const
)

export type ConversationFilter = 'all' | 'needs_reply' | 'waiting_on_host'

export const CONVERSATION_FILTERS: Array<{ id: ConversationFilter; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'needs_reply', label: 'Needs reply' },
  { id: 'waiting_on_host', label: 'Waiting on host' },
]

export const CONVERSATION_STATUS_LABELS: Record<CampaignConversationStatus, string> = {
  needs_reply: 'Needs reply',
  waiting_on_host: 'Waiting on host',
  closed: 'Closed',
  unresolved: 'Not classified',
}

export const SETTABLE_STATUSES: SettableCampaignConversationStatus[] = ['needs_reply', 'waiting_on_host', 'closed']

export function parseConversationFilter(value: string | null): ConversationFilter {
  return value === 'needs_reply' || value === 'waiting_on_host' ? value : 'all'
}

/*
 * Where quoted history starts. Matched per line, case-insensitively, and only
 * once something has been said above it: a reply that is nothing but a
 * forward keeps its text rather than previewing as blank.
 */
const QUOTE_START = [
  /^>/,
  /^On .{4,200}wrote:?$/i,
  /^Le .{4,200}a écrit\s?:?$/i,
  /^Am .{4,200}schrieb.{0,40}:?$/i,
  /^-{2,}\s*Original Message\s*-{2,}/i,
  /^-{2,}\s*Forwarded message\s*-{2,}/i,
  /^_{8,}$/,
  /^From:\s.+/i,
  /^Sent from my /i,
  /^Get Outlook for /i,
]

/** A conventional signature delimiter: "-- " alone on a line. */
const SIGNATURE_START = /^--\s?$/

/**
 * The new part of an email, for a one-line preview: quoted history, forwarded
 * headers and a delimited signature are dropped, whitespace is collapsed.
 * The full message is always kept in the thread itself.
 */
export function messagePreview(body: string, max = 180): string {
  const lines = (body || '').replace(/\r\n?/g, '\n').split('\n')
  const kept: string[] = []
  for (const raw of lines) {
    const line = raw.trim()
    const said = kept.some((value) => value !== '')
    if (said && (SIGNATURE_START.test(raw.trimEnd()) || QUOTE_START.some((pattern) => pattern.test(line)))) break
    if (!said && line.startsWith('>')) continue
    kept.push(line)
  }
  const text = kept.join(' ').replace(/\s+/g, ' ').trim()
  const fallback = text || (body || '').replace(/\s+/g, ' ').trim()
  return fallback.length > max ? `${fallback.slice(0, max - 1).trimEnd()}…` : fallback
}

export function latestMessage(conversation: CampaignConversation): CampaignConversationMessage | null {
  return conversation.messages[conversation.messages.length - 1] ?? null
}

/** The show when the address was pitched; otherwise whoever wrote. */
export function conversationTitle(conversation: CampaignConversation): string {
  const firstInbound = conversation.messages.find((message) => message.direction === 'inbound')
  return conversation.target?.podcast_name?.trim()
    || firstInbound?.from_name?.trim()
    || conversation.host_email
}

/** Who sent the newest message, in the words the row uses. */
export function latestSenderLabel(conversation: CampaignConversation): string {
  const latest = latestMessage(conversation)
  if (!latest) return ''
  if (latest.direction === 'outbound') return 'Our team'
  return latest.from_name?.trim() || conversation.target?.host_name?.trim() || 'Host'
}

/**
 * The conversations a view lists. Automatic-only conversations are left out
 * unless asked for, the same as the counts, so a chip never disagrees with
 * the list under it.
 */
export function visibleConversations(
  conversations: CampaignConversation[],
  filter: ConversationFilter,
  includeAutomatic: boolean,
): CampaignConversation[] {
  return conversations.filter((conversation) => (
    (includeAutomatic || !conversation.automatic)
    && (filter === 'all' || conversation.status === filter)
  ))
}

/** Mirrors the server's count rule, so the chips and the All clients column agree. */
export function countConversations(
  conversations: Array<Pick<CampaignConversation, 'status' | 'automatic'>>,
  includeAutomatic = false,
): CampaignConversationCounts {
  const counts: CampaignConversationCounts = { all: 0, needs_reply: 0, waiting_on_host: 0, closed: 0, unresolved: 0, automatic: 0 }
  for (const conversation of conversations) {
    if (conversation.automatic) counts.automatic += 1
    if (conversation.automatic && !includeAutomatic) continue
    counts.all += 1
    counts[conversation.status] += 1
  }
  return counts
}

/** A saved status applied to the list the screen already holds. */
export function withConversationStatus(
  conversations: CampaignConversation[],
  key: string,
  status: SettableCampaignConversationStatus,
): CampaignConversation[] {
  return conversations.map((conversation) => (
    conversation.key === key
      ? { ...conversation, status, status_source: 'operator', unresolved_reason: null }
      : conversation
  ))
}

export function withConversationDraft(
  conversations: CampaignConversation[],
  key: string,
  draft: { body: string; saved_at: string | null },
): CampaignConversation[] {
  return conversations.map((conversation) => (
    conversation.key === key ? { ...conversation, draft: draft.body ? draft : null } : conversation
  ))
}

/* ------------------------------------------------------------------------ */
/* Sending health                                                            */
/* ------------------------------------------------------------------------ */

/** Past this share of sent mail bouncing, a sending domain is at risk. */
export const BOUNCE_ALARM_RATE = 0.03
/** Below this many sends a rate is noise. */
export const BOUNCE_ALARM_MIN_SENT = 20

export type SendingIssueKind = 'provider_attention' | 'campaign_error' | 'provider_missing' | 'bounce_rate'

export interface SendingIssue {
  kind: SendingIssueKind
  label: string
}

export interface SendingHealth {
  /** The one operational rule: warning styling and Needs attention counts both read this. */
  needsAttention: boolean
  issues: SendingIssue[]
  sent: number
  bounced: number
  unsubscribed: number
  /** Null until something has been sent: a rate of nothing is not a zero. */
  bounceRate: number | null
  /** Pitches in the provider campaign waiting on the sending window. */
  queued: number
  /** Of those, already sending because the campaign was live when they were added. */
  sendingNow: number
}

export function sendingHealth(campaign: WorkspaceClientCampaign | null, providerLabel: string): SendingHealth {
  const analytics = campaign?.analytics
  const sent = analytics?.emails_sent_count ?? 0
  const bounced = analytics?.bounced_count ?? 0
  const issues: SendingIssue[] = []
  if (campaign?.status === 'attention') {
    issues.push({ kind: 'provider_attention', label: `${providerLabel} reports this campaign needs attention` })
  }
  if (campaign?.last_error) issues.push({ kind: 'campaign_error', label: campaign.last_error })
  if (campaign?.provider_missing) {
    issues.push({ kind: 'provider_missing', label: `This campaign is no longer in ${providerLabel}` })
  }
  if (sent >= BOUNCE_ALARM_MIN_SENT && bounced / sent > BOUNCE_ALARM_RATE) {
    issues.push({ kind: 'bounce_rate', label: `Bounce rate is above ${Math.round(BOUNCE_ALARM_RATE * 100)}%` })
  }
  return {
    needsAttention: issues.length > 0,
    issues,
    sent,
    bounced,
    unsubscribed: analytics?.unsubscribed_count ?? 0,
    bounceRate: sent > 0 ? bounced / sent : null,
    queued: campaign?.target_counts?.staged ?? 0,
    sendingNow: campaign?.target_counts?.staged_sending ?? 0,
  }
}

/** "4%", "0.4%", or a dash when there is nothing to divide. */
export function formatRate(rate: number | null): string {
  if (rate === null) return '—'
  const percent = rate * 100
  if (percent > 0 && percent < 1) return `${percent.toFixed(1)}%`
  return `${Math.round(percent)}%`
}

/**
 * Distinct people who replied over distinct people contacted. Repeat sends
 * are a different number (emails sent) and are never the denominator.
 */
export function contactReplyRate(campaign: WorkspaceClientCampaign | null): number | null {
  const contacted = campaign?.analytics?.contacted_count ?? 0
  const replied = campaign?.analytics?.reply_count_unique
  if (!campaign || contacted <= 0 || typeof replied !== 'number') return null
  return replied / contacted
}
