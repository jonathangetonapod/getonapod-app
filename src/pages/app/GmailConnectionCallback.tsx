import { useEffect, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Loader2 } from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { WorkspaceLayout } from '@/components/workspace/WorkspaceLayout'
import { useAuth } from '@/contexts/AuthContext'
import { takeGmailOAuthCallback } from '@/lib/gmailOAuthCallback'
import { completeWorkspaceGmailConnection, startWorkspaceGmailConnection, workspaceGmailQueryKey } from '@/services/workspaceGmail'

const SETTINGS_HREF = '/app/settings?section=integrations'

/**
 * Where Google returns the owner after the consent screen. It hands the
 * one-time code to the server and goes straight back to settings; the only
 * thing ever read on this page is why a connection did not complete.
 */
const GmailConnectionCallback = () => {
  const { loading, workspace } = useAuth()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const started = useRef(false)
  const [failure, setFailure] = useState<string | null>(null)
  const [restarting, setRestarting] = useState(false)
  const workspaceId = workspace?.id ?? ''

  // Straight back to Google's consent page: after a failure the owner wants
  // another go, not a walk back through settings to find the button.
  const tryAgain = () => {
    setRestarting(true)
    startWorkspaceGmailConnection(workspaceId)
      .then((url) => window.location.assign(url))
      .catch((error: unknown) => {
        setRestarting(false)
        toast.error(error instanceof Error ? error.message : 'Connecting Gmail could not be started.')
      })
  }

  useEffect(() => {
    if (started.current || loading) return
    started.current = true
    const callback = takeGmailOAuthCallback()
    if (!workspaceId) {
      setFailure('Gmail is connected from a workspace\'s own settings. Open your workspace and start again from Connect Gmail.')
      return
    }

    if (callback?.error) {
      setFailure(callback.error === 'access_denied'
        ? 'Google sign-in was cancelled, so nothing was connected. Your client emails are unchanged.'
        : 'Google could not complete the sign-in, so nothing was connected. Your client emails are unchanged.')
      return
    }
    if (!callback?.code || !callback.state) {
      setFailure('The connection was not finished. This happens when the page is reloaded, or when you are asked to sign in again on the way back from Google. Nothing was connected; try again to pick up where you left off.')
      return
    }

    completeWorkspaceGmailConnection(workspaceId, callback.code, callback.state)
      .then(async ({ google_email }) => {
        await queryClient.invalidateQueries({ queryKey: workspaceGmailQueryKey(workspaceId) })
        toast.success(google_email
          ? `Gmail connected. Emails to your clients are now sent from ${google_email}.`
          : 'Gmail connected. Emails to your clients are now sent from your address.')
        navigate(SETTINGS_HREF, { replace: true })
      })
      .catch((error: unknown) => {
        setFailure(error instanceof Error ? error.message : 'Gmail could not be connected.')
      })
  }, [loading, navigate, queryClient, workspaceId])

  return (
    <WorkspaceLayout>
      <div className="mx-auto w-full max-w-xl py-10">
        {failure ? (
          <Card>
            <CardHeader>
              <CardTitle>Gmail was not connected</CardTitle>
              <CardDescription>{failure}</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-wrap gap-2">
              {workspaceId && (
                <Button type="button" disabled={restarting} onClick={tryAgain}>
                  {restarting && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />}
                  {restarting ? 'Opening Google…' : 'Try again'}
                </Button>
              )}
              <Button asChild variant={workspaceId ? 'outline' : 'default'}><Link to={SETTINGS_HREF}>Back to settings</Link></Button>
            </CardContent>
          </Card>
        ) : (
          <div className="flex min-h-64 flex-col items-center justify-center gap-3 text-sm text-muted-foreground" role="status">
            <Loader2 className="h-8 w-8 animate-spin text-primary" aria-hidden="true" />
            Connecting your Gmail…
          </div>
        )}
      </div>
    </WorkspaceLayout>
  )
}

export default GmailConnectionCallback
