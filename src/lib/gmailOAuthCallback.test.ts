import { afterEach, describe, expect, it } from 'vitest'

import { captureGmailOAuthCallback, takeGmailOAuthCallback } from './gmailOAuthCallback'

const visit = (path: string) => window.history.replaceState(null, '', path)

describe('gmailOAuthCallback', () => {
  afterEach(() => {
    takeGmailOAuthCallback()
    visit('/')
  })

  it('takes Google\'s code out of the address bar and hands it over once', () => {
    visit('/app/settings/gmail/callback?code=4%2Fabc&state=the-state&scope=openid')
    captureGmailOAuthCallback()
    expect(window.location.pathname).toBe('/app/settings/gmail/callback')
    expect(window.location.search).toBe('')
    expect(takeGmailOAuthCallback()).toEqual({ code: '4/abc', state: 'the-state', error: null })
    expect(takeGmailOAuthCallback()).toBeNull()
  })

  it('keeps a declined consent as an error', () => {
    visit('/app/settings/gmail/callback?error=access_denied&state=the-state')
    captureGmailOAuthCallback()
    expect(takeGmailOAuthCallback()).toEqual({ code: null, state: 'the-state', error: 'access_denied' })
  })

  it('leaves every other route alone, so an invite code still reaches Supabase', () => {
    visit('/accept-invite?code=supabase-code')
    captureGmailOAuthCallback()
    expect(window.location.search).toBe('?code=supabase-code')
    expect(takeGmailOAuthCallback()).toBeNull()
  })

  it('captures nothing from a bare visit to the callback', () => {
    visit('/app/settings/gmail/callback')
    captureGmailOAuthCallback()
    expect(takeGmailOAuthCallback()).toBeNull()
  })
})
