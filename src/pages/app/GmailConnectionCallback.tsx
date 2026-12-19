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
import { completeWorkspaceGmailConnection, workspaceGmailQueryKey } from '@/services/workspaceGmail'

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
  const workspaceId = workspace?.id ?? ''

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
        ? 'Google sign-in was cancelled, so nothing was connected.'
        : 'Google could not complete the sign-in, so nothing was connected.')
      return
    }
    if (!callback?.code || !callback.state) {
      setFailure('There is no connection to complete here. Start again from Connect Gmail in settings.')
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
            <CardContent>
              <Button asChild><Link to={SETTINGS_HREF}>Back to settings</Link></Button>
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
