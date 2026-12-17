import { forwardRef } from 'react'
import { Link } from 'react-router-dom'
import { AlertCircle, ArrowLeft, Check, Inbox, Loader2, Megaphone, UserRoundPlus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { splitReplyBody } from '@/lib/replyBody'
import type { WorkspaceRecentReply } from '@/services/workspaceCampaigns'
import { ReplyCover } from '@/components/workspace/replies/ReplyCover'
import { ReplyTags } from '@/components/workspace/replies/ReplyTags'
import {
  campaignHref, formatReceived, replySender, replyTitle,
} from '@/components/workspace/replies/repliesModel'

export interface ReplySaveState {
  pending: boolean
  error: string | null
  /** What the server said on the last save from this page: a new row, or one it already had. */
  outcome: 'created' | 'existing' | null
}

interface ReplyDetailProps {
  reply: WorkspaceRecentReply
  team: boolean
  relationshipId: string | null
  save: ReplySaveState
  canManage: boolean
  baseHref: string
  onSave: (reply: WorkspaceRecentReply) => void
  /** Present on phones, where the pane replaces the list. */
  onBack?: () => void
}

function initials(name: string): string {
  return name.split(/[\s@.]+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join('').toUpperCase() || '?'
}

/**
 * One conversation: the newest message first, the quoted history folded
 * below it. Every piece of mail is rendered as React text, never markup.
 */
export const ReplyDetail = forwardRef<HTMLHeadingElement, ReplyDetailProps>(({
  reply, team, relationshipId, save, canManage, baseHref, onSave, onBack,
}, headingRef) => {
  const title = replyTitle(reply)
  const sender = replySender(reply)
  const { latest, earlier } = splitReplyBody(reply.body_text)
  const role = team ? 'Your team' : reply.automated ? 'Automatic reply' : 'Host reply'
  // Saving belongs to host replies: not the team's own mail, not an out-of-office.
  const savable = canManage && !team && !reply.automated

  return (
    <article aria-labelledby="reply-detail-title">
      <header className="border-b bg-gradient-to-br from-background to-muted/40 px-4 py-5 sm:px-7 sm:py-6">
        {onBack && (
          <Button type="button" variant="outline" size="sm" className="mb-4" onClick={onBack}>
            <ArrowLeft className="mr-1.5 h-4 w-4" aria-hidden="true" />Back to replies
          </Button>
        )}
        <div className="mb-4 flex items-center justify-between gap-3 text-[13px] text-muted-foreground">
          <span className="inline-flex items-center gap-1.5"><Inbox className="h-4 w-4" aria-hidden="true" />Conversation</span>
          <span className="flex items-center gap-1.5"><ReplyTags reply={reply} team={team} /></span>
        </div>
        <div className="flex items-center gap-4">
          <ReplyCover title={title} large />
          <div className="min-w-0">
            <h2
              id="reply-detail-title"
              ref={headingRef}
              tabIndex={-1}
              className="break-words text-2xl font-semibold leading-tight tracking-tight focus:outline-none sm:text-3xl"
            >
              {title}
            </h2>
            <p className="mt-1 truncate text-sm text-muted-foreground">
              {reply.target?.podcast_name ? `${sender} · Podcast host` : reply.from_email || 'Sender'}
            </p>
          </div>
        </div>
        <div className="mt-5 flex flex-wrap items-center gap-2">
          {relationshipId ? (
            <Button asChild variant="outline" className="text-emerald-800">
              <Link to={`${baseHref}/relationships?open=${encodeURIComponent(relationshipId)}`}>
                <Check className="mr-1.5 h-4 w-4" aria-hidden="true" />In Relationships
              </Link>
            </Button>
          ) : savable ? (
            <Button
              type="button"
              onClick={() => onSave(reply)}
              disabled={save.pending || !reply.from_email}
              aria-busy={save.pending || undefined}
            >
              {save.pending
                ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" aria-hidden="true" />
                : <UserRoundPlus className="mr-1.5 h-4 w-4" aria-hidden="true" />}
              {save.pending ? 'Adding to Relationships…' : save.error ? 'Try again' : 'Add to Relationships'}
            </Button>
          ) : null}
          <Button asChild variant="outline">
            <Link to={campaignHref(baseHref, reply)}>
              <Megaphone className="mr-1.5 h-4 w-4" aria-hidden="true" />View campaign
            </Link>
          </Button>
        </div>
        <div aria-live="polite" className="text-sm">
          {save.error && !relationshipId && (
            <p role="alert" className="mt-3 flex items-start gap-1.5 text-destructive">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />{save.error}
            </p>
          )}
          {relationshipId && save.outcome && (
            <p className="mt-3 text-emerald-800">
              {save.outcome === 'created' ? `${sender} was added to Relationships.` : `${sender} was already in Relationships.`}
            </p>
          )}
          {savable && !relationshipId && !reply.from_email && (
            <p className="mt-3 text-muted-foreground">This reply has no sender address, so it cannot be saved.</p>
          )}
        </div>
      </header>

      <div className="px-4 py-6 sm:px-7">
        <p className="text-sm text-muted-foreground">Client <span className="font-semibold text-foreground">{reply.client.name}</span></p>
        <h3 className="my-5 break-words text-xl font-semibold leading-snug tracking-tight">{reply.subject || '(No subject)'}</h3>
        <div className="flex items-center gap-2.5">
          <span aria-hidden="true" className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-muted text-[13px] font-bold">
            {initials(sender)}
          </span>
          <div className="min-w-0 text-sm">
            <p className="truncate font-semibold">{sender}{reply.from_email && sender !== reply.from_email ? <span className="font-normal text-muted-foreground"> · {reply.from_email}</span> : null}</p>
            <p className="text-[13px] text-muted-foreground">{role} · {formatReceived(reply.received_at)}</p>
          </div>
        </div>
        <p className="my-5 max-w-[68ch] whitespace-pre-line break-words leading-relaxed">{latest || 'No text in this reply.'}</p>
        {earlier && (
          <details className="border-t pt-4 text-sm text-muted-foreground">
            <summary className="cursor-pointer font-semibold text-foreground/80">Earlier messages</summary>
            <p className="mt-3 max-w-[68ch] whitespace-pre-line break-words border-l-2 pl-3.5">{earlier}</p>
          </details>
        )}
      </div>
    </article>
  )
})
ReplyDetail.displayName = 'ReplyDetail'
