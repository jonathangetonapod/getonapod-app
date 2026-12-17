import { CONVERSATION_STATUS_LABELS } from '@/lib/campaignConversations'
import type { CampaignConversationStatus } from '@/services/workspaceCampaigns'

const TONES: Record<CampaignConversationStatus, string> = {
  needs_reply: 'bg-[#fff0ce] text-[#79500c]',
  waiting_on_host: 'bg-[#ece8fc] text-[#503a9b]',
  closed: 'bg-[#eeeff2] text-[#51555f]',
  unresolved: 'border border-dashed border-slate-300 bg-white text-slate-600',
}

export const ConversationStatusTag = ({ status }: { status: CampaignConversationStatus }) => (
  <span className={`inline-flex items-center whitespace-nowrap rounded-md px-2 py-0.5 text-xs font-semibold ${TONES[status]}`}>
    {CONVERSATION_STATUS_LABELS[status]}
  </span>
)
