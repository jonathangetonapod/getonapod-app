import { clientWantsKind } from './clientNotify.ts'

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
