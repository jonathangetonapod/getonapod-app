import { useQuery } from '@tanstack/react-query'
import { MailWarning } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { getWorkspaceGmailConnection, workspaceGmailQueryKey } from '@/services/workspaceGmail'

/*
 * One read shared with the settings card. Slow to go stale: these sit on
 * pages people open all day, and the state changes a few times a year.
 */
function useGmailConnection(workspaceId: string, enabled: boolean) {
  return useQuery({
    queryKey: workspaceGmailQueryKey(workspaceId),
    queryFn: () => getWorkspaceGmailConnection(workspaceId),
    enabled: enabled && Boolean(workspaceId),
    retry: false,
    staleTime: 5 * 60_000,
  })
}

interface GmailReconnectBannerProps {
  workspaceId: string
  /** The settings page for this workspace, without a query string. */
  settingsHref: string
  /** Owners and admins only: nobody else can read the connection. */
  enabled: boolean
}

/**
 * Says, where the work happens, that client emails have gone back to the
 * platform address. The connection can only be mended in settings, and nobody
 * opens settings to find out whether something broke.
 */
export const GmailReconnectBanner = ({ workspaceId, settingsHref, enabled }: GmailReconnectBannerProps) => {
  const { data } = useGmailConnection(workspaceId, enabled)
  if (data?.status !== 'reconnect_needed') return null
  const address = data.google_email ?? 'your Gmail address'
  return (
    <Alert className="border-amber-200 bg-amber-50 text-amber-900">
      <MailWarning className="h-4 w-4" />
      <AlertTitle>Client emails are not coming from {address}</AlertTitle>
      <AlertDescription className="space-y-3">
        <p>
          Google stopped accepting the Gmail connection, so emails to your clients are going out from the Get On A Pod mailbox until it is reconnected.
          {data.can_manage ? '' : ' Only the workspace owner can reconnect it.'}
        </p>
        {data.can_manage && (
          <Button asChild size="sm" className="h-8">
            <Link to={`${settingsHref}?section=integrations`}>Reconnect Gmail</Link>
          </Button>
        )}
      </AlertDescription>
    </Alert>
  )
}

interface GmailSenderHintProps {
  workspaceId: string
  /** The Integrations section of this workspace's settings. */
  integrationsHref: string
}

/**
 * Beside the reply address, which is where an owner goes to change what a
 * client sees on an email: says which address those emails come from, and
 * that it can be their own. Silent until connecting is possible.
 */
export const GmailSenderHint = ({ workspaceId, integrationsHref }: GmailSenderHintProps) => {
  const { data } = useGmailConnection(workspaceId, true)
  if (!data || (!data.available && !data.status)) return null
  return (
    <p data-testid="gmail-sender-hint" className="text-sm text-muted-foreground">
      {data.connected
        ? `Emails to your clients are sent from ${data.google_email ?? 'the connected Gmail address'}. `
        : 'Emails to your clients are sent from the Get On A Pod mailbox under your agency name. '}
      <Link className="font-medium text-foreground underline underline-offset-2" to={integrationsHref}>
        {data.connected ? 'Manage in Integrations' : data.can_manage ? 'Send them from your own address' : 'See Integrations'}
      </Link>
    </p>
  )
}
