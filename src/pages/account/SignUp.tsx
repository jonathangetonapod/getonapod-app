import { useEffect, useState } from 'react'
import { Link, Navigate } from 'react-router-dom'

import { AuthShell } from '@/components/landing/AuthShell'
import { SignUpPlanPanel, SignUpSteps } from '@/components/landing/SignUpParts'
import { useAuth } from '@/contexts/AuthContext'
import { fieldProblem, inboxLinks, signUpProblem, type SignUpField } from '@/lib/signUpForm'
import { signUpWorkspace } from '@/services/workspaceSignup'

// The server sends at most one link per address in this window and quietly
// drops the rest, so offering a resend inside it would say "sent" falsely.
const RESEND_AFTER_MS = 5 * 60 * 1000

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
  const [lastSentAt, setLastSentAt] = useState(0)
  const [now, setNow] = useState(() => Date.now())

  // Re-render while the resend window is closed, so the button opens on time.
  useEffect(() => {
    if (!sent) return undefined
    const timer = window.setInterval(() => setNow(Date.now()), 10_000)
    return () => window.clearInterval(timer)
  }, [sent])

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
    // Checked on leaving a field, not while typing; an empty field is left
    // alone until submit so tabbing through the form is not a wall of red.
    onBlur: (event: React.FocusEvent<HTMLInputElement>) => {
      const value = event.target.value
      const problem = value.trim() ? fieldProblem(field, value) : null
      if (problem && !error) {
        setError(problem)
        setInvalidField(field)
      }
    },
  })

  const send = async (): Promise<boolean> => {
    setError(null)
    setAccountExists(false)
    try {
      await signUpWorkspace(values)
      const at = Date.now()
      setLastSentAt(at)
      setNow(at)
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
    const inboxes = inboxLinks(email)
    const canResend = now - lastSentAt >= RESEND_AFTER_MS
    const resendAt = new Date(lastSentAt + RESEND_AFTER_MS).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
    return (
      <AuthShell
        title="Check your email | Get On A Pod"
        description="Open the link we sent to finish creating your Get On A Pod workspace."
        path="/signup"
        tone="notice"
        lead={<SignUpSteps current={2} />}
        panel={<SignUpPlanPanel />}
        heading="Check your email."
        footer={<>Wrong address? <Link to="/signup" onClick={() => { setSent(false); setResent(false); setError(null) }}>Change it</Link></>}
      >
        <p className="gp-auth-reason">
          We sent a link to <strong>{email}</strong>. Open it to choose your password and finish creating{' '}
          {values.workspaceName.trim() || 'your workspace'}. Payment comes after that.
        </p>
        {inboxes.length > 0 && (
          <div className="gp-auth-actions gp-mail-open">
            {inboxes.map((inbox) => (
              <a key={inbox.label} className="gp-btn gp-btn-quiet" href={inbox.href} target="_blank" rel="noreferrer">{inbox.label}</a>
            ))}
          </div>
        )}
        <p className="gp-auth-note">
          The link works for 24 hours. Not there after a few minutes? Check spam
          {canResend ? (
            <>, or{' '}
              <button type="button" className="gp-auth-link gp-inline-link" disabled={busy} aria-busy={busy} onClick={() => void resend()}>
                {busy ? 'sending…' : 'send the link again'}
              </button>.
            </>
          ) : (
            <>. You can ask for a new link from {resendAt}.</>
          )}
        </p>
        <div aria-live="polite">
          {resent && <p className="gp-form-note gp-sent-again">Sent again. Open the newest email.</p>}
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
      lead={<SignUpSteps current={1} />}
      heading="Create your workspace."
      standfirst="Unlimited clients and team members, for one flat price."
      footer={<>Already have a workspace? <Link to="/login">Sign in</Link></>}
      panel={<SignUpPlanPanel />}
    >
      <form className="gp-form gp-signup-form" noValidate onSubmit={(event) => void submit(event)}>
        <div className="gp-field">
          <label htmlFor="signup-email">Work email</label>
          <input
            type="email"
            autoComplete="email"
            inputMode="email"
            autoCapitalize="none"
            spellCheck={false}
            placeholder="you@youragency.com"
            maxLength={254}
            {...fieldProps('email')}
          />
        </div>
        <div className="gp-field">
          <label htmlFor="signup-name">Your name</label>
          <input autoComplete="name" placeholder="Dana Reyes" maxLength={120} {...fieldProps('fullName')} />
        </div>
        <div className="gp-field">
          <label htmlFor="signup-workspace">Workspace name</label>
          <input autoComplete="organization" maxLength={120} {...fieldProps('workspaceName', 'signup-workspace-hint')} />
          <p className="gp-field-hint" id="signup-workspace-hint">Usually your agency's name. Your clients see it.</p>
        </div>

        {error && (
          <p className="gp-form-error" id="signup-error" role="alert">
            {error}{accountExists && <> <Link to="/login" state={{ email }}>Sign in</Link></>}
          </p>
        )}

        <button type="submit" className="gp-btn gp-btn-primary gp-btn-block gp-signup-submit" disabled={busy} aria-busy={busy}>
          {busy ? 'Creating your workspace…' : 'Create workspace'}
        </button>

        {/* Said before the click, so the price is never a surprise on Stripe's page. */}
        <p className="gp-signup-plan">
          <strong>$99 a month</strong>, paid through Stripe after you confirm your email.<br />Cancel any time.
        </p>
        <p className="gp-form-note gp-signup-terms">
          By continuing you agree to the <Link to="/terms">terms</Link> and <Link to="/privacy">privacy policy</Link>.
        </p>
      </form>
    </AuthShell>
  )
}

export default SignUp
