import { describe, expect, it } from 'vitest'
import type { WorkspaceMailboxAccount } from '@/services/workspaceCampaigns'
import {
  connectionLabel,
  effectiveStatus,
  formatRelativeTime,
  groupMailboxes,
  inClientScope,
  mailboxOverview,
  matchesFilter,
  matchesSearch,
  pageGroups,
  paginate,
  sendDataPoints,
  sentText,
  shownHealth,
  sortMailboxes,
  statusLabel,
  timeZoneShortName,
  warmupState,
} from './mailboxView'

const week = (sent: number[]) => sent.map((count, index) => ({ date: `2026-10-${String(index + 10).padStart(2, '0')}`, sent: count }))

function mailbox(overrides: Partial<WorkspaceMailboxAccount> = {}): WorkspaceMailboxAccount {
  return {
    email: 'a@example.com',
    first_name: null,
    last_name: null,
    status: 1,
    status_message: null,
    warmup_status: 1,
    daily_limit: 15,
    sent_today: 3,
    send_history: week([2, 4, 0, 1, 3, 5, 3]),
    warmup_emails: 70,
    warmup_limit: 10,
    health_score: 100,
    tags: [{ id: 't1', label: 'Batch A', description: null }],
    campaigns: [],
    ...overrides,
  }
}

describe('effectiveStatus', () => {
  it('never calls a mailbox with a sending error healthy, whatever its score says', () => {
    expect(effectiveStatus(mailbox({ status: -3, health_score: 100, status_message: '550-5.4.5 Daily user sending limit exceeded' }))).toBe('error')
    expect(effectiveStatus(mailbox({ status: -2, health_score: 100 }))).toBe('error')
  })

  it('treats a connection error or an expired token as disconnected', () => {
    expect(effectiveStatus(mailbox({ status: -1 }))).toBe('disconnected')
    expect(effectiveStatus(mailbox({ status: -3, status_message: "Can't create new access token" }))).toBe('disconnected')
  })

  it('keeps paused and maintenance apart from errors', () => {
    expect(effectiveStatus(mailbox({ status: 2 }))).toBe('paused')
    expect(statusLabel(mailbox({ status: 2 }))).toBe('Paused')
    expect(statusLabel(mailbox({ status: 3 }))).toBe('Maintenance')
  })

  it('calls an active mailbox with warmup on and no outreach sends warming', () => {
    expect(effectiveStatus(mailbox({ send_history: week([0, 0, 0, 0, 0, 0, 0]) }))).toBe('warming')
    expect(effectiveStatus(mailbox())).toBe('healthy')
    expect(effectiveStatus(mailbox({ warmup_status: 0, send_history: week([0, 0, 0, 0, 0, 0, 0]) }))).toBe('healthy')
  })

  it('does not guess warming when the send history failed to load', () => {
    expect(effectiveStatus(mailbox({ send_history: [] }))).toBe('healthy')
  })
})

describe('filters and search', () => {
  const broken = mailbox({ email: 'broken@x.com', status: -3 })
  const assigned = mailbox({
    email: 'sender@x.com',
    tags: [{ id: 't2', label: 'Solar Q3', description: null }],
    campaigns: [{ campaign_id: 'c', campaign_name: 'C', campaign_status: 'active', client_id: 'k', client_name: 'Dallas Fontaine' }],
  })

  it('needs attention means cannot send', () => {
    expect(matchesFilter(broken, 'attention')).toBe(true)
    expect(matchesFilter(mailbox({ status: 2 }), 'attention')).toBe(false)
    expect(matchesFilter(assigned, 'attention')).toBe(false)
  })

  it('no client means no campaign link', () => {
    expect(matchesFilter(broken, 'unassigned')).toBe(true)
    expect(matchesFilter(assigned, 'unassigned')).toBe(false)
  })

  it('matches email, batch tag and client name', () => {
    expect(matchesSearch(assigned, 'sender@')).toBe(true)
    expect(matchesSearch(assigned, 'solar q3')).toBe(true)
    expect(matchesSearch(assigned, 'fontaine')).toBe(true)
    expect(matchesSearch(assigned, 'nobody')).toBe(false)
  })
})

describe('sortMailboxes', () => {
  it('puts errors first, then disconnected, warming, healthy', () => {
    const sorted = sortMailboxes([
      mailbox({ email: 'healthy@x.com' }),
      mailbox({ email: 'warming@x.com', send_history: week([0, 0, 0, 0, 0, 0, 0]) }),
      mailbox({ email: 'gone@x.com', status: -1 }),
      mailbox({ email: 'error@x.com', status: -3 }),
    ], { key: 'status', direction: 'asc' })
    expect(sorted.map((account) => account.email)).toEqual(['error@x.com', 'gone@x.com', 'warming@x.com', 'healthy@x.com'])
  })

  it('sorts by email in either direction', () => {
    const rows = [mailbox({ email: 'b@x.com' }), mailbox({ email: 'a@x.com' }), mailbox({ email: 'c@x.com' })]
    expect(sortMailboxes(rows, { key: 'email', direction: 'asc' }).map((account) => account.email)).toEqual(['a@x.com', 'b@x.com', 'c@x.com'])
    expect(sortMailboxes(rows, { key: 'email', direction: 'desc' }).map((account) => account.email)).toEqual(['c@x.com', 'b@x.com', 'a@x.com'])
  })

  it('never ranks a mailbox that cannot send by its warmup score, in either direction', () => {
    const rows = [
      mailbox({ email: 'broken@x.com', status: -3, health_score: 100 }),
      mailbox({ email: 'weak@x.com', health_score: 70 }),
      mailbox({ email: 'strong@x.com', health_score: 98 }),
      mailbox({ email: 'unscored@x.com', health_score: null }),
    ]
    expect(sortMailboxes(rows, { key: 'health', direction: 'desc' }).map((account) => account.email))
      .toEqual(['strong@x.com', 'weak@x.com', 'broken@x.com', 'unscored@x.com'])
    expect(sortMailboxes(rows, { key: 'health', direction: 'asc' }).map((account) => account.email))
      .toEqual(['weak@x.com', 'strong@x.com', 'broken@x.com', 'unscored@x.com'])
  })

  it('sorts by sent today descending and keeps unassigned last by client', () => {
    const rows = [mailbox({ email: 'a@x.com', sent_today: 1 }), mailbox({ email: 'b@x.com', sent_today: 9 })]
    expect(sortMailboxes(rows, { key: 'sent', direction: 'desc' })[0].email).toBe('b@x.com')
    const withClient = mailbox({
      email: 'z@x.com',
      campaigns: [{ campaign_id: 'c', campaign_name: 'C', campaign_status: 'active', client_id: 'k', client_name: 'Acme' }],
    })
    expect(sortMailboxes([...rows, withClient], { key: 'client', direction: 'asc' })[0].email).toBe('z@x.com')
    expect(sortMailboxes([...rows, withClient], { key: 'client', direction: 'desc' })[0].email).toBe('z@x.com')
  })
})

describe('groupMailboxes', () => {
  it('groups by humanized error, biggest first, with the clean ones last', () => {
    const groups = groupMailboxes([
      mailbox({ email: '1@x.com' }),
      mailbox({ email: '2@x.com', status: -3, status_message: '550-5.4.5 Daily user sending limit exceeded' }),
      mailbox({ email: '3@x.com', status: -1, status_message: "Can't create new access token" }),
      mailbox({ email: '4@x.com', status: -3, status_message: '550 5.4.5 Daily user sending limit exceeded' }),
    ], 'error')
    expect(groups.map((group) => [group.label, group.accounts.length])).toEqual([
      ['Gmail daily limit', 2],
      ['Reconnect needed', 1],
      ['No errors', 1],
    ])
  })

  it('groups by batch tag and by client', () => {
    expect(groupMailboxes([mailbox(), mailbox({ tags: [] })], 'batch').map((group) => group.label)).toEqual(['Batch A', 'No batch tag'])
    expect(groupMailboxes([mailbox()], 'client').map((group) => group.label)).toEqual(['Unassigned'])
  })
})

describe('helpers', () => {
  it('states sends as X of Y, and never "No data of Y"', () => {
    expect(sentText(mailbox({ sent_today: 3, daily_limit: 20 }))).toBe('3 of 20')
    expect(sentText(mailbox({ sent_today: null, daily_limit: 20 }))).toBe('No data, limit 20')
    expect(sentText(mailbox({ sent_today: null, daily_limit: null }))).toBe('No data')
  })

  it('counts only days with sends as sparkline data', () => {
    expect(sendDataPoints(mailbox({ send_history: week([0, 0, 0, 0, 0, 0, 0]) }))).toBe(0)
    expect(sendDataPoints(mailbox())).toBe(6)
  })

  it('clamps the page into range', () => {
    expect(paginate([1, 2, 3, 4, 5], 9, 2)).toEqual({ items: [5], page: 3, pageCount: 3 })
    expect(paginate([], 1, 50)).toEqual({ items: [], page: 1, pageCount: 1 })
  })

  it('formats sync time relative to now', () => {
    const now = Date.parse('2026-10-23T12:00:00Z')
    expect(formatRelativeTime('2026-10-23T11:48:00Z', now)).toBe('12 min ago')
    expect(formatRelativeTime('2026-10-23T11:59:40Z', now)).toBe('just now')
    expect(formatRelativeTime('2026-10-23T09:00:00Z', now)).toBe('3 hr ago')
    expect(formatRelativeTime('not a date', now)).toBeNull()
  })
})

describe('mailboxOverview', () => {
  const client = (id: string) => ({ campaign_id: `c-${id}`, campaign_name: 'C', campaign_status: 'active', client_id: id, client_name: id })
  const blocked = (email: string, extra: Partial<WorkspaceMailboxAccount> = {}) => mailbox({ email, status: -1, status_message: 'Not connected', sent_today: null, ...extra })

  it('counts a mailbox that is both blocked and unassigned once', () => {
    const overview = mailboxOverview([
      blocked('a@example.com'),
      blocked('b@example.com', { campaigns: [client('one')] }),
      mailbox({ email: 'c@example.com', campaigns: [client('one'), client('two')] }),
      mailbox({ email: 'd@example.com' }),
    ])
    expect(overview.total).toBe(4)
    expect(overview.connected).toBe(2)
    expect(overview.blockedIds).toEqual(['a@example.com', 'b@example.com'])
    expect(overview.blockedUnassigned).toBe(1)
    expect(overview.unassigned).toBe(2)
  })

  it('leaves blocked and paused mailboxes out of capacity and out of sends', () => {
    const overview = mailboxOverview([
      blocked('a@example.com', { sent_today: 9, daily_limit: 50 }),
      mailbox({ email: 'b@example.com', status: 2, sent_today: 4, daily_limit: 50 }),
      mailbox({ email: 'c@example.com', sent_today: 5, daily_limit: 20 }),
    ])
    expect(overview.capacity).toBe(20)
    expect(overview.sentToday).toBe(5)
    expect(overview.percent).toBe(25)
  })

  it('reports no total and no percentage when nothing was reported, and a real zero when it was', () => {
    const silent = mailboxOverview([mailbox({ sent_today: null }), mailbox({ email: 'b@example.com', sent_today: null })])
    expect(silent.sentToday).toBeNull()
    expect(silent.percent).toBeNull()
    expect(silent.partial).toBe(false)

    const zero = mailboxOverview([mailbox({ sent_today: 0 })])
    expect(zero.sentToday).toBe(0)
    expect(zero.percent).toBe(0)
  })

  it('treats a partly reported total as a floor, rounding the percentage down', () => {
    const overview = mailboxOverview([
      mailbox({ sent_today: 2, daily_limit: 3 }),
      mailbox({ email: 'b@example.com', sent_today: null, daily_limit: 3 }),
    ])
    expect(overview.partial).toBe(true)
    expect(overview.reporting).toBe(1)
    expect(overview.percent).toBe(33)
  })

  it('has no percentage without a limit to measure against', () => {
    const overview = mailboxOverview([mailbox({ sent_today: 4, daily_limit: null })])
    expect(overview.percent).toBeNull()
    expect(overview.limitUnknown).toBe(1)
  })

  it('never adds warmup mail to sends', () => {
    expect(mailboxOverview([mailbox({ sent_today: 1, warmup_emails: 500 })]).sentToday).toBe(1)
  })
})

describe('warmup, health and scope', () => {
  it('tells off, not reported, running without a count and a reported zero apart', () => {
    expect(warmupState(mailbox({ warmup_status: 0 }))).toEqual({ kind: 'off' })
    expect(warmupState(mailbox({ warmup_status: null }))).toEqual({ kind: 'unknown' })
    expect(warmupState(mailbox({ warmup_emails: null }))).toEqual({ kind: 'on', sent: null })
    expect(warmupState(mailbox({ warmup_emails: 0 }))).toEqual({ kind: 'on', sent: 0 })
    expect(warmupState(mailbox({ status: -1 }))).toEqual({ kind: 'off' })
  })

  it('shows no health for a mailbox that cannot send, and keeps a real zero', () => {
    expect(shownHealth(mailbox({ status: -1, health_score: 100 }))).toBeNull()
    expect(shownHealth(mailbox({ health_score: null }))).toBeNull()
    expect(shownHealth(mailbox({ health_score: 0 }))).toBe(0)
  })

  it('names a blocked mailbox by what is wrong, in a few words', () => {
    expect(connectionLabel(mailbox({ status: -1, status_message: 'Email Bison reports this mailbox as Not connected' }))).toBe('Disconnected')
    expect(connectionLabel(mailbox({ status: -3, status_message: '550 5.4.5 Daily user sending limit exceeded' }))).toBe('Gmail daily limit')
    expect(connectionLabel(mailbox({ status: 2 }))).toBe('Paused')
    expect(connectionLabel(mailbox())).toBe('Connected')
  })

  it('scopes to a client whatever the casing of its id, and to everything with none', () => {
    const account = mailbox({ campaigns: [{ campaign_id: 'c', campaign_name: 'C', campaign_status: 'active', client_id: 'ABC', client_name: 'A' }] })
    expect(inClientScope(account, 'abc')).toBe(true)
    expect(inClientScope(account, 'other')).toBe(false)
    expect(inClientScope(mailbox(), null)).toBe(true)
    expect(inClientScope(mailbox(), 'abc')).toBe(false)
  })

  it('names the reset zone, or nothing when there is none', () => {
    expect(timeZoneShortName('America/New_York')).toBe('ET')
    expect(timeZoneShortName(undefined)).toBeNull()
    expect(timeZoneShortName('Not/AZone')).toBeNull()
  })
})

describe('pageGroups', () => {
  it('groups before slicing, so a page can end inside a group and says how much of it is shown', () => {
    const list = Array.from({ length: 7 }, (_, index) => mailbox({
      email: `m${index}@example.com`,
      tags: [{ id: 't', label: index < 4 ? 'Batch A' : 'Batch B', description: null }],
    }))
    const groups = groupMailboxes(list, 'batch')
    const first = pageGroups(groups, 1, 5)
    expect(first.map((slice) => [slice.label, slice.accounts.length, slice.total])).toEqual([['Batch A', 4, 4], ['Batch B', 1, 3]])
    const second = pageGroups(groups, 2, 5)
    expect(second.map((slice) => [slice.label, slice.accounts.length, slice.total])).toEqual([['Batch B', 2, 3]])
    const ids = [...first, ...second].flatMap((slice) => slice.accounts.map((account) => account.email))
    expect(new Set(ids).size).toBe(7)
  })
})
