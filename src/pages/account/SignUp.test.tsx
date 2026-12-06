import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { HelmetProvider } from 'react-helmet-async'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import SignUp from './SignUp'
import { signUpProblem } from '@/lib/signUpForm'
import { signUpWorkspace } from '@/services/workspaceSignup'
import { createWorkspaceSubscriptionCheckout } from '@/services/workspaceStaff'

const auth = {
  user: null as { email: string } | null,
  accountState: 'signed_out',
  signInWithPassword: vi.fn(),
}

vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => auth }))
vi.mock('@/services/workspaceSignup', () => ({ signUpWorkspace: vi.fn() }))
vi.mock('@/services/workspaceStaff', () => ({ createWorkspaceSubscriptionCheckout: vi.fn() }))

const signUp = vi.mocked(signUpWorkspace)
const checkout = vi.mocked(createWorkspaceSubscriptionCheckout)
const assign = vi.fn()
const originalLocation = window.location

const Landed = () => {
  const location = useLocation()
  return <div data-testid="landed">{location.pathname}{JSON.stringify(location.state)}</div>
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

const fill = (overrides: Partial<Record<'name' | 'workspace' | 'email' | 'password', string>> = {}) => {
  fireEvent.change(screen.getByLabelText('Your name'), { target: { value: overrides.name ?? 'Dana Reyes' } })
  fireEvent.change(screen.getByLabelText('Workspace name'), { target: { value: overrides.workspace ?? 'Reyes PR' } })
  fireEvent.change(screen.getByLabelText('Work email'), { target: { value: overrides.email ?? 'Dana@Example.com' } })
  fireEvent.change(screen.getByLabelText('Password'), { target: { value: overrides.password ?? 'Secret-Pass-123' } })
}

const submit = () => fireEvent.click(screen.getByRole('button', { name: 'Continue to payment' }))

describe('SignUp', () => {
  beforeEach(() => {
    auth.user = null
    auth.accountState = 'signed_out'
    auth.signInWithPassword.mockReset().mockResolvedValue(undefined)
    signUp.mockReset().mockResolvedValue({ workspaceId: 'ws-1' })
    checkout.mockReset().mockResolvedValue('https://checkout.stripe.com/c/pay/cs_test_1')
    assign.mockReset()
    Object.defineProperty(window, 'location', { configurable: true, value: { ...originalLocation, assign } })
  })

  afterEach(() => {
    Object.defineProperty(window, 'location', { configurable: true, value: originalLocation })
  })

  it('creates the workspace, signs in with the same password, then opens Stripe Checkout', async () => {
    renderPage()
    fill()
    submit()

    await waitFor(() => expect(assign).toHaveBeenCalledWith('https://checkout.stripe.com/c/pay/cs_test_1'))
    expect(signUp).toHaveBeenCalledWith({ fullName: 'Dana Reyes', workspaceName: 'Reyes PR', email: 'Dana@Example.com', password: 'Secret-Pass-123' })
    expect(auth.signInWithPassword).toHaveBeenCalledWith('dana@example.com', 'Secret-Pass-123')
    expect(checkout).toHaveBeenCalledWith('ws-1', 'standard')
  })

  it('checks the password rule before sending anything', async () => {
    renderPage()
    fill({ password: 'short' })
    submit()

    expect(await screen.findByRole('alert')).toHaveTextContent('at least 12 characters')
    expect(signUp).not.toHaveBeenCalled()
  })

  it('marks and focuses the field that needs fixing, and states the price before payment', async () => {
    renderPage()
    expect(screen.getByText('$99 a month')).toBeInTheDocument()
    fill({ email: 'nope' })
    submit()

    expect(await screen.findByRole('alert')).toHaveTextContent('valid email')
    expect(screen.getByLabelText('Work email')).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByLabelText('Work email')).toHaveFocus()
  })

  it('offers sign-in when the email already has an account', async () => {
    signUp.mockRejectedValue(Object.assign(new Error('An account with this email already exists.'), { code: 'ACCOUNT_EXISTS' }))
    renderPage()
    fill()
    submit()

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('already exists')
    expect(within(alert).getByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '/login')
    expect(auth.signInWithPassword).not.toHaveBeenCalled()
  })

  it('lands on billing when checkout cannot open, so the owner can retry there', async () => {
    checkout.mockRejectedValue(Object.assign(new Error('This plan cannot be bought yet.'), { code: 'PLAN_NOT_CONFIGURED' }))
    renderPage()
    fill()
    submit()

    expect(await screen.findByTestId('landed')).toHaveTextContent('/app/settings/billing')
  })

  it('sends someone to sign in if the automatic sign-in fails after the account exists', async () => {
    auth.signInWithPassword.mockRejectedValue(new Error('network'))
    renderPage()
    fill()
    submit()

    expect(await screen.findByTestId('landed')).toHaveTextContent('/login')
    expect(screen.getByTestId('landed')).toHaveTextContent('dana@example.com')
    expect(checkout).not.toHaveBeenCalled()
  })

  it('sends an already signed-in member to their workspace', () => {
    auth.user = { email: 'dana@example.com' }
    auth.accountState = 'active'
    renderPage()

    expect(screen.getByTestId('landed')).toHaveTextContent('/app/clients')
  })
})

describe('signUpProblem', () => {
  const ok = { fullName: 'Dana', workspaceName: 'Reyes PR', email: 'dana@example.com', password: 'Secret-Pass-123' }

  it('accepts a complete form', () => {
    expect(signUpProblem(ok)).toBeNull()
  })

  it.each([
    [{ fullName: ' ' }, 'fullName', 'Add your name.'],
    [{ workspaceName: '' }, 'workspaceName', 'Add a name for your workspace'],
    [{ email: 'not-an-email' }, 'email', 'valid email'],
    [{ password: 'alllowercase-123' }, 'password', 'capital letter'],
    [{ password: 'Tmp-Secret-Pass-1' }, 'password', 'Tmp-'],
  ])('refuses %o and names the field', (override, field, message) => {
    const problem = signUpProblem({ ...ok, ...override })
    expect(problem?.field).toBe(field)
    expect(problem?.message).toContain(message)
  })
})
