import { describe, expect, it } from 'vitest'
import { approvalShareMessage, approvalShareUrl, sharedShowIdsFrom } from '@/lib/approvalShare'

const base = {
  url: 'https://agency.example/client/jane-smith-a1b2c3d4e5',
  clientName: 'Jane Smith Co',
  contactPerson: 'Jane Smith',
  agencyName: 'Acme Media',
  podcastCount: 12,
  reviewedCount: 0,
}

describe('approvalShareMessage', () => {
  it('greets the contact, says how many shows and how to approve, and ends with the link', () => {
    const message = approvalShareMessage(base)
    expect(message.startsWith('Hi Jane,')).toBe(true)
    expect(message).toContain('Your podcast shortlist from Acme Media is ready: 12 shows picked for you.')
    expect(message).toContain('tap Interested')
    expect(message).toContain('No login needed')
    expect(message.trim().endsWith(base.url)).toBe(true)
    expect(message).not.toMatch(/—/u)
  })

  it('names only the new shows once the client has reviewed some', () => {
    expect(approvalShareMessage({ ...base, reviewedCount: 9 })).toContain('There are 3 new shows on your podcast shortlist from Acme Media.')
    expect(approvalShareMessage({ ...base, reviewedCount: 11 })).toContain('There is 1 new show')
  })

  it('falls back to the client name and leaves the agency out when unknown', () => {
    const message = approvalShareMessage({ ...base, contactPerson: null, agencyName: '', podcastCount: 0 })
    expect(message.startsWith('Hi Jane,')).toBe(true)
    expect(message).toContain('Your podcast shortlist is ready.')
  })

  it('names the shows when the link is for particular ones', () => {
    const one = approvalShareMessage({ ...base, showNames: ['The Clear Leader'] })
    expect(one).toContain('Here is a podcast Acme Media picked for you to look at:\n- The Clear Leader')
    expect(one).toContain("the show's audience, rating and why it fits you")
    expect(one.trim().endsWith(base.url)).toBe(true)

    const two = approvalShareMessage({ ...base, agencyName: null, showNames: ['The Clear Leader', 'Founder Signal'] })
    expect(two).toContain('Here are 2 podcasts for you to look at:\n- The Clear Leader\n- Founder Signal')
    expect(two).not.toMatch(/—/u)
  })
})

describe('approvalShareUrl', () => {
  it('adds the chosen show ids, once each, and leaves the whole-list link alone otherwise', () => {
    expect(approvalShareUrl(base.url)).toBe(base.url)
    expect(approvalShareUrl(base.url, ['a', 'b', 'a', ' '])).toBe(`${base.url}?shows=a%2Cb`)
    expect(approvalShareUrl('/client/jane?preview=1', ['a'])).toBe('/client/jane?preview=1&shows=a')
  })

  it('reads the ids back in order and caps how many a link can carry', () => {
    expect(sharedShowIdsFrom('b, a,,b')).toEqual(['b', 'a'])
    expect(sharedShowIdsFrom(null)).toEqual([])
    expect(sharedShowIdsFrom(Array.from({ length: 80 }, (_, i) => `id${i}`).join(','))).toHaveLength(50)
  })
})
