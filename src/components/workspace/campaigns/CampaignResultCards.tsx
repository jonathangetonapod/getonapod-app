import { MessageSquare, Star, Users, type LucideIcon } from 'lucide-react'
import { contactReplyRate, formatRate } from '@/lib/campaignConversations'
import type { WorkspaceClientCampaign } from '@/services/workspaceCampaigns'

interface ResultCardProps {
  icon: LucideIcon
  label: string
  value: number | null
  note: string
  accent?: boolean
}

const ResultCard = ({ icon: Icon, label, value, note, accent }: ResultCardProps) => (
  <div className={`min-w-0 rounded-xl border p-3 sm:p-4 ${accent ? 'border-[#d6c9fb] bg-[#f0ebff]' : 'border-border bg-card'}`}>
    <p className={`flex items-center gap-2 text-xs font-semibold sm:text-sm ${accent ? 'text-[#463580]' : 'text-muted-foreground'}`}>
      <Icon className="hidden h-4 w-4 shrink-0 text-primary sm:block" aria-hidden="true" />
      <span className="min-w-0 break-words leading-tight">{label}</span>
    </p>
    <p className={`mt-1 text-3xl font-semibold tabular-nums tracking-tight sm:text-4xl ${accent ? 'text-[#463580]' : ''}`}>
      {value === null ? '—' : value.toLocaleString()}
    </p>
    <p className="mt-0.5 text-xs text-muted-foreground">{note}</p>
  </div>
)

interface CampaignResultCardsProps {
  campaign: WorkspaceClientCampaign | null
  /** False until the provider's totals have been read at least once. */
  available: boolean
  providerLabel: string
}

/**
 * The provider's own lifetime totals for this campaign. Hosts contacted is
 * distinct people, not emails; the reply rate divides distinct repliers by
 * it; opportunities is the provider's count. Unavailable reads as a dash.
 */
export const CampaignResultCards = ({ campaign, available, providerLabel }: CampaignResultCardsProps) => {
  const analytics = available ? campaign?.analytics : null
  const rate = available ? contactReplyRate(campaign) : null
  return (
    <div className="grid grid-cols-3 gap-2 sm:gap-3" role="group" aria-label="Campaign results">
      <ResultCard
        icon={Users}
        label="Hosts contacted"
        value={analytics ? analytics.contacted_count : null}
        note={analytics ? 'Unique people, not emails' : `Available after ${providerLabel} sync`}
      />
      <ResultCard
        icon={MessageSquare}
        label="Replies"
        value={analytics ? analytics.reply_count_unique : null}
        note={rate === null ? 'No contacts yet' : `${formatRate(rate)} of hosts contacted replied`}
      />
      <ResultCard
        icon={Star}
        label="Opportunities"
        value={analytics ? analytics.total_opportunities ?? null : null}
        note={`As ${providerLabel} reports them`}
        accent
      />
    </div>
  )
}
