import { Badge } from '@/components/ui/badge'
import type { WorkspaceRecentReply } from '@/services/workspaceCampaigns'

interface ReplyTagsProps {
  reply: WorkspaceRecentReply
  team: boolean
}

/**
 * Only the classifications the sending platform actually gives us. Anything
 * else (no flag, or a value we do not know) shows no tag rather than a guess.
 */
export const ReplyTags = ({ reply, team }: ReplyTagsProps) => (
  <>
    {team && <Badge variant="outline" className="h-5 px-1.5 text-[11px] font-semibold">Your team</Badge>}
    {!team && reply.interested === true && (
      <Badge variant="outline" className="h-5 border-emerald-200 bg-emerald-50 px-1.5 text-[11px] font-semibold text-emerald-800">Interested</Badge>
    )}
    {reply.automated && <Badge variant="secondary" className="h-5 px-1.5 text-[11px] font-semibold">Automatic</Badge>}
  </>
)
