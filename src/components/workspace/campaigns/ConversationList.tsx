import { forwardRef } from 'react'
import { AlertCircle, HelpCircle, PenLine } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { Switch } from '@/components/ui/switch'
import { ConversationStatusTag } from '@/components/workspace/campaigns/ConversationStatusTag'
import { coverFor, formatShortReceived } from '@/components/workspace/replies/repliesModel'
import {
  CONVERSATION_FILTERS,
  conversationTitle,
  latestMessage,
  latestSenderLabel,
  messagePreview,
  type ConversationFilter,
} from '@/lib/campaignConversations'
import type { CampaignConversation, CampaignConversationCounts } from '@/services/workspaceCampaigns'

interface ConversationListProps {
  conversations: CampaignConversation[]
  counts: CampaignConversationCounts
  filter: ConversationFilter
  onFilter: (filter: ConversationFilter) => void
  includeAutomatic: boolean
  onIncludeAutomatic: (value: boolean) => void
  onOpen: (key: string) => void
  /** The campaign name beside each row, only when the client has more than one. */
  campaignName: (providerCampaignId: string) => string | null
  loading: boolean
  error: Error | null
  onRetry: () => void
  notice: string | null
  repliesHref: string
}

const filterCount = (counts: CampaignConversationCounts, filter: ConversationFilter) => (
  filter === 'all' ? counts.all : counts[filter]
)

/**
 * The first thing an operator works: who wrote, what they said last, who
 * sent it and when, and who owes the next message. The heading takes focus
 * when an opened row leaves the filtered list, so keyboard users are never
 * dropped at the top of the page.
 */
export const ConversationList = forwardRef<HTMLHeadingElement, ConversationListProps>(({
  conversations, counts, filter, onFilter, includeAutomatic, onIncludeAutomatic, onOpen, campaignName,
  loading, error, onRetry, notice, repliesHref,
}, headingRef) => (
  <section aria-labelledby="conversations-title" className="min-w-0 overflow-hidden rounded-xl border bg-card">
    <div className="flex flex-wrap items-center justify-between gap-2 px-4 pb-3 pt-4 sm:px-5">
      <h2 id="conversations-title" ref={headingRef} tabIndex={-1} className="text-lg font-semibold tracking-tight outline-none focus-visible:ring-2 focus-visible:ring-ring">
        Conversations
      </h2>
      <Link to={repliesHref} className="text-sm font-semibold text-primary underline-offset-4 hover:underline">Open Replies</Link>
    </div>
    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 px-4 pb-3 sm:px-5">
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter conversations">
        {CONVERSATION_FILTERS.map((item) => (
          <button
            key={item.id}
            type="button"
            data-filter={item.id}
            aria-pressed={filter === item.id}
            onClick={() => onFilter(item.id)}
            className={`rounded-full border px-3 py-1 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 sm:text-sm ${
              filter === item.id ? 'border-[#34313f] bg-[#34313f] text-white' : 'bg-background hover:bg-muted'
            }`}
          >
            {item.label} <span className="tabular-nums">{loading ? '…' : filterCount(counts, item.id)}</span>
          </button>
        ))}
      </div>
      <label className="flex items-center gap-2 text-xs text-muted-foreground">
        <Switch checked={includeAutomatic} onCheckedChange={onIncludeAutomatic} aria-label="Include automatic replies" />
        Automatic replies{counts.automatic > 0 ? ` (${counts.automatic})` : ''}
      </label>
    </div>
    {notice && <p className="border-t bg-amber-50/60 px-4 py-2 text-xs text-amber-900 sm:px-5">{notice}</p>}
    {loading ? (
      <div className="space-y-3 border-t px-4 py-4 sm:px-5" aria-busy="true" aria-label="Loading conversations">
        {[0, 1, 2].map((row) => <Skeleton key={row} className="h-14 w-full" />)}
      </div>
    ) : error ? (
      <div className="flex flex-col items-start gap-2 border-t px-4 py-5 text-sm sm:px-5" role="alert">
        <p className="flex items-center gap-2 font-semibold"><AlertCircle className="h-4 w-4 text-destructive" aria-hidden="true" />Conversations could not be loaded</p>
        <p className="text-muted-foreground">{error.message}</p>
        <Button type="button" size="sm" variant="outline" onClick={onRetry}>Try again</Button>
      </div>
    ) : conversations.length === 0 ? (
      <p className="border-t px-4 py-6 text-sm text-muted-foreground sm:px-5">
        {counts.all === 0 && counts.automatic === 0
          ? 'No host has replied to this campaign yet.'
          : filter === 'needs_reply'
            ? 'Nothing needs a reply right now.'
            : filter === 'waiting_on_host'
              ? 'No conversation is waiting on a host.'
              : 'Only automatic replies so far. Turn on Automatic replies to see them.'}
      </p>
    ) : (
      <ul>
        {conversations.map((conversation) => {
          const title = conversationTitle(conversation)
          const cover = coverFor(title)
          const latest = latestMessage(conversation)
          const campaign = campaignName(conversation.provider_campaign_id)
          return (
            <li key={conversation.key}>
              <button
                type="button"
                data-conversation={conversation.key}
                onClick={() => onOpen(conversation.key)}
                className="flex w-full items-start gap-3 border-t px-4 py-3.5 text-left transition-colors hover:bg-[#f9f7ff] focus-visible:bg-[#f9f7ff] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:px-5"
              >
                <span aria-hidden="true" className={`grid h-10 w-10 shrink-0 place-items-center rounded-lg text-sm font-extrabold tracking-tight ${cover.tone}`}>{cover.initials}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{title}</span>
                  <span className="mb-1.5 mt-0.5 block truncate text-sm text-muted-foreground">
                    {latest ? messagePreview(latest.body_text) || 'No text in this message.' : ''}
                  </span>
                  <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <ConversationStatusTag status={conversation.status} />
                    <span className="text-xs text-muted-foreground">
                      {[formatShortReceived(latest?.sent_at ?? null), latestSenderLabel(conversation)].filter(Boolean).join(' · ')}
                    </span>
                    {conversation.unresolved_reason === 'unmatched_sender' && (
                      <span className="inline-flex items-center gap-1 text-xs text-muted-foreground"><HelpCircle className="h-3 w-3" aria-hidden="true" />Sender not matched to a pitched show</span>
                    )}
                    {conversation.automatic && <span className="text-xs text-muted-foreground">Automatic reply</span>}
                    {conversation.draft && <span className="inline-flex items-center gap-1 text-xs font-medium text-primary"><PenLine className="h-3 w-3" aria-hidden="true" />Draft saved</span>}
                    {campaign && <span className="truncate text-xs text-muted-foreground">{campaign}</span>}
                  </span>
                </span>
              </button>
            </li>
          )
        })}
      </ul>
    )}
  </section>
))
ConversationList.displayName = 'ConversationList'
