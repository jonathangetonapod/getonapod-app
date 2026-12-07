import { clientWantsKind, normalizeEpisodeUrl, placementEventKey, workspaceReplyTo } from './clientNotify.ts'

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message)
}

Deno.test('every milestone email is on when the client has set nothing', () => {
  for (const preferences of [{}, null, undefined, [], 'on']) {
    assert(clientWantsKind(preferences, 'shortlist_ready'), `default on for ${JSON.stringify(preferences)}`)
    assert(clientWantsKind(preferences, 'episode_published'), `default on for ${JSON.stringify(preferences)}`)
  }
})

Deno.test('a kind the client turned off is not sent, and the others still are', () => {
  const preferences = { booking_confirmed: false, shortlist_ready: true }
  assert(!clientWantsKind(preferences, 'booking_confirmed'), 'booking_confirmed must be off')
  assert(clientWantsKind(preferences, 'shortlist_ready'), 'shortlist_ready stays on')
  assert(clientWantsKind(preferences, 'episode_published'), 'episode_published stays on')
})

Deno.test('a placement undone and rebooked another day is announced again, but not twice in a day', () => {
  const first = placementEventKey('b1', 'booked', new Date('2026-12-04T17:05:00Z'))
  assert(first === placementEventKey('b1', 'booked', new Date('2026-12-04T17:30:00Z')), 'same day is one email')
  assert(first !== placementEventKey('b1', 'booked', new Date('2026-12-09T09:00:00Z')), 'a later day is new')
  assert(first !== placementEventKey('b1', 'published', new Date('2026-12-04T17:05:00Z')), 'stages are separate')
  assert(first !== placementEventKey('b2', 'booked', new Date('2026-12-04T17:05:00Z')), 'placements are separate')
})

Deno.test('an episode link gains a missing scheme, and anything else is refused', () => {
  for (const [input, expected] of [
    ['https://open.spotify.com/episode/1?si=a', 'https://open.spotify.com/episode/1?si=a'],
    ['spotify.com/x', 'https://spotify.com/x'],
    [' http://example.com/a ', 'http://example.com/a'],
    ['example.com:8443/a', 'https://example.com:8443/a'],
    ['soon', null],
    ['not yet. soon', null],
    ['javascript:alert(1)', null],
    ['ftp://example.com/a', null],
    ['host@example.com', null],
    ['', null],
  ] as const) {
    const actual = normalizeEpisodeUrl(input)
    assert(actual === expected, `${input} gave ${actual}`)
  }
})

function replyToAdmin(contact: string | null, owner: string | null, contactError: unknown = null) {
  const filters: Record<string, unknown> = {}
  const admin = {
    from(table: string) {
      const query = {
        select: () => query,
        eq: (column: string, value: unknown) => {
          filters[`${table}.${column}`] = value
          return query
        },
        order: () => query,
        limit: () => query,
        maybeSingle: () => Promise.resolve(table === 'workspaces'
          ? { data: contactError ? null : { client_contact_email: contact }, error: contactError }
          : { data: owner ? { email_normalized: owner } : null, error: null }),
      }
      return query
    },
  }
  return { admin, filters }
}

Deno.test('replies go to the contact address, then the active owner, then nowhere of ours', async () => {
  assert(await workspaceReplyTo(replyToAdmin('hi@a.test', 'o@a.test').admin, 'w') === 'hi@a.test', 'contact wins')
  const { admin, filters } = replyToAdmin(null, 'o@a.test')
  assert(await workspaceReplyTo(admin, 'w') === 'o@a.test', 'owner is the fallback')
  assert(filters['workspace_memberships.workspace_id'] === 'w', 'owner of this workspace')
  assert(filters['workspace_memberships.role'] === 'owner' && filters['workspace_memberships.status'] === 'active', 'active owner only')
  assert(await workspaceReplyTo(replyToAdmin('', null).admin, 'w') === null, 'neither leaves it off')
  assert(await workspaceReplyTo(replyToAdmin(null, 'o@a.test', { code: 'x' }).admin, 'w') === null, 'unknown is not unset')
})
