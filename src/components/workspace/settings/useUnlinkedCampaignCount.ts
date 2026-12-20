import { useQuery } from '@tanstack/react-query'
import { getWorkspaceCampaignOverview } from '@/services/workspaceCampaigns'

/** The sending platform's own status numbers, in words. */
export function providerCampaignStatusLabel(status: number): string {
  if (status === 1) return 'Active'
  if (status === 2) return 'Paused'
  if (status === 3) return 'Completed'
  if (status === 0) return 'Draft'
  return 'Needs attention'
}

/** The unlinked campaigns of a workspace, for the menu's badge. Shares the card's query. */
export function useUnlinkedCampaignCount(workspaceId: string, enabled = true): number {
  const { data } = useQuery({
    queryKey: ['workspace-client-campaigns', workspaceId, 'overview'],
    queryFn: () => getWorkspaceCampaignOverview(workspaceId),
    enabled: enabled && Boolean(workspaceId),
    retry: false,
    staleTime: 15_000,
  })
  if (!data?.integration?.connected) return 0
  return data.provider_campaigns.filter((campaign) => !campaign.mapped_client_id).length
}
