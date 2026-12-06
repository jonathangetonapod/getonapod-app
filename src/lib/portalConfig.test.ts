import { describe, expect, it } from 'vitest'

import { resolveTeamContact, stageTimingLine, type PortalTeamContact } from '@/lib/portalConfig'

const global: PortalTeamContact = { name: 'Jordan Lee', email: 'team@example.com' }
const own: PortalTeamContact = { name: 'Sam Rivera', email: 'sam@example.com', bookingUrl: 'https://cal.example.com/sam' }

describe('team contact', () => {
  it('uses the client override when there is one', () => {
    expect(resolveTeamContact('client-1', { 'client-1': own }, global)).toBe(own)
  })

  it('falls back to the global contact when the client has no override', () => {
    expect(resolveTeamContact('client-2', { 'client-1': own }, global)).toBe(global)
    expect(resolveTeamContact(null, { 'client-1': own }, global)).toBe(global)
  })

  it('ignores an incomplete contact and returns nothing when none is set', () => {
    expect(resolveTeamContact('client-1', { 'client-1': { name: 'No Email', email: ' ' } }, global)).toBe(global)
    expect(resolveTeamContact('client-1', {}, null)).toBeNull()
  })
})

describe('stage timing line', () => {
  it('names the step the client is waiting on', () => {
    expect(stageTimingLine(3, { host_reply_to_booked: '2 to 3 weeks' })).toBe('Host reply to booked usually takes 2 to 3 weeks.')
  })

  it('is hidden when the value is missing or blank, never a placeholder', () => {
    expect(stageTimingLine(3, {})).toBeNull()
    expect(stageTimingLine(3, { host_reply_to_booked: '  ' })).toBeNull()
    expect(stageTimingLine(3)).toBeNull()
  })

  it('has nothing to say before the road starts or once an episode is live', () => {
    expect(stageTimingLine(-1, { shortlist_to_pitch: '1 week' })).toBeNull()
    expect(stageTimingLine(5, { booked_to_live: '4 weeks' })).toBeNull()
  })
})
