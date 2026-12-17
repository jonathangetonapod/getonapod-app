import { describe, expect, it } from 'vitest'
import {
  contactReplyRate,
  countConversations,
  formatRate,
  messagePreview,
  parseConversationFilter,
  sendingHealth,
  visibleConversations,
  withConversationStatus,
} from '@/lib/campaignConversations'
import type { CampaignConversation, WorkspaceClientCampaign } from '@/services/workspaceCampaigns'

function conversation(key: string, status: CampaignConversation['status'], automatic = false): CampaignConversation {
  return {
    key,
    provider_campaign_id: '42',
    host_email: `${key}@show.fm`,
    target: null,
    messages: [],
    status,
    status_source: 'derived',
    unresolved_reason: null,
    automatic,
    interested: null,
    draft: null,
  }
}

function campaign(overrides: Partial<WorkspaceClientCampaign> = {}): WorkspaceClientCampaign {
  return {
    status: 'active',
    last_error: null,
    analytics: {
      emails_sent_count: 452, contacted_count: 212, open_count_unique: 0, reply_count_unique: 31,
      bounced_count: 16, unsubscribed_count: 4, total_interested: 0, total_meeting_booked: 0,
      total_opportunities: 11, total_opportunity_value: 0,
    },
    target_counts: { total: 0, needs_contact: 0, needs_pitch: 0, ready: 0, in_outreach: 0, replied: 0, failed: 0, staged: 214, staged_sending: 0 },
    ...overrides,
  } as WorkspaceClientCampaign
}

describe('messagePreview', () => {
  it('keeps the new text and drops quoted history and the signature', () => {
    const body = [
      'Could you send two episode ideas?',
      '',
      '-- ',
      'Pat Host',
      'The Leadership Edit',
      '',
      'On Mon, Dec 15, 2026 at 9:00 AM Team <team@agency.com> wrote:',
      '> Hi Pat, would Margaret be a fit?',
    ].join('\n')
    expect(messagePreview(body)).toBe('Could you send two episode ideas?')
  })

  it('stops at an Outlook header block and a mobile footer', () => {
    expect(messagePreview('Monday works.\nSent from my iPhone')).toBe('Monday works.')
    expect(messagePreview('Yes please.\n\nFrom: Team <team@agency.com>\nSent: Monday')).toBe('Yes please.')
  })

  it('skips a quote at the top rather than previewing it', () => {
    expect(messagePreview('> earlier text\nThanks, booked.')).toBe('Thanks, booked.')
  })

  it('falls back to the whole body when everything is quoted, and truncates', () => {
    expect(messagePreview('> only quoted')).toBe('> only quoted')
    expect(messagePreview('a'.repeat(300), 20)).toHaveLength(20)
  })
})

describe('conversation filters and counts', () => {
  const list = [
    conversation('a', 'needs_reply'),
    conversation('b', 'waiting_on_host'),
    conversation('c', 'waiting_on_host', true),
    conversation('d', 'unresolved'),
    conversation('e', 'closed'),
  ]

  it('counts what each chip lists, leaving automatic replies out by default', () => {
    const counts = countConversations(list)
    expect(counts).toEqual({ all: 4, needs_reply: 1, waiting_on_host: 1, closed: 1, unresolved: 1, automatic: 1 })
    expect(visibleConversations(list, 'waiting_on_host', false).map((c) => c.key)).toEqual(['b'])
    expect(visibleConversations(list, 'all', false)).toHaveLength(counts.all)
    expect(visibleConversations(list, 'waiting_on_host', true).map((c) => c.key)).toEqual(['b', 'c'])
  })

  it('moves a conversation between filters when its status is saved', () => {
    const next = withConversationStatus(list, 'a', 'waiting_on_host')
    expect(countConversations(next).needs_reply).toBe(0)
    expect(countConversations(next).waiting_on_host).toBe(2)
    expect(next.find((c) => c.key === 'a')?.status_source).toBe('operator')
  })

  it('reads an unknown filter in the address as All', () => {
    expect(parseConversationFilter('closed')).toBe('all')
    expect(parseConversationFilter('needs_reply')).toBe('needs_reply')
  })
})

describe('sendingHealth', () => {
  it('flags a bounce rate over 3% and uses the same flag for attention', () => {
    const health = sendingHealth(campaign(), 'Email Bison')
    expect(health.bounceRate).toBeCloseTo(16 / 452)
    expect(health.issues.map((issue) => issue.kind)).toEqual(['bounce_rate'])
    expect(health.needsAttention).toBe(true)
    expect(health.queued).toBe(214)
  })

  it('does not alarm on a handful of sends, and treats nothing sent as no rate', () => {
    const few = campaign({ analytics: { ...campaign().analytics, emails_sent_count: 10, bounced_count: 2 } })
    expect(sendingHealth(few, 'Email Bison').needsAttention).toBe(false)
    expect(sendingHealth(null, 'Email Bison').bounceRate).toBeNull()
    expect(formatRate(null)).toBe('—')
  })

  it('raises provider errors and a deleted campaign', () => {
    const broken = campaign({ status: 'attention', last_error: 'Sender disconnected', provider_missing: true, analytics: { ...campaign().analytics, bounced_count: 0 } })
    expect(sendingHealth(broken, 'Email Bison').issues.map((issue) => issue.kind))
      .toEqual(['provider_attention', 'campaign_error', 'provider_missing'])
  })
})

describe('contactReplyRate', () => {
  it('divides distinct repliers by distinct people contacted, never by emails sent', () => {
    expect(contactReplyRate(campaign())).toBeCloseTo(31 / 212)
    expect(formatRate(contactReplyRate(campaign()))).toBe('15%')
    expect(contactReplyRate(campaign({ analytics: { ...campaign().analytics, contacted_count: 0 } }))).toBeNull()
  })
})
