import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertTriangle, CheckCircle2, Loader2, Mail, RefreshCw, Send } from 'lucide-react'
import { toast } from 'sonner'
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { formatDate } from '@/lib/dates'
import {
  disconnectWorkspaceGmail,
  getWorkspaceGmailConnection,
  sendWorkspaceGmailTest,
  startWorkspaceGmailConnection,
  workspaceGmailQueryKey,
  type WorkspaceGmailConnection,
  type WorkspaceGmailTest,
} from '@/services/workspaceGmail'

interface WorkspaceGmailCardProps {
  workspaceId: string
}

/** What a finished test means, in the words of the person who pressed the button. */
function testOutcome(test: WorkspaceGmailTest, address: string): { ok: boolean; text: string } {
  if (test.status === 'sent' && test.sent_via === 'workspace_gmail') {
    return { ok: true, text: `Test sent from ${address} to ${address}. It should reach your inbox within a minute.` }
  }
  if (test.status === 'sent') {
    return { ok: false, text: 'The test was sent, but from the Get On A Pod mailbox rather than your address. Your connection is saved; sending from it is not working yet. Contact us and we will look into it.' }
  }
  if (test.status === 'not_connected') {
    return { ok: false, text: 'Google would not let us use this connection, so no test was sent. Reconnect Gmail and try again.' }
  }
  return { ok: false, text: 'The test email could not be sent. Try again in a minute.' }
}

/** Where a client's reply lands. The reply address in Client branding wins over the mailbox. */
function repliesLine(connection: WorkspaceGmailConnection, address: string): string {
  return connection.reply_to && connection.reply_to.toLowerCase() !== address.toLowerCase()
    ? `Replies go to ${connection.reply_to}, the reply address set in Client branding.`
    : `Replies come to ${address}.`
}

/**
 * The owner's own Gmail for the emails their clients receive.
 *
 * Without it those emails come from the Get On A Pod mailbox under the
 * agency's name. The card says which address is in use right now, because
 * "why did my client get an email from getonapod.com" is the question this
 * whole feature answers, and it has to be answerable by an admin as well as
 * by the owner who can change it.
 *
 * It stays off the page until connecting can actually be done, so nobody is
 * shown a feature with no way to use it.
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

  const testMutation = useMutation({
    mutationFn: () => sendWorkspaceGmailTest(workspaceId),
    // The test may have stamped a first send, or found the connection refused.
    onSettled: () => queryClient.invalidateQueries({ queryKey: workspaceGmailQueryKey(workspaceId) }),
  })

  const disconnectMutation = useMutation({
    mutationFn: () => disconnectWorkspaceGmail(workspaceId),
    onSuccess: async ({ revoked }) => {
      setConfirmDisconnect(false)
      testMutation.reset()
      await queryClient.invalidateQueries({ queryKey: workspaceGmailQueryKey(workspaceId) })
      if (revoked) {
        toast.success('Gmail disconnected. Client emails are sent from the Get On A Pod mailbox again.')
      } else {
        // Long enough to act on: it names a step only the owner can take.
        toast.success('Gmail disconnected here.', {
          description: 'To remove the permission at Google as well, open your Google Account, go to Security, then third-party access, and remove Get On A Pod.',
          duration: 20_000,
        })
      }
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : 'Gmail could not be disconnected.'),
  })

  const connection = query.data
  // Nothing to show until it is known, and nothing to show a workspace that
  // has no connection while connecting is not switched on.
  if (query.isLoading) return null
  if (connection && !connection.available && !connection.status) return null

  const connected = connection?.connected === true
  const needsReconnect = connection?.status === 'reconnect_needed'
  const address = connection?.google_email ?? 'your Gmail address'
  const isOwner = connection?.can_manage === true
  // Google only returns the browser to the platform's own address, so a
  // workspace open on its custom domain starts the connection from there.
  const elsewhere = Boolean(connection?.connect_origin)
    && typeof window !== 'undefined'
    && window.location.origin !== connection?.connect_origin
  const canConnect = isOwner && connection?.available === true
  const leaving = connectMutation.isPending || connectMutation.isSuccess
  const test = testMutation.data ? testOutcome(testMutation.data, address) : null

  const summary = query.error instanceof Error
    ? query.error.message
    : !connection
      ? 'The Gmail connection could not be loaded.'
      : connected
        ? isOwner
          ? `Emails to your clients are sent from ${address}, and each one appears in your Sent folder. ${repliesLine(connection, address)}`
          : `Emails to this workspace's clients are sent from ${address}, the owner's Gmail. ${repliesLine(connection, address)}`
        : needsReconnect
          ? isOwner
            ? `Google stopped accepting the connection to ${address}, so emails to your clients are going out from the Get On A Pod mailbox. Reconnect to send from your address again.`
            : `Google stopped accepting the connection to ${address}, so emails to this workspace's clients are going out from the Get On A Pod mailbox. Ask the workspace owner to reconnect it here.`
          : 'Send the emails your clients receive from your own address: onboarding invitations, portal invites and password resets, and shortlist, booking and episode updates. Until then they come from the Get On A Pod mailbox under your workspace name.'

  const connectControl = (label: string, variant: 'default' | 'outline' = 'default') => elsewhere ? (
    <Button asChild variant={variant} className="min-h-11">
      <a href={`${connection?.connect_origin}/app/settings?section=integrations`}>{label} on getonapod.com</a>
    </Button>
  ) : (
    <Button type="button" variant={variant} className="min-h-11" disabled={leaving} onClick={() => connectMutation.mutate()}>
      {leaving
        ? <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />
        : variant === 'default' ? <Mail className="mr-2 h-4 w-4" aria-hidden="true" /> : null}
      {leaving ? 'Opening Google…' : label}
    </Button>
  )

  return (
    <>
      <Card data-testid="gmail-connection-card" className="min-w-0 border-border/70 shadow-sm">
        <CardContent className="space-y-4 p-5 sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex min-w-0 items-start gap-3">
              <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${connected ? 'bg-emerald-50 text-emerald-700' : 'bg-muted text-muted-foreground'}`}>
                <Mail className="h-5 w-5" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="font-semibold">Client email sender</h3>
                  {connected && <Badge variant="outline" className="border-emerald-200 bg-emerald-50 text-emerald-800">Connected</Badge>}
                  {needsReconnect && <Badge variant="outline" className="border-amber-300 bg-amber-50 text-amber-900">Reconnect needed</Badge>}
                </div>
                <p className="mt-1 max-w-prose text-sm text-muted-foreground">{summary}</p>
                {connected && (
                  <p className="mt-1 text-xs text-muted-foreground">
                    {connection?.last_sent_at
                      ? `Last sent from this address ${formatDate(connection.last_sent_at)}.`
                      : isOwner
                        ? 'No email has gone out from this address yet. Send yourself a test to see it work.'
                        : 'No email has gone out from this address yet.'}
                  </p>
                )}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {query.error && (
                <Button type="button" variant="outline" className="min-h-11" onClick={() => void query.refetch()}>
                  <RefreshCw className="mr-2 h-4 w-4" aria-hidden="true" />Try again
                </Button>
              )}
              {connection && !connected && canConnect && connectControl(needsReconnect ? 'Reconnect Gmail' : 'Connect Gmail')}
              {connected && isOwner && (
                <Button type="button" className="min-h-11" disabled={testMutation.isPending} onClick={() => testMutation.mutate()}>
                  {testMutation.isPending
                    ? <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />
                    : <Send className="mr-2 h-4 w-4" aria-hidden="true" />}
                  {testMutation.isPending ? 'Sending…' : 'Send a test email'}
                </Button>
              )}
              {connected && canConnect && connectControl('Use a different account', 'outline')}
              {isOwner && (connected || needsReconnect) && (
                <Button type="button" variant="outline" className="min-h-11" onClick={() => setConfirmDisconnect(true)}>
                  Disconnect
                </Button>
              )}
            </div>
          </div>

          <div aria-live="polite">
            {testMutation.isError && (
              <p className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
                <span>{testMutation.error instanceof Error ? testMutation.error.message : 'The test email could not be sent.'}</span>
              </p>
            )}
            {test && (
              <p className={`flex items-start gap-2 rounded-lg border px-4 py-3 text-sm ${test.ok ? 'border-emerald-200 bg-emerald-50 text-emerald-950' : 'border-amber-300 bg-amber-50 text-amber-950'}`}>
                {test.ok
                  ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />
                  : <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />}
                <span>{test.text}</span>
              </p>
            )}
          </div>

          {connected && connection?.last_error === 'gmail_refused' && (
            <p className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
              <span>
                Gmail refused the most recent email{connection.last_error_at ? ` on ${formatDate(connection.last_error_at)}` : ''}, so it was sent from the Get On A Pod mailbox instead. This usually means the account reached its daily sending limit. Nothing needs to be done: the next email is tried from this address again.
              </span>
            </p>
          )}

          {connection && !connected && !isOwner && !needsReconnect && (
            <p className="text-sm text-muted-foreground">Only the workspace owner can connect Gmail.</p>
          )}

          {connection && !connected && canConnect && (
            <div className="rounded-lg border bg-muted/30 px-4 py-3 text-sm">
              <p className="font-medium">What happens when you connect</p>
              <ol className="mt-2 list-decimal space-y-1 pl-5 text-muted-foreground">
                <li>Google asks which account to use. Pick the address your clients know you by.</li>
                {!connection.google_verified && (
                  <li>Google may say it has not verified this app yet. Choose Advanced, then continue to Get On A Pod. That notice goes away once Google finishes its review.</li>
                )}
                <li>If Google shows a checkbox for sending email on your behalf, tick it, then continue.</li>
                <li>You come straight back here, and can send yourself a test.</li>
              </ol>
              <p className="mt-3 text-xs text-muted-foreground">
                Google is asked for one permission: to send email as you. Get On A Pod cannot read your inbox. Pitches to podcast hosts are not affected; they keep going through your sending platform.
              </p>
            </div>
          )}
        </CardContent>
      </Card>

      <AlertDialog open={confirmDisconnect} onOpenChange={setConfirmDisconnect}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Disconnect {connection?.google_email ?? 'Gmail'}?</AlertDialogTitle>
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
