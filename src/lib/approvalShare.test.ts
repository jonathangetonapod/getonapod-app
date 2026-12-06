import { describe, expect, it } from 'vitest'
import { approvalShareMessage } from '@/lib/approvalShare'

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
})
