/**
 * Google's answer to Connect Gmail, lifted out of the address bar.
 *
 * Google returns the browser to /app/settings/gmail/callback with a one-time
 * code in the query string. Startup removes every `code` parameter before the
 * app renders (main.tsx), because for every other route a code belongs to
 * Supabase Auth, so the page that needs this one would never see it. This
 * takes it first, holds it in memory only, and cleans the address bar itself.
 *
 * Memory, not storage: the code is useless without the server's secret and is
 * spent within seconds, but it still has no business outliving the tab.
 */
export const GMAIL_OAUTH_CALLBACK_PATH = '/app/settings/gmail/callback'

export interface GmailOAuthCallback {
  code: string | null
  state: string | null
  /** Google's own error code, for example access_denied when consent was declined. */
  error: string | null
}

let pending: GmailOAuthCallback | null = null

/** Run once at startup, before anything else reads or scrubs the URL. */
export function captureGmailOAuthCallback(location: Location = window.location): void {
  if (location.pathname.replace(/\/+$/u, '') !== GMAIL_OAUTH_CALLBACK_PATH) return
  const params = new URLSearchParams(location.search)
  const value = (name: string) => {
    const found = params.get(name)?.trim()
    return found ? found.slice(0, 2048) : null
  }
  const callback = { code: value('code'), state: value('state'), error: value('error') }
  if (!callback.code && !callback.state && !callback.error) return
  pending = callback
  window.history.replaceState(window.history.state, document.title, GMAIL_OAUTH_CALLBACK_PATH)
}

/** The captured answer, once. A second call finds nothing. */
export function takeGmailOAuthCallback(): GmailOAuthCallback | null {
  const callback = pending
  pending = null
  return callback
}
