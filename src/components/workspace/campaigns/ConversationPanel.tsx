import { useEffect, useId, useState } from 'react'
import { AlertCircle, Check, Copy, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { Textarea } from '@/components/ui/textarea'
import { ConversationStatusTag } from '@/components/workspace/campaigns/ConversationStatusTag'
import { formatReceived } from '@/components/workspace/replies/repliesModel'
import { CONVERSATION_STATUS_LABELS, SETTABLE_STATUSES, conversationTitle } from '@/lib/campaignConversations'
import type { CampaignConversation, SettableCampaignConversationStatus } from '@/services/workspaceCampaigns'

export interface PanelWrite {
  pending: boolean
  error: string | null
  retry: () => void
}

interface ConversationPanelProps {
  conversation: CampaignConversation | null
  /** The conversation key in the address, even before its data arrives. */
  open: boolean
  loading: boolean
  clientName: string
  campaignName: string | null
  providerLabel: string
  canEdit: boolean
  /** Text typed but not saved, kept by the page so a failed save or a close never loses it. */
  draftText: string
  onDraftText: (text: string) => void
  onSaveDraft: () => void
  draftWrite: PanelWrite & { savedAt: string | null }
  onStatus: (status: SettableCampaignConversationStatus) => void
  statusWrite: PanelWrite
  onClose: () => void
  onCloseAutoFocus: (event: Event) => void
}

/**
 * One conversation in full, with the two things the team decides about it:
 * who owes the next message, and the reply they are drafting. Saving the
 * draft stores text in this app. It sends nothing and leaves the status as it
 * was; the reply itself goes out from the sending platform.
 */
export const ConversationPanel = ({
  conversation, open, loading, clientName, campaignName, providerLabel, canEdit,
  draftText, onDraftText, onSaveDraft, draftWrite, onStatus, statusWrite, onClose, onCloseAutoFocus,
}: ConversationPanelProps) => {
  const draftId = useId()
  const statusId = useId()
  const [copied, setCopied] = useState(false)
  useEffect(() => { setCopied(false) }, [conversation?.key])
  const savedBody = conversation?.draft?.body ?? ''
  const dirty = draftText !== savedBody

  const copyDraft = async () => {
    try {
      await navigator.clipboard.writeText(draftText)
      setCopied(true)
    } catch {
      setCopied(false)
    }
  }

  return (
    <Sheet open={open} onOpenChange={(next) => { if (!next) onClose() }}>
      <SheetContent
        side="right"
        className="flex w-full max-w-full flex-col gap-0 overflow-y-auto p-0 sm:max-w-[480px]"
        onCloseAutoFocus={onCloseAutoFocus}
      >
        <SheetHeader className="sticky top-0 z-10 border-b bg-background px-5 py-4 text-left">
          <SheetDescription className="pr-8 text-xs">
            {clientName}{campaignName ? ` · ${campaignName}` : ''}
          </SheetDescription>
          <SheetTitle className="pr-8 text-xl leading-tight">
            {conversation ? conversationTitle(conversation) : loading ? 'Loading conversation…' : 'Conversation not found'}
          </SheetTitle>
          {conversation && (
            <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
              <ConversationStatusTag status={conversation.status} />
              <span className="break-all">{conversation.host_email}</span>
            </div>
          )}
        </SheetHeader>

        {!conversation ? (
          <div className="px-5 py-6 text-sm text-muted-foreground">
            {loading
              ? <span className="inline-flex items-center gap-2"><Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />Reading the conversation from {providerLabel}…</span>
              : 'This conversation is not in the replies read for this client. It may have moved to another campaign or aged out of the list.'}
          </div>
        ) : (
          <div className="space-y-5 px-5 py-5">
            {conversation.unresolved_reason === 'unmatched_sender' && (
              <p className="rounded-lg border border-dashed p-3 text-sm text-muted-foreground">
                This address was not pitched in this campaign, so it is not matched to a show. It may be an assistant or producer
                answering for a host. It stays out of the Needs reply and Waiting on host counts until someone sets its status.
              </p>
            )}
            {conversation.unresolved_reason === 'direction_unknown' && (
              <p className="rounded-lg border border-dashed p-3 text-sm text-muted-foreground">
                {providerLabel} did not say which messages your team sent, so who owes the next reply is not known. Set the status
                once you have checked the thread in {providerLabel}.
              </p>
            )}

            <ol className="space-y-3" aria-label="Messages, oldest first">
              {conversation.messages.map((message) => (
                <li key={message.id} className={`rounded-xl p-3.5 ${message.direction === 'outbound' ? 'bg-[#f0ebfc]' : 'bg-muted/60'}`}>
                  <p className="text-xs text-muted-foreground">
                    <span className="font-semibold text-foreground">{message.direction === 'outbound' ? 'Our team' : message.from_name || 'Host'}</span>
                    {' · '}{formatReceived(message.sent_at)}
                    {message.automated && ' · Automatic reply'}
                  </p>
                  {message.subject && <p className="mt-1 break-words text-sm font-medium">{message.subject}</p>}
                  {/* Text only, never markup: the provider's body is rendered as a string. */}
                  <p className="mt-1.5 whitespace-pre-line break-words text-sm leading-relaxed">{message.body_text || 'No text in this message.'}</p>
                </li>
              ))}
            </ol>

            <div className="space-y-2">
              <Label htmlFor={statusId}>Conversation status</Label>
              <Select
                value={conversation.status === 'unresolved' ? undefined : conversation.status}
                onValueChange={(value) => onStatus(value as SettableCampaignConversationStatus)}
                disabled={!canEdit || statusWrite.pending}
              >
                <SelectTrigger id={statusId}>
                  <SelectValue placeholder={CONVERSATION_STATUS_LABELS.unresolved} />
                </SelectTrigger>
                <SelectContent>
                  {SETTABLE_STATUSES.map((status) => (
                    <SelectItem key={status} value={status}>{CONVERSATION_STATUS_LABELS[status]}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">
                {conversation.status_source === 'operator'
                  ? 'Set by your team. A newer message from either side decides again; Closed stays closed.'
                  : conversation.status_source === 'derived'
                    ? 'Read from who sent the newest message.'
                    : 'Not classified yet.'}
              </p>
              {statusWrite.error && (
                <p className="flex flex-wrap items-center gap-2 text-sm text-destructive" role="alert">
                  <AlertCircle className="h-4 w-4" aria-hidden="true" />{statusWrite.error}
                  <Button type="button" size="sm" variant="outline" onClick={statusWrite.retry}>Retry</Button>
                </p>
              )}
            </div>

            <div className="space-y-2">
              <Label htmlFor={draftId}>Reply draft</Label>
              <Textarea
                id={draftId}
                value={draftText}
                onChange={(event) => onDraftText(event.target.value)}
                placeholder={canEdit ? 'Write a reply…' : 'Only workspace owners and admins can save drafts.'}
                readOnly={!canEdit}
                maxLength={20_000}
                className="min-h-32"
              />
              <p className="text-xs text-muted-foreground">
                Saving keeps this draft with the conversation. It never sends an email and does not change who owes the next reply.
                Send the reply from {providerLabel}.
              </p>
              <div className="flex flex-wrap items-center gap-2">
                {canEdit && (
                  <Button type="button" onClick={onSaveDraft} disabled={draftWrite.pending || !dirty}>
                    {draftWrite.pending && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />}
                    {draftText === '' && savedBody !== '' ? 'Clear draft' : 'Save draft'}
                  </Button>
                )}
                <Button type="button" variant="outline" onClick={() => void copyDraft()} disabled={!draftText}>
                  {copied ? <Check className="mr-2 h-4 w-4" aria-hidden="true" /> : <Copy className="mr-2 h-4 w-4" aria-hidden="true" />}
                  {copied ? 'Copied' : 'Copy'}
                </Button>
              </div>
              <p className="min-h-5 text-sm" role="status">
                {draftWrite.error ? (
                  <span className="flex flex-wrap items-center gap-2 text-destructive">
                    <AlertCircle className="h-4 w-4" aria-hidden="true" />{draftWrite.error} Your text is still here.
                    <Button type="button" size="sm" variant="outline" onClick={draftWrite.retry}>Retry</Button>
                  </span>
                ) : dirty ? (
                  <span className="text-muted-foreground">Unsaved changes</span>
                ) : draftWrite.savedAt ? (
                  <span className="text-emerald-700">Draft saved {formatReceived(draftWrite.savedAt)}</span>
                ) : null}
              </p>
            </div>
          </div>
        )}
      </SheetContent>
    </Sheet>
  )
}
