import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { HelmetProvider } from 'react-helmet-async'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import SignUp from './SignUp'
import { inboxLinks, signUpProblem } from '@/lib/signUpForm'
import { signUpWorkspace } from '@/services/workspaceSignup'

const auth = {
  user: null as { email: string } | null,
  accountState: 'signed_out',
}

vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => auth }))
vi.mock('@/services/workspaceSignup', () => ({ signUpWorkspace: vi.fn() }))

const signUp = vi.mocked(signUpWorkspace)

const Landed = () => {
  const location = useLocation()
  return <div data-testid="landed">{location.pathname}</div>
}

function renderPage() {
  return render(
    <HelmetProvider>
      <MemoryRouter initialEntries={['/signup']}>
        <Routes>
          <Route path="/signup" element={<SignUp />} />
          <Route path="*" element={<Landed />} />
        </Routes>
      </MemoryRouter>
    </HelmetProvider>,
  )
}

const fill = (overrides: Partial<Record<'name' | 'workspace' | 'email', string>> = {}) => {
  fireEvent.change(screen.getByLabelText('Your name'), { target: { value: overrides.name ?? 'Dana Reyes' } })
  fireEvent.change(screen.getByLabelText('Workspace name'), { target: { value: overrides.workspace ?? 'Reyes PR' } })
  fireEvent.change(screen.getByLabelText('Work email'), { target: { value: overrides.email ?? 'Dana@Example.com' } })
}

const submit = () => fireEvent.click(screen.getByRole('button', { name: 'Create workspace' }))

describe('SignUp', () => {
  beforeEach(() => {
    auth.user = null
    auth.accountState = 'signed_out'
    signUp.mockReset().mockResolvedValue(undefined)
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  // The address has to be proven before anyone can set its password, so the
  // form must not ask for one.
  it('asks for no password', () => {
    renderPage()
    expect(screen.queryByLabelText(/password/i)).not.toBeInTheDocument()
  })

  it('sends the link and tells the person to check that address', async () => {
    renderPage()
    fill()
    submit()

    expect(await screen.findByRole('heading', { name: 'Check your email.' })).toBeInTheDocument()
    expect(signUp).toHaveBeenCalledWith({ fullName: 'Dana Reyes', workspaceName: 'Reyes PR', email: 'Dana@Example.com' })
    expect(screen.getByText('dana@example.com')).toBeInTheDocument()
  })

  // The server drops a second link inside five minutes, so the page must not
  // offer one (and then claim it was sent) before then.
  it('offers the link again only once the server would send it', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    renderPage()
    fill()
    submit()

    expect(await screen.findByText(/You can ask for a new link from/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'send the link again' })).not.toBeInTheDocument()

    await act(async () => { vi.advanceTimersByTime(5 * 60 * 1000 + 10_000) })
    fireEvent.click(await screen.findByRole('button', { name: 'send the link again' }))

    expect(await screen.findByText(/Sent again/)).toBeInTheDocument()
    expect(signUp).toHaveBeenCalledTimes(2)
  })

  it('opens the inbox the link went to', async () => {
    renderPage()
    fill({ email: 'dana@gmail.com' })
    submit()

    expect(await screen.findByRole('link', { name: 'Open Gmail' })).toHaveAttribute('href', expect.stringContaining('mail.google.com'))
    expect(screen.queryByRole('link', { name: 'Open Outlook' })).not.toBeInTheDocument()
  })

  it('checks a field when the person leaves it, not before', () => {
    renderPage()
    const emailField = screen.getByLabelText('Work email')
    fireEvent.blur(emailField)
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()

    fireEvent.change(emailField, { target: { value: 'dana@' } })
    fireEvent.blur(emailField)
    expect(screen.getByRole('alert')).toHaveTextContent('valid email')
    expect(emailField).toHaveAttribute('aria-invalid', 'true')

    fireEvent.change(emailField, { target: { value: 'dana@example.com' } })
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('marks and focuses the field that needs fixing, and states the price before payment', async () => {
    renderPage()
    expect(screen.getByText('$99 a month')).toBeInTheDocument()
    fill({ email: 'nope' })
    submit()

    expect(await screen.findByRole('alert')).toHaveTextContent('valid email')
    expect(screen.getByLabelText('Work email')).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByLabelText('Work email')).toHaveFocus()
    expect(signUp).not.toHaveBeenCalled()
  })

  it('offers sign-in when the email already has an account', async () => {
    signUp.mockRejectedValue(Object.assign(new Error('An account with this email already exists.'), { code: 'ACCOUNT_EXISTS' }))
    renderPage()
    fill()
    submit()

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('already exists')
    expect(within(alert).getByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '/login')
    expect(screen.queryByRole('heading', { name: 'Check your email.' })).not.toBeInTheDocument()
  })

  it('keeps the form when the link could not be sent', async () => {
    signUp.mockRejectedValue(Object.assign(new Error('We could not send your sign-in link.'), { code: 'SIGNUP_EMAIL_FAILED' }))
    renderPage()
    fill()
    submit()

    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('could not send'))
    expect(screen.getByRole('button', { name: 'Create workspace' })).toBeEnabled()
  })

  it('sends an already signed-in member to their workspace', () => {
    auth.user = { email: 'dana@example.com' }
    auth.accountState = 'active'
    renderPage()

    expect(screen.getByTestId('landed')).toHaveTextContent('/app/clients')
  })
})

describe('inboxLinks', () => {
  it.each([
    ['a@gmail.com', ['Open Gmail']],
    ['a@hotmail.com', ['Open Outlook']],
    ['a@icloud.com', []],
    ['a@youragency.com', ['Open Gmail', 'Open Outlook']],
  ])('%s gets %o', (email, labels) => {
    expect(inboxLinks(email).map((link) => link.label)).toEqual(labels)
  })
})

describe('signUpProblem', () => {
  const ok = { fullName: 'Dana', workspaceName: 'Reyes PR', email: 'dana@example.com' }

  it('accepts a complete form', () => {
    expect(signUpProblem(ok)).toBeNull()
  })

  it.each([
    [{ fullName: ' ' }, 'fullName', 'Add your name.'],
    [{ workspaceName: '' }, 'workspaceName', 'Add a name for your workspace'],
    [{ email: 'not-an-email' }, 'email', 'valid email'],
  ])('refuses %o and names the field', (override, field, message) => {
    const problem = signUpProblem({ ...ok, ...override })
    expect(problem?.field).toBe(field)
    expect(problem?.message).toContain(message)
  })
})
