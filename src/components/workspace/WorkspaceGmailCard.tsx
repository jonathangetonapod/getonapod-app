import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertTriangle, Loader2, Mail, RefreshCw } from 'lucide-react'
import { toast } from 'sonner'
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { formatDate } from '@/lib/dates'
import {
  disconnectWorkspaceGmail,
  getWorkspaceGmailConnection,
  startWorkspaceGmailConnection,
  workspaceGmailQueryKey,
} from '@/services/workspaceGmail'

interface WorkspaceGmailCardProps {
  workspaceId: string
}

/**
 * The owner's own Gmail for the emails their clients receive.
 *
 * Without it those emails come from the Get On A Pod mailbox under the
 * agency's name. The card says which address is in use right now, because
 * "why did my client get an email from getonapod.com" is the question this
 * whole feature answers, and it has to be answerable by an admin as well as
 * by the owner who can change it.
 */
export const WorkspaceGmailCard = ({ workspaceId }: WorkspaceGmailCardProps) => {
  const queryClient = useQueryClient()
  const [confirmDisconnect, setConfirmDisconnect] = useState(false)
  const query = useQuery({
    queryKey: workspaceGmailQueryKey(workspaceId),
    queryFn: () => getWorkspaceGmailConnection(workspaceId),
    enabled: Boolean(workspaceId),
    retry: false,
    staleTime: 15_000,
  })

  const connectMutation = useMutation({
    mutationFn: () => startWorkspaceGmailConnection(workspaceId),
    // Leaves for Google. The button stays busy until the page unloads.
    onSuccess: (url) => window.location.assign(url),
    onError: (error) => toast.error(error instanceof Error ? error.message : 'Connecting Gmail could not be started.'),
  })

  const disconnectMutation = useMutation({
    mutationFn: () => disconnectWorkspaceGmail(workspaceId),
    onSuccess: async ({ revoked }) => {
      setConfirmDisconnect(false)
      await queryClient.invalidateQueries({ queryKey: workspaceGmailQueryKey(workspaceId) })
      toast.success(revoked
        ? 'Gmail disconnected. Client emails are sent from the Get On A Pod mailbox again.'
        : 'Gmail disconnected here. To remove the permission at Google as well, open your Google Account and remove Get On A Pod under third-party access.')
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : 'Gmail could not be disconnected.'),
  })

  const connection = query.data
  const connected = connection?.connected === true
  const needsReconnect = connection?.status === 'reconnect_needed'
  const address = connection?.google_email ?? 'your Gmail address'
  // Google only returns the browser to the platform's own address, so a
  // workspace open on its custom domain starts the connection from there.
  const elsewhere = Boolean(connection?.connect_origin)
    && typeof window !== 'undefined'
    && window.location.origin !== connection?.connect_origin
  const canConnect = connection?.can_manage === true && connection.available

  const summary = query.error instanceof Error
    ? query.error.message
    : query.isLoading || !connection
      ? 'Checking the connection…'
      : connected
        ? `Emails to your clients are sent from ${address}. Replies come to you, and each one appears in your Sent folder.`
        : needsReconnect
          ? `Google stopped accepting the connection to ${address}, so emails to your clients are going out from the Get On A Pod mailbox. Reconnect to send from your address again.`
          : 'Send the emails your clients receive from your own address: onboarding invitations, portal invites and password resets, and shortlist, booking and episode updates. Until then they come from the Get On A Pod mailbox under your workspace name.'

  return (
    <>
      <Card data-testid="gmail-connection-card" className="min-w-0 border-border/70 shadow-sm">
        <CardContent className="space-y-4 p-5 sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex min-w-0 items-start gap-3">
              <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${connected ? 'bg-emerald-50 text-emerald-700' : 'bg-muted text-muted-foreground'}`}>
                {query.isLoading ? <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" /> : <Mail className="h-5 w-5" aria-hidden="true" />}
              </span>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="font-semibold">Client email sender</h3>
                  {connected && <Badge variant="outline" className="border-emerald-200 bg-emerald-50 text-emerald-800">Connected</Badge>}
                  {needsReconnect && <Badge variant="outline" className="border-amber-300 bg-amber-50 text-amber-900">Reconnect needed</Badge>}
                </div>
                <p className="mt-1 max-w-prose text-sm text-muted-foreground">{summary}</p>
                {connected && connection?.connected_at && (
                  <p className="mt-0.5 text-xs text-muted-foreground">Connected {formatDate(connection.connected_at)}</p>
                )}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {query.error && (
                <Button type="button" variant="outline" className="min-h-11" onClick={() => void query.refetch()}>
                  <RefreshCw className="mr-2 h-4 w-4" aria-hidden="true" />Try again
                </Button>
              )}
              {connection && !connected && canConnect && !elsewhere && (
                <Button type="button" className="min-h-11" disabled={connectMutation.isPending || connectMutation.isSuccess} onClick={() => connectMutation.mutate()}>
                  {connectMutation.isPending || connectMutation.isSuccess
                    ? <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />
                    : <Mail className="mr-2 h-4 w-4" aria-hidden="true" />}
                  {needsReconnect ? 'Reconnect Gmail' : 'Connect Gmail'}
                </Button>
              )}
              {connection && !connected && canConnect && elsewhere && (
                <Button asChild className="min-h-11">
                  <a href={`${connection.connect_origin}/app/settings?section=integrations`}>
                    {needsReconnect ? 'Reconnect on getonapod.com' : 'Connect on getonapod.com'}
                  </a>
                </Button>
              )}
              {connection?.can_manage && (connected || needsReconnect) && (
                <Button type="button" variant="outline" className="min-h-11" onClick={() => setConfirmDisconnect(true)}>
                  Disconnect
                </Button>
              )}
            </div>
          </div>

          {connected && connection?.last_error === 'gmail_refused' && (
            <p className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
              <span>
                Gmail refused the most recent email{connection.last_error_at ? ` on ${formatDate(connection.last_error_at)}` : ''}, so it was sent from the Get On A Pod mailbox instead. This usually means the account reached its daily sending limit. Nothing needs to be done: the next email is tried from your address again.
              </span>
            </p>
          )}

          {connection && !connected && !connection.available && connection.can_manage && (
            <p className="text-sm text-muted-foreground">Connecting Gmail is not switched on yet.</p>
          )}
          {connection && !connected && !connection.can_manage && (
            <p className="text-sm text-muted-foreground">Only the workspace owner can connect Gmail.</p>
          )}
          {connection && !connected && canConnect && (
            <p className="text-xs text-muted-foreground">
              Google asks for one permission: to send email as you. Get On A Pod cannot read your inbox.
            </p>
          )}
        </CardContent>
      </Card>

      <AlertDialog open={confirmDisconnect} onOpenChange={setConfirmDisconnect}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Disconnect Gmail?</AlertDialogTitle>
            <AlertDialogDescription>
              Emails to your clients will be sent from the Get On A Pod mailbox under your workspace name. You can connect again at any time.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={disconnectMutation.isPending}>Keep connected</AlertDialogCancel>
            <AlertDialogAction
              disabled={disconnectMutation.isPending}
              onClick={(event) => {
                // Stay open until the request settles, so a failure is seen.
                event.preventDefault()
                disconnectMutation.mutate()
              }}
            >
              {disconnectMutation.isPending ? 'Disconnecting…' : 'Disconnect'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
