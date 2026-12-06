import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Check, Copy, Eye, Mail } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { approvalShareMessage } from '@/lib/approvalShare'

interface ShareApprovalLinkDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** The full approval page address, on the agency's own domain. */
  url: string
  clientName: string
  contactPerson?: string | null
  clientEmail?: string | null
  agencyName?: string | null
  podcastCount: number
  reviewedCount: number
  /** Opens the page without recording anything as the client. */
  previewHref?: string | null
}

/*
 * Everything needed to send a client their approval page in one place: the
 * link, a note to paste with it, and a way to see the page first.
 */
export const ShareApprovalLinkDialog = ({
  open,
  onOpenChange,
  url,
  clientName,
  contactPerson,
  clientEmail,
  agencyName,
  podcastCount,
  reviewedCount,
  previewHref,
}: ShareApprovalLinkDialogProps) => {
  const [message, setMessage] = useState('')
  const [copied, setCopied] = useState<'link' | 'message' | null>(null)

  useEffect(() => {
    if (!open) return
    setMessage(approvalShareMessage({ url, clientName, contactPerson, agencyName, podcastCount, reviewedCount }))
    setCopied(null)
  }, [open, url, clientName, contactPerson, agencyName, podcastCount, reviewedCount])

  const copy = async (text: string, what: 'link' | 'message') => {
    try {
      if (!navigator.clipboard?.writeText) throw new Error('Clipboard unavailable')
      await navigator.clipboard.writeText(text)
      setCopied(what)
      toast.success(what === 'link' ? 'Link copied.' : 'Message copied. Paste it to the client.')
    } catch {
      toast.error('Copy is blocked here. Select the text and copy it manually.')
    }
  }

  const mailtoHref = clientEmail
    ? `mailto:${encodeURIComponent(clientEmail)}?subject=${encodeURIComponent('Your podcast shortlist')}&body=${encodeURIComponent(message)}`
    : null

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Share {clientName}&apos;s shortlist</DialogTitle>
          <DialogDescription>
            They open the link, tap Interested or Not a fit on each show, and you see their choices here. No login needed.
          </DialogDescription>
        </DialogHeader>

        {podcastCount === 0 && (
          <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
            The shortlist has no shows yet. Add some before sending the link.
          </p>
        )}

        <div className="space-y-2">
          <Label htmlFor="approval-share-link">Link</Label>
          <div className="flex gap-2">
            <Input
              id="approval-share-link"
              readOnly
              value={url}
              onFocus={(event) => event.currentTarget.select()}
              className="font-mono text-xs"
            />
            <Button type="button" variant="outline" onClick={() => void copy(url, 'link')}>
              {copied === 'link' ? <Check className="mr-2 h-4 w-4" aria-hidden="true" /> : <Copy className="mr-2 h-4 w-4" aria-hidden="true" />}
              {copied === 'link' ? 'Copied' : 'Copy'}
            </Button>
          </div>
        </div>

        <div className="space-y-2">
          <Label htmlFor="approval-share-message">Message</Label>
          <Textarea
            id="approval-share-message"
            value={message}
            onChange={(event) => setMessage(event.target.value)}
            rows={9}
            className="text-sm"
          />
          <p className="text-xs text-muted-foreground">Edit it as you like. Anyone holding the link can review this shortlist, so send it only to the client.</p>
        </div>

        <DialogFooter className="flex-col gap-2 sm:flex-row sm:justify-between">
          {previewHref ? (
            <Button asChild variant="ghost">
              <Link to={previewHref} target="_blank" rel="noopener noreferrer"><Eye className="mr-2 h-4 w-4" aria-hidden="true" />Preview</Link>
            </Button>
          ) : <span />}
          <div className="flex flex-col gap-2 sm:flex-row">
            {mailtoHref && (
              <Button asChild variant="outline">
                <a href={mailtoHref}><Mail className="mr-2 h-4 w-4" aria-hidden="true" />Open in email</a>
              </Button>
            )}
            <Button type="button" onClick={() => void copy(message, 'message')}>
              {copied === 'message' ? <Check className="mr-2 h-4 w-4" aria-hidden="true" /> : <Copy className="mr-2 h-4 w-4" aria-hidden="true" />}
              {copied === 'message' ? 'Copied' : 'Copy message'}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
