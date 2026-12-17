import { useId, useState } from 'react'
import { Search, SlidersHorizontal } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { cn } from '@/lib/utils'
import type { WorkspaceRecentReply } from '@/services/workspaceCampaigns'
import { ReplyListItem } from '@/components/workspace/replies/ReplyListItem'
import { replyKey, type ReplySort, type ReplyView } from '@/components/workspace/replies/repliesModel'

interface ReplyQueueProps {
  replies: WorkspaceRecentReply[]
  shown: number
  onShowMore: () => void
  selectedKey: string | null
  onSelect: (reply: WorkspaceRecentReply) => void
  isSaved: (reply: WorkspaceRecentReply) => boolean
  isTeam: (reply: WorkspaceRecentReply) => boolean
  search: string
  onSearch: (value: string) => void
  includeAutomatic: boolean
  onIncludeAutomatic: (value: boolean) => void
  automaticCount: number
  sort: ReplySort
  onSort: (value: ReplySort) => void
  view: ReplyView
  /** No reply exists at all, before any filter. */
  inboxEmpty: boolean
  onReset: () => void
}

export const ReplyQueue = ({
  replies, shown, onShowMore, selectedKey, onSelect, isSaved, isTeam, search, onSearch,
  includeAutomatic, onIncludeAutomatic, automaticCount, sort, onSort, view, inboxEmpty, onReset,
}: ReplyQueueProps) => {
  const [filtersOpen, setFiltersOpen] = useState(false)
  const filtersId = useId()
  const filtered = includeAutomatic || sort !== 'newest'

  return (
    <section aria-label="Conversation list" className="flex min-h-0 flex-col lg:border-r">
      <div className="flex gap-2 px-4 pb-2.5 pt-4">
        <div className="relative min-w-0 flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <Input
            type="search"
            aria-label="Search replies"
            value={search}
            onChange={(event) => onSearch(event.target.value)}
            placeholder="Search conversations"
            className="bg-muted/30 pl-9"
          />
        </div>
        <Button
          type="button"
          variant="outline"
          size="icon"
          aria-label="Filter replies"
          title="Filter replies"
          aria-expanded={filtersOpen}
          aria-controls={filtersId}
          onClick={() => setFiltersOpen((open) => !open)}
          className={cn((filtersOpen || filtered) && 'bg-primary/10 text-primary')}
        >
          <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
        </Button>
      </div>
      <div id={filtersId} hidden={!filtersOpen} className="mx-4 mb-1.5 space-y-3 rounded-lg bg-muted/50 p-3 text-sm">
        <div className="flex items-center gap-2">
          <Checkbox id={`${filtersId}-auto`} checked={includeAutomatic} onCheckedChange={(value) => onIncludeAutomatic(value === true)} />
          <Label htmlFor={`${filtersId}-auto`} className="font-normal">
            Include automatic replies{automaticCount > 0 ? ` (${automaticCount})` : ''}
          </Label>
        </div>
        <div className="flex items-center gap-2">
          <span id={`${filtersId}-sort`}>Sort by</span>
          <Select value={sort} onValueChange={(value) => onSort(value as ReplySort)}>
            <SelectTrigger className="h-8 w-40 bg-background" aria-labelledby={`${filtersId}-sort`}><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="newest">Newest first</SelectItem>
              <SelectItem value="oldest">Oldest first</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>
      <div className="flex items-center justify-between px-4 pb-2.5 pt-1.5 text-[13px] text-muted-foreground">
        <strong className="font-semibold text-foreground/80" aria-live="polite">
          {replies.length} conversation{replies.length === 1 ? '' : 's'}
        </strong>
        <span>{sort === 'newest' ? 'Newest first' : 'Oldest first'}</span>
      </div>
      <div className="min-h-0 flex-1 lg:overflow-auto">
        {replies.length === 0 ? (
          <div className="px-5 py-7 text-sm text-muted-foreground">
            <p className="font-semibold text-foreground">
              {inboxEmpty
                ? 'No replies yet'
                : view === 'in_relationships' ? 'No saved hosts in this view' : 'No matching conversations'}
            </p>
            <p className="mt-1">
              {inboxEmpty
                ? 'When a host answers a campaign assigned to a client, it shows here.'
                : view === 'in_relationships' ? 'Add a host from a conversation to find them here.' : 'Try another search, view or client.'}
            </p>
            {!inboxEmpty && <Button type="button" variant="outline" size="sm" className="mt-3" onClick={onReset}>Show all replies</Button>}
          </div>
        ) : (
          <ul aria-label="Replies">
            {replies.slice(0, shown).map((reply) => (
              <ReplyListItem
                key={replyKey(reply)}
                reply={reply}
                selected={replyKey(reply) === selectedKey}
                saved={isSaved(reply)}
                team={isTeam(reply)}
                onSelect={onSelect}
              />
            ))}
          </ul>
        )}
        {replies.length > shown && (
          <div className="border-t p-3">
            <Button type="button" variant="outline" className="w-full" onClick={onShowMore}>
              Show more ({replies.length - shown} left)
            </Button>
          </div>
        )}
      </div>
    </section>
  )
}
