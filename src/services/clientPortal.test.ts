import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  completePortalPasswordReset,
  getClientBookings,
  getPortalExperience,
  loginWithPassword,
  logout,
  requestPortalPasswordReset,
  sessionStorage,
  setPortalEmailPreferences,
  setPortalNotifications,
  validateSession,
} from '@/services/clientPortal'
import { supabase } from '@/lib/supabase'

vi.mock('@/lib/supabase', () => ({
  supabase: { functions: { invoke: vi.fn() } },
}))

const mockedInvoke = vi.mocked(supabase.functions.invoke)

const branding = {
  name: 'Acme Audio',
  logo_url: 'https://example.supabase.co/storage/v1/object/public/workspace-logos/w/logo.png',
  primary_color: '#112233',
  accent_color: '#445566',
}

describe('clientPortal branding', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('returns workspace branding and dashboard slug from login', async () => {
    mockedInvoke.mockResolvedValue({
      data: {
        session_token: 'token',
        expires_at: '2026-07-27T00:00:00.000Z',
        client: { id: 'client-1', name: 'Taylor', email: 't@example.com', photo_url: null, dashboard_slug: 'taylor-ab12cd34ef' },
        branding,
      },
      error: null,
    } as never)

    const result = await loginWithPassword('t@example.com', 'password-123456')

    expect(mockedInvoke).toHaveBeenCalledWith('login-with-password', {
      body: { email: 't@example.com', password: 'password-123456' },
    })
    expect(result.branding).toEqual(branding)
    expect(result.client.dashboard_slug).toBe('taylor-ab12cd34ef')
  })

  it('degrades to null branding when the payload is malformed', async () => {
    mockedInvoke.mockResolvedValue({
      data: {
        session_token: 'token',
        expires_at: '2026-07-27T00:00:00.000Z',
        client: { id: 'client-1', name: 'Taylor' },
        branding: { logo_url: 123 },
      },
      error: null,
    } as never)

    const result = await loginWithPassword('t@example.com', 'password-123456')
    expect(result.branding).toBeNull()
  })

  it('fails cleanly when login returns no body at all', async () => {
    mockedInvoke.mockResolvedValue({ data: null, error: null } as never)

    await expect(loginWithPassword('t@example.com', 'password-123456')).rejects.toThrow('Login failed.')
  })

  it('fails cleanly when session validation returns no body at all', async () => {
    mockedInvoke.mockResolvedValue({ data: null, error: null } as never)

    await expect(validateSession('11111111-1111-4111-8111-111111111111'))
      .rejects.toThrow('Your portal session has ended. Sign in again to continue')
  })

  it('returns client and branding from session validation', async () => {
    mockedInvoke.mockResolvedValue({
      data: {
        success: true,
        client: { id: 'client-1', name: 'Taylor', email: null, photo_url: null, dashboard_slug: null },
        branding,
      },
      error: null,
    } as never)

    const result = await validateSession('11111111-1111-4111-8111-111111111111')

    expect(mockedInvoke).toHaveBeenCalledWith('validate-portal-session', {
      body: { sessionToken: '11111111-1111-4111-8111-111111111111' },
    })
    expect(result.client.id).toBe('client-1')
    expect(result.branding?.name).toBe('Acme Audio')
  })

  it('treats missing branding as null without failing validation', async () => {
    mockedInvoke.mockResolvedValue({
      data: { success: true, client: { id: 'client-1', name: 'Taylor' } },
      error: null,
    } as never)

    const result = await validateSession('11111111-1111-4111-8111-111111111111')
    expect(result.branding).toBeNull()
  })
})

describe('clientPortal password reset', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('sends reset requests with the expected payload', async () => {
    mockedInvoke.mockResolvedValue({ data: { success: true }, error: null } as never)

    await requestPortalPasswordReset('taylor@example.com')

    expect(mockedInvoke).toHaveBeenCalledWith('portal-password-reset', {
      body: { action: 'request', email: 'taylor@example.com' },
    })
  })

  it('completes a reset with token and password', async () => {
    mockedInvoke.mockResolvedValue({ data: { success: true }, error: null } as never)

    await completePortalPasswordReset('11111111-1111-4111-8111-111111111111', 'new-password-9!')

    expect(mockedInvoke).toHaveBeenCalledWith('portal-password-reset', {
      body: { action: 'complete', token: '11111111-1111-4111-8111-111111111111', password: 'new-password-9!' },
    })
  })

  it('throws a generic error when completion fails', async () => {
    mockedInvoke.mockResolvedValue({ data: { success: false }, error: null } as never)

    await expect(completePortalPasswordReset('token', 'new-password-9!'))
      .rejects.toThrow('This reset link is invalid or has expired.')
  })
})

describe('clientPortal experience overview', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    window.sessionStorage.clear()
  })

  it('loads the aggregated overview with the stored session token', async () => {
    const client = { id: '22222222-2222-4222-8222-222222222222', name: 'Taylor', email: 't@example.com' }
    const session = {
      session_token: '33333333-3333-4333-8333-333333333333',
      expires_at: '2099-01-01T00:00:00.000Z',
      client_id: client.id,
    }
    sessionStorage.save(session as never, client as never)
    const overview = {
      profile: { name: 'Taylor', photo_url: null, bio: null, media_kit_url: null, calendar_link: null, dashboard_tagline: null },
      review: { dashboard_slug: 'taylor-ab12cd34ef', total_visible: 5, awaiting_count: 2, approved_count: 3, rejected_count: 0 },
      outreach: { emails_sent: 40, podcasts_contacted: 18, replies: 4, meetings_booked: 1, in_outreach_count: 6, replied_count: 2, completed_count: 1 },
      pitch_profile: null,
      bookings: [],
    }
    mockedInvoke.mockResolvedValue({ data: overview, error: null } as never)

    const result = await getPortalExperience(client.id)

    expect(mockedInvoke).toHaveBeenCalledWith('portal-experience', {
      body: { clientId: client.id, sessionToken: session.session_token },
    })
    expect(result).toEqual(overview)
  })

  it('fails cleanly when the overview comes back empty or as an error body', async () => {
    mockedInvoke.mockResolvedValueOnce({ data: null, error: null } as never)
    await expect(getPortalExperience('22222222-2222-4222-8222-222222222222'))
      .rejects.toThrow('Your portal overview could not be loaded.')

    mockedInvoke.mockResolvedValueOnce({ data: { error: 'Session expired' }, error: null } as never)
    await expect(getPortalExperience('22222222-2222-4222-8222-222222222222'))
      .rejects.toThrow('Session expired')
  })

  it('refuses to load an overview for a different client than the session', async () => {
    const client = { id: '22222222-2222-4222-8222-222222222222', name: 'Taylor', email: 't@example.com' }
    sessionStorage.save(
      {
        session_token: '33333333-3333-4333-8333-333333333333',
        expires_at: '2099-01-01T00:00:00.000Z',
        client_id: client.id,
      } as never,
      client as never,
    )

    await expect(getPortalExperience('44444444-4444-4444-8444-444444444444'))
      .rejects.toThrow('Portal session does not match the requested client.')
    expect(mockedInvoke).not.toHaveBeenCalled()
  })
})

describe('getClientBookings', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    window.sessionStorage.clear()
  })

  it('reads the function error body instead of the SDK wrapper message', async () => {
    const context = new Response(JSON.stringify({ error: 'Session expired', code: 'SESSION_EXPIRED' }), {
      status: 401,
      headers: { 'Content-Type': 'application/json' },
    })
    mockedInvoke.mockResolvedValue({ data: null, error: Object.assign(new Error('Edge Function returned a non-2xx status code'), { context }) } as never)

    // The code rides on the error's name, not in the text a client reads.
    await expect(getClientBookings('22222222-2222-4222-8222-222222222222'))
      .rejects.toMatchObject({ message: 'Session expired', name: 'SESSION_EXPIRED' })
  })

  it('fails cleanly when the function returns no body at all', async () => {
    mockedInvoke.mockResolvedValue({ data: null, error: null } as never)

    await expect(getClientBookings('22222222-2222-4222-8222-222222222222'))
      .rejects.toThrow('Your bookings could not be loaded.')
  })

  it('returns the bookings list on success', async () => {
    mockedInvoke.mockResolvedValue({ data: { bookings: [{ id: 'b1' }] }, error: null } as never)

    await expect(getClientBookings('22222222-2222-4222-8222-222222222222'))
      .resolves.toEqual({ bookings: [{ id: 'b1' }] })
  })
})

describe('setPortalNotifications', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    sessionStorage.clear()
  })

  it('sends the opt-out with the portal session and returns the saved value', async () => {
    const client = { id: '55555555-5555-4555-8555-555555555555', name: 'Taylor', email: 't@example.com' }
    const session = {
      session_token: '66666666-6666-4666-8666-666666666666',
      expires_at: '2099-01-01T00:00:00.000Z',
      client_id: client.id,
    }
    sessionStorage.save(session as never, client as never)
    mockedInvoke.mockResolvedValue({
      data: { success: true, notifications_enabled: false },
      error: null,
    } as never)

    await expect(setPortalNotifications(client.id, false)).resolves.toBe(false)

    expect(mockedInvoke).toHaveBeenCalledWith('portal-experience', {
      body: {
        clientId: client.id,
        sessionToken: session.session_token,
        notifications_enabled: false,
      },
    })
  })

  it('refuses to change the setting for a client the session does not own', async () => {
    const client = { id: '55555555-5555-4555-8555-555555555555', name: 'Taylor', email: 't@example.com' }
    sessionStorage.save(
      {
        session_token: '66666666-6666-4666-8666-666666666666',
        expires_at: '2099-01-01T00:00:00.000Z',
        client_id: client.id,
      } as never,
      client as never,
    )

    await expect(setPortalNotifications('77777777-7777-4777-8777-777777777777', true))
      .rejects.toThrow('Portal session does not match the requested client.')
    expect(mockedInvoke).not.toHaveBeenCalled()
  })
})

describe('portal email preferences', () => {
  const client = { id: '55555555-5555-4555-8555-555555555555', name: 'Taylor', email: 't@example.com' }
  const session = {
    session_token: '66666666-6666-4666-8666-666666666666',
    expires_at: '2099-01-01T00:00:00.000Z',
    client_id: client.id,
  }

  beforeEach(() => {
    vi.clearAllMocks()
    sessionStorage.clear()
    sessionStorage.save(session as never, client as never)
  })

  it('sends only the changed switch and returns every switch as saved', async () => {
    const saved = { shortlist_ready: true, booking_confirmed: false, episode_published: true, weekly_digest: false }
    mockedInvoke.mockResolvedValue({ data: { success: true, notification_preferences: saved }, error: null } as never)

    await expect(setPortalEmailPreferences(client.id, { booking_confirmed: false })).resolves.toEqual(saved)
    expect(mockedInvoke).toHaveBeenCalledWith('portal-experience', {
      body: { clientId: client.id, sessionToken: session.session_token, notification_preferences: { booking_confirmed: false } },
    })
  })

  it('treats a response without the saved switches as a failure', async () => {
    mockedInvoke.mockResolvedValue({ data: { success: true }, error: null } as never)
    await expect(setPortalEmailPreferences(client.id, { shortlist_ready: false })).rejects.toThrow('That setting could not be saved')
  })
})

describe('logout', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    window.sessionStorage.clear()
  })

  it('removes only the portal session keys and keeps the remembered agency brand', async () => {
    mockedInvoke.mockResolvedValue({ data: { success: true }, error: null } as never)
    sessionStorage.save(
      { session_token: 'token', expires_at: '2099-01-01T00:00:00.000Z', client_id: 'client-1' },
      { id: 'client-1', name: 'Taylor' } as never,
    )
    window.sessionStorage.setItem('client_portal_brand', JSON.stringify({ slug: 'acme', name: 'Acme Audio' }))
    window.sessionStorage.setItem('unrelated_key', 'kept')

    await logout('token')

    expect(mockedInvoke).toHaveBeenCalledWith('logout-portal-session', { body: { sessionToken: 'token' } })
    expect(window.sessionStorage.getItem('client_portal_session')).toBeNull()
    expect(window.sessionStorage.getItem('client_portal_client')).toBeNull()
    expect(sessionStorage.get()).toEqual({ session: null, client: null })
    expect(window.sessionStorage.getItem('client_portal_brand')).toBe(JSON.stringify({ slug: 'acme', name: 'Acme Audio' }))
    expect(window.sessionStorage.getItem('unrelated_key')).toBe('kept')
  })
})

describe('loginWithPassword refusals', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('carries the rate-limit code and status so the form can say so', async () => {
    const context = new Response(JSON.stringify({ error: 'Too many sign-in attempts.', code: 'LOGIN_RATE_LIMITED' }), {
      status: 429,
      headers: { 'Content-Type': 'application/json' },
    })
    mockedInvoke.mockResolvedValue({ data: null, error: Object.assign(new Error('Edge Function returned a non-2xx status code'), { context }) } as never)

    await expect(loginWithPassword('a@b.co', 'pw')).rejects.toMatchObject({ code: 'LOGIN_RATE_LIMITED', status: 429 })
  })
})
