import { useEffect, useState } from 'react'
import { Link, Navigate, useLocation, useSearchParams } from 'react-router-dom'
import { Loader2 } from 'lucide-react'
import { useAuth } from '@/contexts/AuthContext'
import { type AgentConsentRequest, decideAgentConsent, getAgentConsentRequest } from '@/services/agentConnections'
import { AuthShell } from '@/components/landing/AuthShell'

/**
 * The consent step of the Supabase Auth OAuth 2.1 server. An AI app (a grok.com
 * connector, ChatGPT, Claude) sends the person here to let it act as them
 * through Get On A Pod's MCP server. Supabase owns the protocol; this page
 * only shows who is asking and records the person's yes or no.
 *
 * Any app can register itself under any name, so the page shows where it will
 * send the person back to and says plainly to approve only a connection they
 * started themselves.
 */

const AUTHORIZATION_ID_PATTERN = /^[A-Za-z0-9_-]{8,128}$/u
const STATES_SENT_TO_SIGN_IN = new Set([
  'signed_out',
  'session_expired',
  'pending',
  'password_change_required',
  'reauthentication_required',
])

const leaveFor = (url: string) => window.location.assign(url)

const OAuthConsent = () => {
  const { user, accountState, workspace, isPlatformAdmin } = useAuth()
  const location = useLocation()
  const [searchParams] = useSearchParams()
  const authorizationId = searchParams.get('authorization_id') ?? ''
  const validId = AUTHORIZATION_ID_PATTERN.test(authorizationId)

  const [details, setDetails] = useState<AgentConsentRequest | null>(null)
  const [loadFailed, setLoadFailed] = useState(false)
  const [deciding, setDeciding] = useState<'approve' | 'deny' | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (accountState !== 'active' || !validId || isPlatformAdmin) return
    let cancelled = false
    void getAgentConsentRequest(authorizationId)
      .then((request) => {
        if (cancelled) return
        // Already approved earlier: Supabase hands back where to continue.
        if (request.continueTo) leaveFor(request.continueTo)
        else setDetails(request)
      })
      .catch(() => {
        if (!cancelled) setLoadFailed(true)
      })
    return () => {
      cancelled = true
    }
  }, [accountState, authorizationId, validId, isPlatformAdmin])

  const decide = async (decision: 'approve' | 'deny') => {
    setDeciding(decision)
    setError(null)
    try {
      leaveFor(await decideAgentConsent(authorizationId, decision))
    } catch {
      setDeciding(null)
      setError('That did not go through. Start the connection again from your AI app.')
    }
  }

  if (accountState === 'loading') {
    return (
      <div className="gp-page gp-auth-loading" role="status">
        <Loader2 className="h-8 w-8 animate-spin" aria-hidden="true" />
        <span className="sr-only">Checking your sign-in</span>
      </div>
    )
  }

  if (!validId) {
    return (
      <AuthShell
        title="Connection link incomplete | Get On A Pod"
        description="This connection link is missing information."
        path="/oauth/consent"
        tone="notice"
        heading="This connection link is incomplete."
        footer={<Link to="/app/clients">Go to your workspace</Link>}
      >
        <p className="gp-auth-reason">Start the connection again from your AI app.</p>
      </AuthShell>
    )
  }

  if (STATES_SENT_TO_SIGN_IN.has(accountState) || !user) {
    // Sign-in returns here with the same authorization_id, as Supabase's flow expects.
    return <Navigate to="/login" replace state={{ from: location }} />
  }

  if (accountState !== 'active') {
    return (
      <AuthShell
        title="Account unavailable | Get On A Pod"
        description="This account cannot connect apps right now."
        path="/oauth/consent"
        tone="notice"
        heading="This account can't connect apps right now."
        footer={<Link to="/login">Back to sign in</Link>}
      >
        <p className="gp-auth-reason">
          Your workspace access isn't active. Contact your workspace owner, then try again.
        </p>
      </AuthShell>
    )
  }

  if (isPlatformAdmin) {
    // Refused server-side too; said here so nobody approves into a dead end.
    return (
      <AuthShell
        title="Not available for this account | Get On A Pod"
        description="Platform administrator accounts cannot connect apps."
        path="/oauth/consent"
        tone="notice"
        heading="Platform administrator accounts can't connect apps."
        footer={<Link to="/app/clients">Go to your workspace</Link>}
      >
        <p className="gp-auth-reason">
          This account can reach every workspace, so no app may act as it. Connect from a workspace account instead.
        </p>
      </AuthShell>
    )
  }

  if (loadFailed) {
    return (
      <AuthShell
        title="Connection request expired | Get On A Pod"
        description="This connection request can no longer be used."
        path="/oauth/consent"
        tone="notice"
        heading="This connection request has expired."
        footer={<Link to="/app/clients">Go to your workspace</Link>}
      >
        <p className="gp-auth-reason">
          Requests last ten minutes and work once. Start the connection again from your AI app.
        </p>
      </AuthShell>
    )
  }

  if (!details) {
    return (
      <div className="gp-page gp-auth-loading" role="status">
        <Loader2 className="h-8 w-8 animate-spin" aria-hidden="true" />
        <span className="sr-only">Loading the connection request</span>
      </div>
    )
  }

  return (
    <AuthShell
      title="Connect an app | Get On A Pod"
      description="Allow an AI app to work in your Get On A Pod workspace."
      path="/oauth/consent"
      heading={`Allow ${details.clientName} to use Get On A Pod as you?`}
      standfirst={`Signed in as ${user.email}${workspace?.name ? ` in ${workspace.name}` : ''}.`}
      footer={<>Didn't start this? Choose Cancel, or <Link to="/app/clients">go to your workspace</Link>.</>}
    >
      <div className="gp-form">
        <p>
          {details.clientName} will be able to see and change what you can see and change in your workspace:
          clients, podcasts, shortlists, campaigns and replies. It never gets more access than you have,
          and you can disconnect it at any time.
        </p>
        {details.redirectHost && (
          <p className="gp-field-hint">
            After you choose, you'll return to <strong>{details.redirectHost}</strong>
            {details.clientHost && details.clientHost !== details.redirectHost ? ` (app site: ${details.clientHost})` : ''}.
          </p>
        )}
        <p className="gp-field-hint">
          Only allow this if you just started connecting from that app yourself. Any app can choose its own name.
        </p>

        {error && <p className="gp-form-error" role="alert">{error}</p>}

        <div className="gp-auth-actions">
          <button
            type="button"
            className="gp-btn gp-btn-primary"
            disabled={deciding !== null}
            onClick={() => void decide('approve')}
          >
            {deciding === 'approve' ? 'Allowing…' : 'Allow'}
          </button>
          <button
            type="button"
            className="gp-btn"
            disabled={deciding !== null}
            onClick={() => void decide('deny')}
          >
            {deciding === 'deny' ? 'Cancelling…' : 'Cancel'}
          </button>
        </div>
      </div>
    </AuthShell>
  )
}

export default OAuthConsent
