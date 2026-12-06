import { useState } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'

import { AuthShell } from '@/components/landing/AuthShell'
import { useAuth } from '@/contexts/AuthContext'
import { signUpProblem, type SignUpField } from '@/lib/signUpForm'
import { signUpWorkspace } from '@/services/workspaceSignup'
import { createWorkspaceSubscriptionCheckout } from '@/services/workspaceStaff'

type Stage = 'form' | 'creating' | 'signing-in' | 'checkout'

const FIELD_IDS: Record<SignUpField, string> = {
  fullName: 'signup-name',
  workspaceName: 'signup-workspace',
  email: 'signup-email',
  password: 'signup-password',
}

const STAGE_LABEL: Record<Stage, string> = {
  form: 'Continue to payment',
  creating: 'Creating your workspace…',
  'signing-in': 'Signing you in…',
  checkout: 'Opening checkout…',
}

/**
 * Self-serve sign-up: name, workspace, email, password, then straight to
 * Stripe Checkout. The workspace stays locked until the first payment, which
 * the subscription webhook confirms; nothing here marks anything as paid.
 */
const SignUp = () => {
  const { user, accountState, signInWithPassword } = useAuth()
  const navigate = useNavigate()
  const [values, setValues] = useState({ fullName: '', workspaceName: '', email: '', password: '' })
  const [showPassword, setShowPassword] = useState(false)
  const [stage, setStage] = useState<Stage>('form')
  const [error, setError] = useState<string | null>(null)
  const [invalidField, setInvalidField] = useState<SignUpField | null>(null)
  const [accountExists, setAccountExists] = useState(false)

  // Someone already signed in has nothing to sign up for. Only while the form
  // is idle: mid-flow, the new session becomes active before checkout opens.
  if (stage === 'form' && user && accountState === 'active') return <Navigate to="/app/clients" replace />

  const busy = stage !== 'form'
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
    setError(null)
    setAccountExists(false)

    let workspaceId: string
    try {
      setStage('creating')
      workspaceId = (await signUpWorkspace(values)).workspaceId
    } catch (signupError) {
      setStage('form')
      const code = (signupError as { code?: string })?.code
      setAccountExists(code === 'ACCOUNT_EXISTS')
      if (code === 'ACCOUNT_EXISTS') setInvalidField('email')
      if (code === 'WEAK_PASSWORD') setInvalidField('password')
      setError(signupError instanceof Error ? signupError.message : 'Your account could not be created. Please try again.')
      return
    }

    try {
      setStage('signing-in')
      await signInWithPassword(email, values.password)
    } catch {
      // The account exists; only the automatic sign-in failed.
      navigate('/login', { replace: true, state: { email } })
      return
    }

    try {
      setStage('checkout')
      window.location.assign(await createWorkspaceSubscriptionCheckout(workspaceId, 'standard'))
    } catch {
      // Billing shows the plan and a Start subscription button, and says why
      // if checkout still cannot open.
      navigate('/app/settings/billing', { replace: true })
    }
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
          <input type="email" autoComplete="email" maxLength={254} {...fieldProps('email')} />
        </div>
        <div className="gp-field">
          <label htmlFor="signup-password">Password</label>
          <div className="gp-field-with-toggle">
            <input type={showPassword ? 'text' : 'password'} autoComplete="new-password" {...fieldProps('password', 'signup-password-hint')} />
            <button type="button" className="gp-reveal" onClick={() => setShowPassword((value) => !value)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}>
              {showPassword ? 'Hide' : 'Show'}
            </button>
          </div>
          <p className="gp-field-hint" id="signup-password-hint">
            At least 12 characters, with a capital letter, a lowercase letter, a number and a symbol.
          </p>
        </div>

        {/* Said before the click, so the price is never a surprise on Stripe's page. */}
        <p className="gp-signup-plan">
          <strong>$99 a month</strong>, billed through Stripe on the next step. Cancel from Billing whenever you like.
        </p>

        <button type="submit" className="gp-btn gp-btn-primary gp-btn-block" disabled={busy} aria-busy={busy}>
          {STAGE_LABEL[stage]}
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
