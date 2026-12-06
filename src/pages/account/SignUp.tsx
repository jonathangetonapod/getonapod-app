import { useState } from 'react'
import { Link, Navigate } from 'react-router-dom'

import { AuthShell } from '@/components/landing/AuthShell'
import { useAuth } from '@/contexts/AuthContext'
import { signUpProblem, type SignUpField } from '@/lib/signUpForm'
import { signUpWorkspace } from '@/services/workspaceSignup'

const FIELD_IDS: Record<SignUpField, string> = {
  fullName: 'signup-name',
  workspaceName: 'signup-workspace',
  email: 'signup-email',
}

/**
 * Self-serve sign-up: name, workspace and email, then a link to that address.
 *
 * There is no password here on purpose. Opening the emailed link is what
 * proves the address is yours; the password is set on the page the link opens,
 * and payment follows. A form that took a password let anyone register an
 * address they did not own and keep knowing its password afterwards.
 */
const SignUp = () => {
  const { user, accountState } = useAuth()
  const [values, setValues] = useState({ fullName: '', workspaceName: '', email: '' })
  const [busy, setBusy] = useState(false)
  const [sent, setSent] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [invalidField, setInvalidField] = useState<SignUpField | null>(null)
  const [accountExists, setAccountExists] = useState(false)
  const [resent, setResent] = useState(false)

  // Someone already signed in has nothing to sign up for.
  if (user && accountState === 'active') return <Navigate to="/app/clients" replace />

  const email = values.email.trim().toLowerCase()

  const update = (field: SignUpField, value: string) => {
    setValues((current) => ({ ...current, [field]: value }))
    setError(null)
    setInvalidField(null)
    if (field === 'email') setAccountExists(false)
  }

  const fieldProps = (field: SignUpField, describedBy?: string) => ({
    id: FIELD_IDS[field],
    value: values[field],
    disabled: busy,
    'aria-invalid': invalidField === field,
    'aria-describedby': [describedBy, invalidField === field ? 'signup-error' : null].filter(Boolean).join(' ') || undefined,
    onChange: (event: React.ChangeEvent<HTMLInputElement>) => update(field, event.target.value),
  })

  const send = async (): Promise<boolean> => {
    setError(null)
    setAccountExists(false)
    try {
      await signUpWorkspace(values)
      return true
    } catch (signupError) {
      const code = (signupError as { code?: string })?.code
      setAccountExists(code === 'ACCOUNT_EXISTS')
      if (code === 'ACCOUNT_EXISTS') setInvalidField('email')
      setError(signupError instanceof Error ? signupError.message : 'Your workspace could not be created. Please try again.')
      return false
    }
  }

  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    if (busy) return
    const problem = signUpProblem(values)
    if (problem) {
      setError(problem.message)
      setInvalidField(problem.field)
      document.getElementById(FIELD_IDS[problem.field])?.focus()
      return
    }
    setBusy(true)
    const ok = await send()
    setBusy(false)
    setSent(ok)
  }

  const resend = async () => {
    setResent(false)
    setBusy(true)
    const ok = await send()
    setBusy(false)
    setResent(ok)
  }

  if (sent) {
    return (
      <AuthShell
        title="Check your email | Get On A Pod"
        description="Open the link we sent to finish creating your Get On A Pod workspace."
        path="/signup"
        tone="notice"
        heading="Check your email."
        footer={<>Wrong address? <Link to="/signup" onClick={() => { setSent(false); setResent(false); setError(null) }}>Start again</Link></>}
      >
        <p className="gp-auth-reason">
          We sent a link to <strong>{email}</strong>. Open it to set your password and finish creating{' '}
          {values.workspaceName.trim() || 'your workspace'}. Payment comes after that.
        </p>
        <p className="gp-auth-reason">The link works for 24 hours. If it is not in your inbox, check spam.</p>
        <div className="gp-auth-actions">
          <button type="button" className="gp-btn gp-btn-ghost" disabled={busy} aria-busy={busy} onClick={() => void resend()}>
            {busy ? 'Sending…' : 'Send the link again'}
          </button>
        </div>
        <div aria-live="polite">
          {resent && <p className="gp-form-note">Sent again.</p>}
          {error && <p className="gp-form-error" role="alert">{error}</p>}
        </div>
      </AuthShell>
    )
  }

  return (
    <AuthShell
      title="Create your workspace | Get On A Pod"
      description="Create a Get On A Pod workspace for your agency and start your subscription."
      path="/signup"
      heading="Create your workspace."
      standfirst="One workspace for your whole team: unlimited clients and team members."
      footer={<>Already have a workspace? <Link to="/login">Sign in</Link></>}
    >
      <form className="gp-form" noValidate onSubmit={(event) => void submit(event)}>
        <div className="gp-field">
          <label htmlFor="signup-name">Your name</label>
          <input autoComplete="name" maxLength={120} {...fieldProps('fullName')} />
        </div>
        <div className="gp-field">
          <label htmlFor="signup-workspace">Workspace name</label>
          <input autoComplete="organization" maxLength={120} {...fieldProps('workspaceName', 'signup-workspace-hint')} />
          <p className="gp-field-hint" id="signup-workspace-hint">Usually your agency&apos;s name.</p>
        </div>
        <div className="gp-field">
          <label htmlFor="signup-email">Work email</label>
          <input type="email" autoComplete="email" maxLength={254} {...fieldProps('email', 'signup-email-hint')} />
          <p className="gp-field-hint" id="signup-email-hint">We&apos;ll email you a link to set your password.</p>
        </div>

        {/* Said before the click, so the price is never a surprise on Stripe's page. */}
        <p className="gp-signup-plan">
          <strong>$99 a month</strong>, billed through Stripe once your email is confirmed. Cancel from Billing whenever you like.
        </p>

        <button type="submit" className="gp-btn gp-btn-primary gp-btn-block" disabled={busy} aria-busy={busy}>
          {busy ? 'Sending your link…' : 'Email me a link'}
        </button>

        {error && (
          <p className="gp-form-error" id="signup-error" role="alert">
            {error}{accountExists && <> <Link to="/login" state={{ email }}>Sign in</Link></>}
          </p>
        )}
        <p className="gp-form-note">
          By creating a workspace you agree to the <Link to="/terms">terms</Link> and <Link to="/privacy">privacy policy</Link>.
        </p>
      </form>
    </AuthShell>
  )
}

export default SignUp
