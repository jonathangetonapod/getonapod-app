import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { HelmetProvider } from 'react-helmet-async'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import AcceptInvite from './AcceptInvite'
import { supabase } from '@/lib/supabase'
import { toast } from 'sonner'
import { createWorkspaceSubscriptionCheckout } from '@/services/workspaceStaff'

const auth = {
  accountState: 'pending',
  membership: { id: 'membership-1', role: 'owner', full_name: '' } as Record<string, unknown> | null,
  refreshAccount: vi.fn(),
  user: { email: 'dana@example.com', user_metadata: {} } as Record<string, unknown> | null,
  workspace: { name: 'Northwind Media' } as Record<string, unknown> | null,
}

vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => auth }))
vi.mock('@/lib/supabase', () => ({
  supabase: {
    auth: { updateUser: vi.fn() },
    functions: { invoke: vi.fn() },
  },
}))
vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }))
vi.mock('@/services/workspaceStaff', () => ({ createWorkspaceSubscriptionCheckout: vi.fn() }))

const updateUser = vi.mocked(supabase.auth.updateUser)
const invoke = vi.mocked(supabase.functions.invoke)

function renderPage() {
  return render(
    <HelmetProvider>
      <MemoryRouter><AcceptInvite /></MemoryRouter>
    </HelmetProvider>,
  )
}

const fill = (password: string, confirmation = password) => {
  fireEvent.change(screen.getByLabelText('Create password'), { target: { value: password } })
  fireEvent.change(screen.getByLabelText('Confirm password'), { target: { value: confirmation } })
}

describe('AcceptInvite', () => {
  beforeEach(() => {
    auth.accountState = 'pending'
    auth.membership = { id: 'membership-1', role: 'owner', full_name: '' }
    auth.user = { email: 'dana@example.com', user_metadata: {} }
    auth.workspace = { name: 'Northwind Media' }
    auth.refreshAccount.mockReset().mockResolvedValue(true)
    updateUser.mockReset().mockResolvedValue({ error: null } as never)
    invoke.mockReset().mockResolvedValue({ data: {}, error: null } as never)
    vi.mocked(toast.error).mockReset()
  })

  describe('self-serve sign-up', () => {
    const assign = vi.fn()
    const originalLocation = window.location
    const checkout = vi.mocked(createWorkspaceSubscriptionCheckout)

    beforeEach(() => {
      auth.membership = { id: 'membership-1', role: 'owner', full_name: '', workspace_id: 'ws-1' }
      auth.user = { email: 'dana@example.com', user_metadata: { signup_flow: 'self_signup' } }
      checkout.mockReset().mockResolvedValue('https://checkout.stripe.com/c/pay/cs_test_1')
      assign.mockReset()
      Object.defineProperty(window, 'location', { configurable: true, value: { ...originalLocation, assign } })
    })

    afterEach(() => {
      Object.defineProperty(window, 'location', { configurable: true, value: originalLocation })
    })

    it('reads as finishing a sign-up rather than an invitation', () => {
      renderPage()
      expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Set your password.')
      expect(screen.getByRole('button', { name: 'Continue to payment' })).toBeInTheDocument()
    })

    // Acceptance is the same server-checked call; only where it goes next differs.
    it('accepts through the same call, then opens Stripe Checkout for the workspace', async () => {
      renderPage()
      fill('Correct-Horse-9!')
      fireEvent.click(screen.getByRole('button', { name: 'Continue to payment' }))

      await waitFor(() => expect(assign).toHaveBeenCalledWith('https://checkout.stripe.com/c/pay/cs_test_1'))
      expect(invoke).toHaveBeenCalledWith('accept-workspace-invite', { body: { membership_id: 'membership-1' } })
      expect(checkout).toHaveBeenCalledWith('ws-1', 'standard')
    })
  })

  it('names the workspace and the email the invitation is for', () => {
    renderPage()
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(/accept your invitation/iu)
    expect(screen.getByText(/Northwind Media/u)).toBeInTheDocument()
    expect(screen.getByText(/dana@example\.com/u)).toBeInTheDocument()
  })

  /*
   * The requirements sit beside the field, not inside its label. When they were
   * inside, the field's accessible name became "Create password 12+ characters
   * with uppercase, lowercase..." and a screen reader then read the same text
   * again from aria-describedby.
   */
  it('names the password field by its label alone, and describes it separately', () => {
    renderPage()
    const field = screen.getByLabelText('Create password')
    expect(field).toHaveAttribute('aria-describedby', 'invite-password-requirements')
    expect(document.getElementById('invite-password-requirements')).toHaveTextContent(/12 to 72 characters/u)
  })

  it('sets the password and accepts the invitation for this membership', async () => {
    renderPage()
    fireEvent.change(screen.getByLabelText('Full name'), { target: { value: ' Dana Reyes ' } })
    fill('Correct-Horse-9!')
    fireEvent.click(screen.getByRole('button', { name: /accept invitation/iu }))

    await waitFor(() => expect(updateUser).toHaveBeenCalledWith({
      password: 'Correct-Horse-9!',
      data: { full_name: 'Dana Reyes' },
    }))
    expect(invoke).toHaveBeenCalledWith('accept-workspace-invite', {
      body: { membership_id: 'membership-1' },
    })
  })

  /*
   * The membership must not be marked accepted when the password was never set.
   * Both mocks resolving in the happy path proves the calls happen, not that
   * the second is gated on the first.
   */
  it('does not accept the invitation when the password could not be set', async () => {
    updateUser.mockResolvedValue({ error: new Error('weak password') } as never)
    renderPage()
    fill('Correct-Horse-9!')
    fireEvent.click(screen.getByRole('button', { name: /accept invitation/iu }))

    await waitFor(() => expect(toast.error).toHaveBeenCalled())
    expect(invoke).not.toHaveBeenCalled()
  })

  // A failed invite call leaves the password already set. Retrying with the
  // same one gets GoTrue's same_password 422, which must not block the accept.
  it('continues to accept the invitation when the password is already set', async () => {
    updateUser.mockResolvedValue({
      error: { code: 'same_password', message: 'New password should be different from the old password.' },
    } as never)
    renderPage()
    fill('Correct-Horse-9!')
    fireEvent.click(screen.getByRole('button', { name: /accept invitation/iu }))

    await waitFor(() => expect(invoke).toHaveBeenCalledWith('accept-workspace-invite', {
      body: { membership_id: 'membership-1' },
    }))
    expect(toast.error).not.toHaveBeenCalled()
  })

  // The temporary password people are mailed starts Tmp-. Re-entering it here
  // would leave the account on a credential that was sent over email.
  it('refuses the temporary password format', async () => {
    renderPage()
    fill('Tmp-Something-9!')
    fireEvent.click(screen.getByRole('button', { name: /accept invitation/iu }))

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(
      'Choose a password that does not start with Tmp-.',
    ))
    expect(updateUser).not.toHaveBeenCalled()
  })

  // length counts characters, the cap counts UTF-8 bytes; they only diverge here.
  it('measures the length cap in bytes, not characters', async () => {
    renderPage()
    fill(`${'Pässwörd-Ünïcödé-9!'.repeat(4)}A`)
    fireEvent.click(screen.getByRole('button', { name: /accept invitation/iu }))

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(
      'Passwords can be at most 72 characters.',
    ))
    expect(updateUser).not.toHaveBeenCalled()
  })

  it('refuses a password that does not meet the stated rules', async () => {
    renderPage()
    fill('short')
    fireEvent.click(screen.getByRole('button', { name: /accept invitation/iu }))

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Passwords need at least 12 characters.'))
    expect(updateUser).not.toHaveBeenCalled()
  })

  it('tells someone who is signed out to sign in, in plain words', () => {
    auth.user = null
    auth.accountState = 'signed_out'
    renderPage()

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Sign in to open your invitation.')
    expect(screen.getByText(/if you already used the link, just sign in/iu)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /go to sign in/iu })).toHaveAttribute('href', '/login')
  })

  it('refuses a confirmation that does not match', async () => {
    renderPage()
    fill('Correct-Horse-9!', 'Correct-Horse-8!')
    fireEvent.click(screen.getByRole('button', { name: /accept invitation/iu }))

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Passwords do not match.'))
    expect(updateUser).not.toHaveBeenCalled()
  })

  it('sends someone with no live invitation somewhere they can act', () => {
    auth.accountState = 'expired'
    renderPage()

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(/invitation unavailable/iu)
    expect(screen.getByRole('link', { name: /back to sign in/iu })).toHaveAttribute('href', '/login')
    expect(screen.getByRole('link', { name: /create your own workspace/iu })).toHaveAttribute('href', '/signup')
  })
})
