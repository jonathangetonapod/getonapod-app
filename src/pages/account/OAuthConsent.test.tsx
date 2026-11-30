import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { HelmetProvider } from 'react-helmet-async'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import OAuthConsent from './OAuthConsent'
import { decideAgentConsent, getAgentConsentRequest } from '@/services/agentConnections'

const auth = {
  user: { email: 'dana@example.com' } as { email: string } | null,
  accountState: 'active',
  workspace: { name: 'Acme Agency' } as { name: string } | null,
  isPlatformAdmin: false,
}

vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => auth }))
vi.mock('@/services/agentConnections', () => ({
  getAgentConsentRequest: vi.fn(),
  decideAgentConsent: vi.fn(),
}))

const getRequest = vi.mocked(getAgentConsentRequest)
const decide = vi.mocked(decideAgentConsent)
const assign = vi.fn()
const originalLocation = window.location

const Landed = () => {
  const location = useLocation()
  const from = (location.state as { from?: { pathname: string; search: string } } | null)?.from
  return <div data-testid="landed">{location.pathname}|{from ? `${from.pathname}${from.search}` : ''}</div>
}

const ID = 'auth_abc12345'

function renderPage(search = `?authorization_id=${ID}`) {
  return render(
    <HelmetProvider>
      <MemoryRouter initialEntries={[`/oauth/consent${search}`]}>
        <Routes>
          <Route path="/oauth/consent" element={<OAuthConsent />} />
          <Route path="/login" element={<Landed />} />
        </Routes>
      </MemoryRouter>
    </HelmetProvider>,
  )
}

describe('OAuthConsent', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    auth.user = { email: 'dana@example.com' }
    auth.accountState = 'active'
    auth.workspace = { name: 'Acme Agency' }
    auth.isPlatformAdmin = false
    Object.defineProperty(window, 'location', { configurable: true, value: { ...originalLocation, assign } })
  })

  afterEach(() => {
    Object.defineProperty(window, 'location', { configurable: true, value: originalLocation })
  })

  it('sends a signed-out person to sign in and back to the same request', () => {
    auth.user = null
    auth.accountState = 'signed_out'
    renderPage()
    expect(screen.getByTestId('landed').textContent).toBe(`/login|/oauth/consent?authorization_id=${ID}`)
    expect(getRequest).not.toHaveBeenCalled()
  })

  it('refuses a link with no usable authorization id', () => {
    renderPage('?authorization_id=<script>')
    expect(screen.getByText('This connection link is incomplete.')).toBeTruthy()
    expect(getRequest).not.toHaveBeenCalled()
  })

  it('does not offer consent to an account without workspace access', () => {
    auth.accountState = 'suspended'
    renderPage()
    expect(screen.getByText("This account can't connect apps right now.")).toBeTruthy()
    expect(getRequest).not.toHaveBeenCalled()
  })

  it('does not offer consent to a platform administrator', () => {
    auth.isPlatformAdmin = true
    renderPage()
    expect(screen.getByText("Platform administrator accounts can't connect apps.")).toBeTruthy()
    expect(getRequest).not.toHaveBeenCalled()
  })

  it('names the app, the account and the return address, then approves', async () => {
    getRequest.mockResolvedValue({
      continueTo: null,
      clientName: 'Grok',
      clientHost: 'x.ai',
      redirectHost: 'grok.com',
    })
    decide.mockResolvedValue('https://grok.com/callback?code=abc')
    renderPage()

    expect(await screen.findByText('Allow Grok to use Get On A Pod as you?')).toBeTruthy()
    expect(getRequest).toHaveBeenCalledWith(ID)
    expect(screen.getByText('Signed in as dana@example.com in Acme Agency.')).toBeTruthy()
    expect(screen.getByText('grok.com')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Allow' }))
    await waitFor(() => expect(assign).toHaveBeenCalledWith('https://grok.com/callback?code=abc'))
    expect(decide).toHaveBeenCalledWith(ID, 'approve')
  })

  it('records a refusal', async () => {
    getRequest.mockResolvedValue({ continueTo: null, clientName: 'Grok', clientHost: null, redirectHost: 'grok.com' })
    decide.mockResolvedValue('https://grok.com/callback?error=access_denied')
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: 'Cancel' }))
    await waitFor(() => expect(decide).toHaveBeenCalledWith(ID, 'deny'))
    expect(assign).toHaveBeenCalledWith('https://grok.com/callback?error=access_denied')
  })

  it('continues straight on when the app was already approved', async () => {
    getRequest.mockResolvedValue({ continueTo: 'https://claude.ai/api/mcp/auth_callback?code=x', clientName: '', clientHost: null, redirectHost: null })
    renderPage()
    await waitFor(() => expect(assign).toHaveBeenCalledWith('https://claude.ai/api/mcp/auth_callback?code=x'))
  })

  it('explains an expired request', async () => {
    getRequest.mockRejectedValue(new Error('gone'))
    renderPage()
    expect(await screen.findByText('This connection request has expired.')).toBeTruthy()
  })

  it('keeps the person on the page when the decision fails', async () => {
    getRequest.mockResolvedValue({ continueTo: null, clientName: 'Grok', clientHost: null, redirectHost: null })
    decide.mockRejectedValue(new Error('nope'))
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: 'Allow' }))
    expect((await screen.findByRole('alert')).textContent).toContain('did not go through')
    expect(assign).not.toHaveBeenCalled()
    expect((screen.getByRole('button', { name: 'Allow' }) as HTMLButtonElement).disabled).toBe(false)
  })
})
