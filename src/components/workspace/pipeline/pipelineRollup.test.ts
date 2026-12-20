import { describe, expect, it } from 'vitest'
import type { ClientPodcastSystemItem } from '@/services/clientPodcastSystem'
import {
  actionQueue,
  buildClientRollup,
  daysSince,
  funnelStages,
  isStale,
  kpiCounts,
  queueRanks,
  relativeDay,
  setupItems,
  stageItems,
  STALE_CLIENT_DAYS,
  type ClientRollup,
} from './pipelineRollup'

const BASE = '/app'

function client(name: string, overrides: Partial<ClientRollup['client']> = {}): ClientRollup['client'] {
  return {
    id: name.toLowerCase(),
    name,
    status: 'active',
    onboarding: { status: 'approved' },
    profile: { ready: true, completed_fields: 6, total_fields: 6 },
    last_activity_at: null,
    ...overrides,
  } as ClientRollup['client']
}

function item(clientName: string, id: string, overrides: Partial<ClientPodcastSystemItem> = {}): ClientPodcastSystemItem {
  return {
    id,
    client: { id: clientName.toLowerCase(), name: clientName },
    podcast: { name: `Show ${id}` },
    stage: 'awaiting_review',
    terminal: false,
    has_conflict: false,
    campaign: null,
    booking: null,
    ...overrides,
  } as ClientPodcastSystemItem
}

const rollupFor = (owner: ClientRollup['client'], items: ClientPodcastSystemItem[]) => buildClientRollup(owner, items, '2026-10-23', BASE)

describe('actionQueue', () => {
  const dallas = client('Dallas', { last_activity_at: '2026-10-01T00:00:00Z' })
  const items = [
    ...Array.from({ length: 352 }, (_value, index) => item('Dallas', `review-${index}`)),
    item('Dallas', 'reply-1', { stage: 'conversation' }),
    item('Dallas', 'reply-2', { stage: 'conversation' }),
    item('Dallas', 'reply-3', { stage: 'conversation' }),
    item('Dallas', 'booked', { stage: 'booked', booking: { prep_sent: false, recording_date: '2026-11-04' } as ClientPodcastSystemItem['booking'] }),
    item('Dallas', 'prepped', { stage: 'booked', booking: { prep_sent: true } as ClientPodcastSystemItem['booking'] }),
    item('Dallas', 'recorded', { stage: 'recorded', booking: { publish_date: null } as ClientPodcastSystemItem['booking'] }),
    item('Dallas', 'bad', { stage: 'outreach', has_conflict: true }),
    item('Dallas', 'ready', { stage: 'ready' }),
  ]

  it('leads with the blocker, then dated work, then undated work, and asks no one to reply', () => {
    const queue = actionQueue([rollupFor(dallas, items)])
    expect(queue.map((action) => [action.kind, action.verb])).toEqual([
      ['issue', 'Review 1 record'],
      // The only row with a day of its own.
      ['booked', 'Prep client'],
      ['recorded', 'Confirm publish date'],
      ['review', 'Review shows'],
    ])
    expect(queue.map((action) => action.reason)).toEqual([
      '1 record needs review before more outreach',
      'Records Nov 4',
      'Recorded · no release date',
      '352 podcasts to review',
    ])
    expect(queue[3].title).toBe("352 podcasts waiting on Dallas's review")
    // A review batch goes to the client's list, never to one podcast.
    expect(queue[3].target).toEqual({ kind: 'record', tab: 'shortlist', filter: 'not_reviewed' })
    // Host replies are not managed here, so they put nothing in the queue.
    expect(queue.some((action) => /repl/i.test(action.verb))).toBe(false)
    expect(queue.filter((action) => action.blocking).map((action) => action.kind)).toEqual(['issue'])
  })

  it('makes the Need attention count the queue length, and leaves paused clients out', () => {
    const paused = rollupFor(client('Pat', { status: 'paused' }), [item('Pat', 'p1', { stage: 'conversation' })])
    const rollups = [rollupFor(dallas, items), paused]
    const queue = actionQueue(rollups)
    expect(kpiCounts(rollups, queue).attention).toBe(queue.length)
    expect(queue.some((action) => action.client.name === 'Pat')).toBe(false)
  })

  it('asks for the first podcasts and a submitted intake, and nothing for a quiet client', () => {
    const fresh = rollupFor(client('Fresh', { onboarding: { status: 'submitted' } as ClientRollup['client']['onboarding'] }), [])
    expect(fresh.actions.map((action) => action.verb)).toEqual(['Review onboarding', 'Add podcasts'])
    // Podcast Finder with the client already chosen, so a show can only land on their list.
    expect(fresh.actions[1].target).toEqual({ kind: 'href', href: '/app/podcast-finder?client=fresh' })
    expect(rollupFor(client('Calm'), [item('Calm', 'x', { stage: 'outreach' })]).actions).toEqual([])
  })
})

describe('funnelStages', () => {
  it('links every count to that client\'s filtered list', () => {
    expect(funnelStages(rollupFor(client('Dallas'), []), BASE).map((stage) => stage.href)).toEqual([
      '/app/clients/dallas?tab=shortlist',
      '/app/clients/dallas?tab=shortlist&filter=not_reviewed',
      '/app/clients/dallas?tab=shortlist&filter=approved',
      '/app/client-campaigns/dallas',
      '/app/clients/dallas?tab=placements',
    ])
  })
})

describe('isStale', () => {
  const now = Date.parse('2026-10-20T12:00:00Z')
  const ago = (days: number) => new Date(now - days * 86_400_000).toISOString()

  it('goes stale only past the threshold, and only for an active client', () => {
    expect(isStale(rollupFor(client('A', { last_activity_at: ago(STALE_CLIENT_DAYS) }), []), now)).toBe(false)
    expect(isStale(rollupFor(client('B', { last_activity_at: ago(STALE_CLIENT_DAYS + 1) }), []), now)).toBe(true)
    expect(isStale(rollupFor(client('C', { status: 'churned', last_activity_at: ago(90) }), []), now)).toBe(false)
    expect(isStale(rollupFor(client('D'), []), now)).toBe(false)
    expect(daysSince(ago(80), now)).toBe(80)
  })
})

describe('setupItems', () => {
  const client = {
    name: 'Taylor',
    profile: { ready: false, completed_fields: 2, total_fields: 6 },
    onboarding: { status: 'approved' },
    dashboard_configured: true,
    portal: { enabled: false },
  } as ClientRollup['client']

  it('lists every gap with where it is fixed', () => {
    expect(setupItems(client, true, false).map(({ key, done, tab }) => ({ key, done, tab }))).toEqual([
      { key: 'profile', done: false, tab: 'profile' },
      { key: 'onboarding', done: true, tab: 'intake' },
      { key: 'dashboard', done: true, tab: 'sharing' },
      { key: 'portal', done: false, tab: 'sharing' },
    ])
  })

  it('counts onboarding as done for a client already underway without an intake', () => {
    const underway = { ...client, onboarding: null } as ClientRollup['client']
    expect(setupItems(underway, true, true).find((item) => item.key === 'onboarding')).toMatchObject({ done: true, detail: 'Done outside intake' })
    expect(setupItems(underway, true, false).find((item) => item.key === 'onboarding')).toMatchObject({ done: false, detail: 'Not started' })
  })

  it('leaves onboarding uncounted for someone who cannot see it', () => {
    expect(setupItems(client, false, false).find((item) => item.key === 'onboarding')?.done).toBeNull()
  })
})

describe('overdue placements', () => {
  const dallas = client('Dallas')
  const booking = (fields: Partial<NonNullable<ClientPodcastSystemItem['booking']>>) => fields as ClientPodcastSystemItem['booking']

  it('turns a recording date long past into an overdue close-out, prepped or not', () => {
    const rollup = rollupFor(dallas, [
      item('Dallas', 'aug', { stage: 'booked', booking: booking({ prep_sent: false, recording_date: '2026-08-13' }) }),
      item('Dallas', 'aug-prepped', { stage: 'booked', booking: booking({ prep_sent: true, recording_date: '2026-08-20' }) }),
      item('Dallas', 'soon', { stage: 'booked', booking: booking({ prep_sent: false, recording_date: '2026-10-30' }) }),
    ])
    const booked = rollup.actions.filter((action) => action.kind === 'booked')
    expect(booked.map((action) => [action.title, action.overdueDays ?? 0, action.verb])).toEqual([
      ['Show aug', 71, 'Update booking'],
      ['Show aug-prepped', 64, 'Update booking'],
      ['Show soon', 0, 'Prep client'],
    ])
    expect(booked[0].detail).toBe('71 days overdue. Recording was set for Aug 13, 2026. Mark it recorded, or reschedule.')
  })

  it('flags an episode past its go-live date without a link', () => {
    const rollup = rollupFor(dallas, [
      item('Dallas', 'live', { stage: 'recorded', booking: booking({ publish_date: '2026-08-04' }) }),
    ])
    expect(rollup.actions[0]).toMatchObject({ overdueDays: 80, verb: 'Add episode link' })
    expect(rollup.actions[0].detail).toMatch(/^80 days overdue\. Was due to go live Aug 4, 2026\./)
  })

  it('puts the longest overdue row first, since its date is the earliest', () => {
    const queue = actionQueue([rollupFor(dallas, [
      item('Dallas', 'soon', { stage: 'booked', booking: booking({ prep_sent: false, recording_date: '2026-10-30' }) }),
      item('Dallas', 'aug', { stage: 'booked', booking: booking({ prep_sent: false, recording_date: '2026-08-13' }) }),
    ])])
    expect(queue.map((action) => action.title)).toEqual(['Show aug', 'Show soon'])
    expect(queue[0].reason).toBe('71 days overdue · was set for Aug 13')
  })
})

describe('deadline order', () => {
  const booking = (fields: Partial<NonNullable<ClientPodcastSystemItem['booking']>>) => fields as ClientPodcastSystemItem['booking']
  const prep = (owner: string, id: string, recording: string | null) => item(owner, id, {
    stage: 'booked',
    booking: booking({ prep_sent: false, recording_date: recording }),
  })

  it('lists two unsent preps for one client earliest first, whatever order they arrive in', () => {
    const queue = actionQueue([rollupFor(client('Dallas'), [prep('Dallas', 'later', '2026-11-20'), prep('Dallas', 'sooner', '2026-10-24')])])
    expect(queue.map((action) => [action.title, action.due, action.reason, action.prep])).toEqual([
      ['Show sooner', '2026-10-24', 'Records tomorrow', true],
      ['Show later', '2026-11-20', 'Records Nov 20', true],
    ])
  })

  it('orders by the date across clients and kinds, with undated work after it', () => {
    // Quiet the longest, so the old client-first order would have led with Zed.
    const zed = client('Zed', { last_activity_at: '2026-01-01T00:00:00Z' })
    const amy = client('Amy', { last_activity_at: '2026-10-20T00:00:00Z' })
    const queue = actionQueue([
      rollupFor(zed, [prep('Zed', 'z-late', '2027-01-05'), item('Zed', 'z-review')]),
      rollupFor(amy, [
        prep('Amy', 'a-soon', '2026-10-23'),
        prep('Amy', 'a-undated', null),
        item('Amy', 'a-live', { stage: 'recorded', booking: booking({ publish_date: '2026-10-28' }) }),
      ]),
    ])
    expect(queue.map((action) => action.title)).toEqual([
      'Show a-soon',
      'Show a-live',
      'Show z-late',
      // No date: booked before review, then the client left longest.
      'Show a-undated',
      "1 podcast waiting on Zed's review",
    ])
    expect(queue[0].reason).toBe('Records today')
    // The year is said once it is not this one.
    expect(queue[2].reason).toBe('Records Jan 5, 2027')
    expect(queue[3].reason).toBe('Booked · no recording date')
  })

  it('keeps the same order on every pass, ties included', () => {
    const rollups = [
      rollupFor(client('Amy'), [prep('Amy', 'b', '2026-11-01'), prep('Amy', 'a', '2026-11-01')]),
      rollupFor(client('Bo'), [prep('Bo', 'c', '2026-11-01')]),
    ]
    const first = actionQueue(rollups).map((action) => action.id)
    expect(actionQueue([...rollups].reverse()).map((action) => action.id)).toEqual(first)
    expect(first).toEqual(['amy:booked:a', 'amy:booked:b', 'bo:booked:c'])
  })

  it('ranks each client by its first row in the queue', () => {
    const queue = actionQueue([
      rollupFor(client('Amy'), [prep('Amy', 'a', '2026-12-01')]),
      rollupFor(client('Bo'), [prep('Bo', 'b', '2026-11-01'), prep('Bo', 'b2', '2026-12-09')]),
    ])
    expect([...queueRanks(queue)]).toEqual([['bo', 0], ['amy', 1]])
  })

  it('says a day the way the queue does', () => {
    expect(relativeDay('2026-10-23', '2026-10-23')).toBe('Today')
    expect(relativeDay('2026-10-24T09:00:00Z', '2026-10-23')).toBe('Tomorrow')
    expect(relativeDay('2026-12-31', '2026-10-23')).toBe('Dec 31')
    expect(relativeDay('2027-01-01', '2026-12-31')).toBe('Tomorrow')
    expect(relativeDay(null, '2026-10-23')).toBe('No date')
  })
})

describe('stageItems', () => {
  it('returns exactly the records each funnel count counts', () => {
    const booking = (status: string) => ({ status }) as ClientPodcastSystemItem['booking']
    const rollup = rollupFor(client('Dallas'), [
      item('Dallas', 'r1'),
      item('Dallas', 'gone', { terminal: true }),
      item('Dallas', 'a1', { stage: 'approved' }),
      item('Dallas', 'a2', { stage: 'ready' }),
      item('Dallas', 'o1', { stage: 'outreach' }),
      item('Dallas', 'c1', { stage: 'conversation' }),
      item('Dallas', 'b1', { stage: 'booked', booking: booking('booked') }),
      item('Dallas', 'x1', { stage: 'booked', terminal: true, booking: booking('cancelled') }),
      item('Dallas', 'p1', { stage: 'published', terminal: true, booking: booking('published') }),
    ])
    for (const stage of funnelStages(rollup, BASE)) {
      expect([stage.key, stageItems(rollup, stage.key).length]).toEqual([stage.key, stage.count])
    }
    expect(stageItems(rollup, 'placements').map((entry) => entry.id)).toEqual(['b1', 'p1'])
    expect(stageItems(rollup, 'review').map((entry) => entry.id)).toEqual(['r1'])
  })
})

describe('setupItems host brief', () => {
  it('counts the host brief as the client page does: required sections approved', () => {
    const owner = {
      name: 'Dallas',
      profile: { ready: true, completed_fields: 6, total_fields: 6, brief: { approved_required: 1, total_required: 4, ready: false } },
      onboarding: { status: 'approved' },
      dashboard_configured: true,
      portal: { enabled: true },
    } as unknown as ClientRollup['client']
    expect(setupItems(owner, true, false)[0]).toMatchObject({ key: 'profile', done: false, detail: '1 of 4 required' })
  })
})

