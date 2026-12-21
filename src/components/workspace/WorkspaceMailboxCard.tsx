import { useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertTriangle, CheckCircle2, Loader2, Mail, RefreshCw, Send } from 'lucide-react'
import { toast } from 'sonner'
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { formatDate } from '@/lib/dates'
import { workspaceGmailQueryKey } from '@/services/workspaceGmail'
import {
  connectWorkspaceMailbox,
  disconnectWorkspaceMailbox,
  getWorkspaceMailboxConnection,
  sendWorkspaceMailboxTest,
  workspaceMailboxQueryKey,
  type WorkspaceMailboxConnection,
  type WorkspaceMailboxTest,
} from '@/services/workspaceMailbox'

interface WorkspaceMailboxCardProps {
  workspaceId: string
  /**
   * True when Connect Gmail is offered above this card. The card then
   * introduces itself as the alternative rather than as the feature.
   */
  besideGmail?: boolean
}

/** What a finished test means, in the words of the person who pressed the button. */
function testOutcome(test: WorkspaceMailboxTest, address: string): { ok: boolean; text: string } {
  if (test.status === 'sent') {
    return { ok: true, text: `Test sent from ${address} to ${address}. It should reach your inbox within a minute.` }
  }
  if (test.status === 'unknown') {
    return { ok: false, text: 'Your mail server stopped answering before it confirmed the test. Check your inbox; if nothing arrives in a few minutes, send another.' }
  }
  if (test.status === 'not_connected') {
    return { ok: false, text: 'This mailbox is not in use right now, so no test was sent. Update the password and try again.' }
  }
  if (test.reason === 'auth_refused') {
    return { ok: false, text: 'Your mail server no longer accepts the saved password, so no test was sent. Update the password to send from this address again.' }
  }
  if (test.reason === 'smtp_refused') {
    return { ok: false, text: 'Your mail server refused the test email. This is usually a sending limit; try again later, or ask your mail provider.' }
  }
  return { ok: false, text: 'Your mail server could not be reached, so no test was sent. Try again in a minute.' }
}

/** Where a client's reply lands. The reply address in Email & booking wins over the mailbox. */
function repliesLine(connection: WorkspaceMailboxConnection, address: string): string {
  return connection.reply_to && connection.reply_to.toLowerCase() !== address.toLowerCase()
    ? `Replies go to ${connection.reply_to}, the reply address set in Email & booking.`
    : `Replies come to ${address}.`
}

/**
 * The owner's own mailbox when it is not Gmail, for the emails their clients
 * receive: the address from their web host or mail provider.
 *
 * Connect Gmail is a sign-in with Google. This is the other way in: the
 * outgoing mail server, the username and the password, checked against the
 * server before anything is saved, so the owner learns here, not from a
 * client, that a detail is wrong.
 */
export const WorkspaceMailboxCard = ({ workspaceId, besideGmail = false }: WorkspaceMailboxCardProps) => {
  const queryClient = useQueryClient()
  const [formOpen, setFormOpen] = useState(false)
  const [confirmDisconnect, setConfirmDisconnect] = useState(false)
  const [fromEmail, setFromEmail] = useState('')
  const [host, setHost] = useState('')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')

  const query = useQuery({
    queryKey: workspaceMailboxQueryKey(workspaceId),
    queryFn: () => getWorkspaceMailboxConnection(workspaceId),
    enabled: Boolean(workspaceId),
    retry: false,
    staleTime: 15_000,
  })
  const connection = query.data

  const refresh = () => Promise.all([
    queryClient.invalidateQueries({ queryKey: workspaceMailboxQueryKey(workspaceId) }),
    // The Gmail card steps aside while this mailbox is connected.
    queryClient.invalidateQueries({ queryKey: workspaceGmailQueryKey(workspaceId) }),
    queryClient.invalidateQueries({ queryKey: ['setup-checklist', workspaceId, 'client-mailbox'] }),
  ])

  const connectMutation = useMutation({
    mutationFn: () => connectWorkspaceMailbox(workspaceId, {
      host: host.trim(),
      // Most mailboxes sign in with their own address.
      username: username.trim() || fromEmail.trim(),
      password,
      fromEmail: fromEmail.trim(),
    }),
    onSuccess: async ({ from_email }) => {
      setFormOpen(false)
      setPassword('')
      testMutation.reset()
      await refresh()
      toast.success(`Connected. Client emails are now sent from ${from_email ?? 'your address'}.`)
    },
  })

  const testMutation = useMutation({
    mutationFn: () => sendWorkspaceMailboxTest(workspaceId),
    // The test may have stamped a first send, or found the password refused.
    onSettled: () => queryClient.invalidateQueries({ queryKey: workspaceMailboxQueryKey(workspaceId) }),
  })

  const disconnectMutation = useMutation({
    mutationFn: () => disconnectWorkspaceMailbox(workspaceId),
    onSuccess: async () => {
      setConfirmDisconnect(false)
      setFormOpen(false)
      testMutation.reset()
      await refresh()
      toast.success('Mailbox disconnected. Client emails are sent from the Get On A Pod mailbox again, and the saved password has been deleted.')
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : 'The mailbox could not be disconnected.'),
  })

  if (query.isLoading) return null
  const connected = connection?.connected === true
  const needsReconnect = connection?.status === 'reconnect_needed'
  const isOwner = connection?.can_manage === true
  // A workspace sends from one mailbox. While Gmail is connected, that card
  // is the one to use; and somebody who cannot connect has nothing to do here.
  if (connection && !connection.status && (connection.gmail_connected || !isOwner)) return null

  const address = connection?.from_email ?? 'your address'
  const test = testMutation.data ? testOutcome(testMutation.data, address) : null

  const openForm = () => {
    // Everything but the password, which is never sent back to the browser.
    setFromEmail(connection?.from_email ?? '')
    setHost(connection?.host ?? '')
    setUsername(connection?.username && connection.username !== connection.from_email ? connection.username : '')
    setPassword('')
    connectMutation.reset()
    setFormOpen(true)
  }

  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (!connectMutation.isPending) connectMutation.mutate()
  }

  const title = connection?.status || !besideGmail ? 'Client email sender' : 'Not on Gmail?'
  const summary = query.error instanceof Error
    ? query.error.message
    : !connection
      ? 'The mailbox connection could not be loaded.'
      : connected
        ? isOwner
          ? `Emails to your clients are sent from ${address}, through ${connection.host ?? 'your mail server'}. ${repliesLine(connection, address)}`
          : `Emails to this workspace's clients are sent from ${address}, the owner's mailbox. ${repliesLine(connection, address)}`
        : needsReconnect
          ? isOwner
            ? `Your mail server stopped accepting the saved password for ${address}, so emails to your clients are going out from the Get On A Pod mailbox. Update the password to send from your address again.`
            : `The mail server stopped accepting the saved password for ${address}, so emails to this workspace's clients are going out from the Get On A Pod mailbox. Ask the workspace owner to update it here.`
          : besideGmail
            ? 'If your email is with your web host or another mail provider, connect that mailbox instead. Client emails are then sent from your own address through your provider\'s mail server.'
            : 'Send the emails your clients receive from your own address: onboarding invitations, portal invites and password resets, and shortlist, booking and episode updates. Until then they come from the Get On A Pod mailbox under your workspace name.'

  return (
    <>
      <Card data-testid="mailbox-connection-card" className="min-w-0 border-border/70 shadow-sm">
        <CardContent className="space-y-4 p-5 sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex min-w-0 items-start gap-3">
              <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${connected ? 'bg-emerald-50 text-emerald-700' : 'bg-muted text-muted-foreground'}`}>
                <Mail className="h-5 w-5" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="font-semibold">{title}</h3>
                  {connected && <Badge variant="outline" className="border-emerald-200 bg-emerald-50 text-emerald-800">Connected</Badge>}
                  {needsReconnect && <Badge variant="outline" className="border-amber-300 bg-amber-50 text-amber-900">Password needed</Badge>}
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
              {connection && !connection.status && isOwner && !formOpen && (
                <Button type="button" variant={besideGmail ? 'outline' : 'default'} className="min-h-11" onClick={openForm}>
                  Connect another mailbox
                </Button>
              )}
              {connected && isOwner && (
                <Button type="button" className="min-h-11" disabled={testMutation.isPending} onClick={() => testMutation.mutate()}>
                  {testMutation.isPending
                    ? <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />
                    : <Send className="mr-2 h-4 w-4" aria-hidden="true" />}
                  {testMutation.isPending ? 'Sending…' : 'Send a test email'}
                </Button>
              )}
              {isOwner && connection?.status && !formOpen && (
                <Button type="button" variant={needsReconnect ? 'default' : 'outline'} className="min-h-11" onClick={openForm}>
                  {needsReconnect ? 'Update password' : 'Change settings'}
                </Button>
              )}
              {isOwner && connection?.status && (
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

          {connected && (connection?.last_error === 'smtp_refused' || connection?.last_error === 'smtp_unreachable') && (
            <p className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
              <span>
                {connection.last_error === 'smtp_refused'
                  ? `Your mail server refused the most recent email${connection.last_error_at ? ` on ${formatDate(connection.last_error_at)}` : ''}, so it was sent from the Get On A Pod mailbox instead. This usually means the mailbox reached a sending limit. `
                  : `Your mail server could not be reached for the most recent email${connection.last_error_at ? ` on ${formatDate(connection.last_error_at)}` : ''}, so it was sent from the Get On A Pod mailbox instead. `}
                Nothing needs to be done: the next email is tried from this address again.
              </span>
            </p>
          )}

          {formOpen && isOwner && (
            <form onSubmit={submit} className="space-y-4 rounded-lg border bg-muted/30 px-4 py-4" aria-label="Connect another mailbox">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="mailbox-from-email">Your email address</Label>
                  <Input
                    id="mailbox-from-email"
                    type="email"
                    inputMode="email"
                    autoComplete="email"
                    required
                    maxLength={254}
                    placeholder="you@youragency.com"
                    value={fromEmail}
                    onChange={(event) => setFromEmail(event.target.value)}
                  />
                  <p className="text-xs text-muted-foreground">The address your clients will see these emails come from.</p>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="mailbox-host">Outgoing mail server</Label>
                  <Input
                    id="mailbox-host"
                    required
                    maxLength={260}
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    placeholder="mail.youragency.com"
                    value={host}
                    onChange={(event) => setHost(event.target.value)}
                  />
                  <p className="text-xs text-muted-foreground">Listed as the SMTP or outgoing server in your mail provider’s settings.</p>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="mailbox-username">Username</Label>
                  <Input
                    id="mailbox-username"
                    maxLength={320}
                    autoComplete="username"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    placeholder={fromEmail.trim() || 'Usually your email address'}
                    value={username}
                    onChange={(event) => setUsername(event.target.value)}
                  />
                  <p className="text-xs text-muted-foreground">Leave empty if you sign in with your email address.</p>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="mailbox-password">Mailbox password</Label>
                  <Input
                    id="mailbox-password"
                    type="password"
                    required
                    maxLength={1024}
                    autoComplete="off"
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                  />
                  <p className="text-xs text-muted-foreground">The password for this mailbox, or an app password if your provider uses them.</p>
                </div>
              </div>

              <div aria-live="polite">
                {connectMutation.isError && (
                  <p className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
                    <span>{connectMutation.error instanceof Error ? connectMutation.error.message : 'The mailbox could not be connected.'}</span>
                  </p>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <Button type="submit" className="min-h-11" disabled={connectMutation.isPending}>
                  {connectMutation.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />}
                  {connectMutation.isPending ? 'Signing in to your mail server…' : 'Connect mailbox'}
                </Button>
                <Button type="button" variant="ghost" className="min-h-11" disabled={connectMutation.isPending} onClick={() => setFormOpen(false)}>
                  Cancel
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">
                We sign in to your mail server once to check these details before saving them. The connection uses your provider’s SSL port, 465. Your password is stored encrypted and is used only to send these emails; we never sign in to read your mail. Pitches to podcast hosts are not affected; they keep going through your sending platform.
              </p>
            </form>
          )}
        </CardContent>
      </Card>

      <AlertDialog open={confirmDisconnect} onOpenChange={setConfirmDisconnect}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Disconnect {connection?.from_email ?? 'this mailbox'}?</AlertDialogTitle>
            <AlertDialogDescription>
              Emails to your clients will be sent from the Get On A Pod mailbox under your workspace name, and the saved password is deleted. You can connect again at any time.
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
