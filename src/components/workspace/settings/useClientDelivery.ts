import { useQuery } from '@tanstack/react-query'
import type { PreviewDelivery } from '@/components/workspace/settings/preview/previewTypes'
import { getWorkspaceGmailConnection, workspaceGmailQueryKey } from '@/services/workspaceGmail'
import { getWorkspaceMailboxConnection, workspaceMailboxQueryKey } from '@/services/workspaceMailbox'
import { getWorkspaceOwnDomain, workspaceOwnDomainQueryKey } from '@/services/workspaceOwnDomain'

interface UseClientDeliveryOptions {
  workspaceId: string
  /** The name client emails are signed with: the workspace's own. */
  senderName: string
  /** The reply address as drafted, or empty. */
  replyTo: string
  /** Who replies reach while no address is set. */
  ownerEmail: string | null
}

/**
 * Where client pages and client emails come from at the moment: the address
 * links are on and the mailbox that sends. Read from the same queries the
 * domain and Gmail cards use, so the preview and those cards cannot disagree
 * and no extra request is made for it.
 */
export function useClientDelivery({ workspaceId, senderName, replyTo, ownerEmail }: UseClientDeliveryOptions): PreviewDelivery {
  const domainQuery = useQuery({
    queryKey: workspaceOwnDomainQueryKey(workspaceId),
    queryFn: () => getWorkspaceOwnDomain(workspaceId),
    enabled: Boolean(workspaceId),
    retry: false,
    staleTime: 15_000,
  })
  const gmailQuery = useQuery({
    queryKey: workspaceGmailQueryKey(workspaceId),
    queryFn: () => getWorkspaceGmailConnection(workspaceId),
    enabled: Boolean(workspaceId),
    retry: false,
    staleTime: 15_000,
  })
  const mailboxQuery = useQuery({
    queryKey: workspaceMailboxQueryKey(workspaceId),
    queryFn: () => getWorkspaceMailboxConnection(workspaceId),
    enabled: Boolean(workspaceId),
    retry: false,
    staleTime: 15_000,
  })
  const live = domainQuery.data?.domains.find((domain) => domain.status === 'active' && domain.is_primary)
  return {
    host: live?.hostname ?? domainQuery.data?.platform_host ?? 'getonapod.com',
    customDomain: Boolean(live),
    senderName,
    senderAddress: gmailQuery.data?.connected
      ? gmailQuery.data.google_email
      : mailboxQuery.data?.connected ? mailboxQuery.data.from_email : null,
    replyTo: replyTo.trim() || ownerEmail,
  }
}
