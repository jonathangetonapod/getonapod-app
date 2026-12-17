import { Check } from 'lucide-react'
import { cn } from '@/lib/utils'
import { splitReplyBody } from '@/lib/replyBody'
import type { WorkspaceRecentReply } from '@/services/workspaceCampaigns'
import { ReplyCover } from '@/components/workspace/replies/ReplyCover'
import { ReplyTags } from '@/components/workspace/replies/ReplyTags'
import { formatShortReceived, replyKey, replySender, replyTitle } from '@/components/workspace/replies/repliesModel'

interface ReplyListItemProps {
  reply: WorkspaceRecentReply
  selected: boolean
  saved: boolean
  team: boolean
  onSelect: (reply: WorkspaceRecentReply) => void
}

export const ReplyListItem = ({ reply, selected, saved, team, onSelect }: ReplyListItemProps) => {
  const title = replyTitle(reply)
  const preview = splitReplyBody(reply.body_text).latest || 'No text in this reply.'
  return (
    <li className="border-t first:border-t-0">
      <button
        type="button"
        data-reply-key={replyKey(reply)}
        aria-current={selected ? 'true' : undefined}
        onClick={() => onSelect(reply)}
        className={cn(
          'relative block w-full px-4 py-3.5 text-left transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring',
          selected && 'bg-primary/5 shadow-[inset_3px_0_0_hsl(var(--primary))] hover:bg-primary/5',
        )}
      >
        <span className="flex items-center gap-3">
          <ReplyCover title={title} />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[15px] font-semibold tracking-tight">{title}</span>
            <span className="block truncate text-[13px] text-muted-foreground">{replySender(reply)}</span>
          </span>
          <time dateTime={reply.received_at ?? undefined} className="self-start whitespace-nowrap text-xs text-muted-foreground">
            {formatShortReceived(reply.received_at)}
          </time>
        </span>
        <span className="mb-2 mt-1.5 block truncate text-sm text-foreground/80">{preview}</span>
        <span className="flex flex-wrap items-center gap-2 text-[13px] text-muted-foreground">
          <ReplyTags reply={reply} team={team} />
          <span className="truncate">{reply.client.name}</span>
          {saved && (
            <span className="inline-flex items-center gap-1 text-emerald-700">
              <Check className="h-3.5 w-3.5" aria-hidden="true" />In Relationships
            </span>
          )}
        </span>
      </button>
    </li>
  )
}
