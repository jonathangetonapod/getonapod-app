import type { ReactNode } from 'react'
import { Eye, KeyRound, Link as LinkIcon, Loader2, Mail, Power } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'

export interface ClientPortalAccessState {
  name: string
  email: string | null
  portal_access_enabled: boolean
  password_set_at: string | null
  password_set_source?: 'client' | 'agency' | null
  portal_last_login_at: string | null
  portal_invitation_sent_at?: string | null
}

export type ClientPortalBusyAction = 'open' | 'copy' | 'email' | 'enable' | null

interface ClientPortalAccessCardProps {
  client: ClientPortalAccessState
  /** Owners and platform admins manage portal access; everyone else reads. */
  canManage: boolean
  busy: ClientPortalBusyAction
  onOpenPortal: () => void
  onCopySetupLink: () => void
  onEmailSetupLink: () => void
  onSetPassword: () => void
  onEnable: () => void
  formatDate: (value: string | null | undefined) => string
  formatDateTime: (value: string | null | undefined) => string
}

type PortalStage = 'no_email' | 'off' | 'awaiting_password' | 'ready' | 'active'

function portalStage(client: ClientPortalAccessState): PortalStage {
  if (!client.email?.trim()) return 'no_email'
  if (!client.portal_access_enabled) return 'off'
  if (client.portal_last_login_at) return 'active'
  if (client.password_set_at) return 'ready'
  return 'awaiting_password'
}

const STAGE_BADGES: Record<PortalStage, { label: string; className?: string }> = {
  no_email: { label: 'Needs an email', className: 'border-amber-200 bg-amber-50 text-amber-900' },
  off: { label: 'Off' },
  awaiting_password: { label: 'Waiting for client', className: 'border-sky-200 bg-sky-50 text-sky-800' },
  ready: { label: 'Ready', className: 'border-emerald-200 bg-emerald-50 text-emerald-800' },
  active: { label: 'In use', className: 'border-emerald-200 bg-emerald-50 text-emerald-800' },
}

function Row({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 border-b py-3 last:border-b-0">
      <span className="text-sm text-muted-foreground">{label}</span>
      <span className="max-w-[65%] break-words text-right text-sm font-medium">{value}</span>
    </div>
  )
}

/*
 * One card for everything about the client's portal: whether it can be used
 * yet, what the client still has to do, and the way in for the agency. A
 * portal comes with the client; the client chooses the password through a
 * setup link, so the agency never has to handle it.
 */
export const ClientPortalAccessCard = ({
  client,
  canManage,
  busy,
  onOpenPortal,
  onCopySetupLink,
  onEmailSetupLink,
  onSetPassword,
  onEnable,
  formatDate,
  formatDateTime,
}: ClientPortalAccessCardProps) => {
  const stage = portalStage(client)
  const badge = STAGE_BADGES[stage]
  const anyBusy = busy !== null

  const summary: Record<PortalStage, string> = {
    no_email: `Add ${client.name}'s email to the client record. The email is their portal login.`,
    off: 'The portal is switched off for this client. Turn it on, then send a setup link.',
    awaiting_password: `The portal is ready. ${client.name} has not chosen a password yet. Send a setup link so they can.`,
    ready: `${client.name} can sign in. They have not signed in yet.`,
    active: `${client.name} signs in to the portal with their email.`,
  }

  const passwordValue = client.password_set_at
    ? `${client.password_set_source === 'client' ? 'Set by client' : 'Set by your team'} ${formatDate(client.password_set_at)}`
    : 'Not set yet'

  return (
    <Card>
      <CardHeader className="flex flex-row items-start justify-between gap-3 space-y-0">
        <div className="space-y-1.5">
          <CardTitle>Portal access</CardTitle>
          <CardDescription>Where {client.name} follows bookings, outreach and resources.</CardDescription>
        </div>
        <Badge variant="outline" className={`shrink-0 ${badge.className ?? ''}`}>{badge.label}</Badge>
      </CardHeader>
      <CardContent>
        <p className="mb-2 text-sm leading-6 text-muted-foreground">{summary[stage]}</p>
        <Row label="Login email" value={client.email || 'None'} />
        <Row label="Password" value={passwordValue} />
        {client.portal_invitation_sent_at && <Row label="Setup email sent" value={formatDate(client.portal_invitation_sent_at)} />}
        <Row label="Last sign-in" value={client.portal_last_login_at ? formatDateTime(client.portal_last_login_at) : 'Never'} />

        {!canManage ? (
          <div className="mt-5 rounded-xl border bg-muted/30 p-4 text-sm leading-6 text-muted-foreground">
            Only the workspace owner can open or manage this client's portal.
          </div>
        ) : stage === 'no_email' ? null : (
          <div className="mt-5 space-y-3 rounded-xl border bg-muted/30 p-4">
            {stage === 'off' ? (
              <Button type="button" className="w-full" disabled={anyBusy} onClick={onEnable}>
                {busy === 'enable' ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Power className="mr-2 h-4 w-4" />}
                Turn on portal
              </Button>
            ) : (
              <Button type="button" className="w-full" disabled={anyBusy} onClick={onOpenPortal}>
                {busy === 'open' ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Eye className="mr-2 h-4 w-4" />}
                Open portal as client
              </Button>
            )}
            <div className="space-y-2 border-t pt-3">
              <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                {client.password_set_at ? 'Sign-in' : 'Get them in'}
              </p>
              <Button type="button" variant="outline" className="w-full" disabled={anyBusy} onClick={onSetPassword}>
                <KeyRound className="mr-2 h-4 w-4" />
                {client.password_set_at ? 'Change portal password' : 'Set up login for them'}
              </Button>
              <p className="text-xs leading-5 text-muted-foreground">
                {client.password_set_at
                  ? 'Sets a new password and gives you a sign-in message to send. Their current password stops working.'
                  : 'You set the password, then copy one message with their sign-in link, email and password.'}
              </p>
            </div>
            <div className="space-y-2 border-t pt-3">
              <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Or let them choose a password</p>
              <div className="grid gap-2 sm:grid-cols-2">
                <Button type="button" variant="outline" disabled={anyBusy} onClick={onCopySetupLink}>
                  {busy === 'copy' ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <LinkIcon className="mr-2 h-4 w-4" />}
                  Copy setup link
                </Button>
                <Button type="button" variant="outline" disabled={anyBusy} onClick={onEmailSetupLink}>
                  {busy === 'email' ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Mail className="mr-2 h-4 w-4" />}
                  Email setup link
                </Button>
              </div>
              <p className="text-xs leading-5 text-muted-foreground">
                The link lasts 7 days and a new one cancels the last. Passwords can't be viewed after they are saved.
              </p>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  )
}
