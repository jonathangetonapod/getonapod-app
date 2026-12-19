import { describe, expect, it } from 'vitest'
import { subdomainLabel } from '@/lib/customDomain'
import { ownDomainInstructions, ownDomainProblem, ownDomainRecordAdvice } from '@/lib/ownDomainAdvice'
import type { WorkspaceOwnDomainFinding } from '@/services/workspaceOwnDomain'

const expected = 'w0123456789abcdef0123.sites.getonapod.com'
const advise = (finding: WorkspaceOwnDomainFinding, found: string | null = null, hostname = 'podcasts.agency.com') =>
  ownDomainRecordAdvice({ finding, found, expected }, hostname)

describe('subdomainLabel', () => {
  it('is the part a DNS host wants in its Name field', () => {
    expect(subdomainLabel('podcasts.agency.com')).toBe('podcasts')
    expect(subdomainLabel('clients.podcasts.agency.com')).toBe('clients.podcasts')
    expect(subdomainLabel('podcasts.agency.co.uk')).toBe('podcasts')
    expect(subdomainLabel('agency.com')).toBe('agency.com')
    // A country suffix the list does not carry.
    expect(subdomainLabel('podcasts.agency.com.pe')).toBe('podcasts')
    // Not a country suffix: co.com is somebody's domain.
    expect(subdomainLabel('blog.co.com')).toBe('blog')
  })
})

describe('ownDomainProblem', () => {
  it('accepts a subdomain, however it was typed', () => {
    expect(ownDomainProblem('', 'getonapod.com')).toBeNull()
    expect(ownDomainProblem('podcasts.agency.com', 'getonapod.com')).toBeNull()
    expect(ownDomainProblem('https://Podcasts.Agency.com/portal', 'getonapod.com')).toBeNull()
    expect(ownDomainProblem('podcasts.agency.co.uk', 'getonapod.com')).toBeNull()
    expect(ownDomainProblem('podcasts.agency.com.pe', 'getonapod.com')).toBeNull()
    expect(ownDomainProblem('podcasts.xn--agncia-dya.com', 'getonapod.com')).toBeNull()
  })

  it('refuses the address a website is already on, and suggests a subdomain', () => {
    expect(ownDomainProblem('agency.com', 'getonapod.com')).toMatch(/Use a subdomain such as podcasts\.agency\.com/u)
    expect(ownDomainProblem('www.agency.com', 'getonapod.com')).toMatch(/Use a subdomain such as podcasts\.agency\.com/u)
    expect(ownDomainProblem('agency.co.uk', 'getonapod.com')).toMatch(/Use a subdomain such as podcasts\.agency\.co\.uk/u)
    // A country suffix the list does not carry is still read as one.
    expect(ownDomainProblem('agency.com.pe', 'getonapod.com')).toMatch(/Use a subdomain such as podcasts\.agency\.com\.pe/u)
  })

  it('reads www in front of a subdomain as a habit, not a website', () => {
    expect(ownDomainProblem('www.podcasts.agency.com', 'getonapod.com')).toBe('Leave off the www: use podcasts.agency.com.')
  })

  it('refuses our own address and anything that is not an address', () => {
    expect(ownDomainProblem('clients.getonapod.com', 'getonapod.com')).toMatch(/That is our address/u)
    expect(ownDomainProblem('podcasts', 'getonapod.com')).toMatch(/Enter an address like/u)
    expect(ownDomainProblem('pod casts.agency.com', 'getonapod.com')).toMatch(/Enter an address like/u)
    // What the server would refuse only after the request was sent.
    expect(ownDomainProblem(`${'a'.repeat(64)}.agency.com`, 'getonapod.com')).toMatch(/Enter an address like/u)
    expect(ownDomainProblem('10.0.0.1', 'getonapod.com')).toMatch(/Enter an address like/u)
    expect(ownDomainProblem('podcasts.agency.c0m', 'getonapod.com')).toMatch(/Enter an address like/u)
  })

  it('says what to type for an address with accents', () => {
    expect(ownDomainProblem('podcasts.agência.com', 'getonapod.com')).toMatch(/starts with xn--/u)
  })
})

describe('ownDomainInstructions', () => {
  it('writes the record out for somebody who has never seen this page', () => {
    const text = ownDomainInstructions('podcasts.agency.co.uk', expected)
    expect(text).toContain('Name: podcasts (if your DNS host wants the full name, use podcasts.agency.co.uk)')
    expect(text).toContain(`Value: ${expected}`)
    expect(text).not.toMatch(/!/u)
  })
})

describe('ownDomainRecordAdvice', () => {
  it('says a correct record on a failed address is not something waiting will mend', () => {
    const advice = ownDomainRecordAdvice({ finding: 'correct', found: expected, expected }, 'podcasts.agency.com', 'failed')
    expect(advice.tone).toBe('fix')
    expect(advice.detail).toMatch(/Remove this address and add it again/u)
  })

  it('says a correct record needs nothing more from the owner', () => {
    const advice = advise('correct', expected)
    expect(advice.tone).toBe('ok')
    expect(advice.detail).toMatch(/Nothing more to do at your DNS host/u)
  })

  it('tells a missing record apart from one saved under a doubled name', () => {
    expect(advise('not_found')).toMatchObject({ tone: 'wait', title: 'No record found for podcasts.agency.com yet.' })
    expect(advise('not_found').detail).toContain('most want only "podcasts"')
    const doubled = advise('doubled_name', 'podcasts.agency.com.agency.com')
    expect(doubled.tone).toBe('fix')
    expect(doubled.title).toBe('The record was saved as podcasts.agency.com.agency.com.')
    expect(doubled.detail).toContain('put only "podcasts" in the Name field')
  })

  it('names the value to change a wrong record to', () => {
    expect(advise('wrong_target', 'shops.example.com')).toEqual({
      tone: 'fix',
      title: 'Your record points at shops.example.com.',
      detail: `Edit the record and change its value to ${expected}.`,
    })
    expect(advise('shared_target', 'ssl.getonapod.com').detail).toContain(`change its value to ${expected}`)
    // Whose workspace it names is not the owner's business; what to set it to is.
    const other = advise('other_workspace', 'wfedcba98765432100000.sites.getonapod.com')
    expect(other.title).toBe('Your record points at a different workspace.')
    expect(other.title + other.detail).not.toContain('wfedcba')
    expect(other.detail).toContain(expected)
  })

  it('explains a proxied record and an address record', () => {
    expect(advise('proxied').detail).toMatch(/set Proxy status to DNS only/u)
    const address = advise('address_record', '23.227.38.74')
    expect(address.title).toBe('podcasts.agency.com has an address record pointing at 23.227.38.74, not the one shown below.')
    expect(address.detail).toContain(`create a CNAME record named "podcasts" with the value ${expected}`)
  })

  it('does not blame the owner when DNS could not be read', () => {
    expect(advise('unknown')).toMatchObject({ tone: 'wait', title: 'Your DNS record could not be read just now.' })
  })

  it('has no exclamation marks and never names another workspace', () => {
    const findings: WorkspaceOwnDomainFinding[] = [
      'correct', 'not_found', 'doubled_name', 'wrong_target', 'shared_target', 'other_workspace', 'proxied', 'address_record', 'unknown',
    ]
    for (const finding of findings) {
      const advice = advise(finding, 'x.example.com')
      expect(advice.title + advice.detail).not.toContain('!')
    }
  })
})
