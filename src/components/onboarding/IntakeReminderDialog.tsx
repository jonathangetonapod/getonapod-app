import { useEffect, useState } from 'react'
import { Copy, Link2, Loader2, Mail } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'

interface Props {
  open: boolean
  onOpenChange: (open: boolean) => void
  recipientName: string
  recipientEmail: string
  draft: string
  /** Null when this viewer cannot send, or sending is unavailable; the reason is shown. */
  sendUnavailableReason: string | null
  sending: boolean
  onSend: () => void
  /** Copies the client's private link through the existing link action. */
  onCopyLink: (() => void) | null
}

/*
 * Opening this dialog never sends anything. The message is for the operator
 * to copy into their own inbox; the app's reminder email is a separate,
 * explicit button and sends the standard reminder, not this text, because
 * the reminder endpoint takes no custom message.
 */
const IntakeReminderDialog = ({
  open,
  onOpenChange,
  recipientName,
  recipientEmail,
  draft,
  sendUnavailableReason,
  sending,
  onSend,
  onCopyLink,
}: Props) => {
  const [message, setMessage] = useState(draft)
  useEffect(() => {
    if (open) setMessage(draft)
  }, [draft, open])

  const copyMessage = async () => {
    try {
      await navigator.clipboard.writeText(message)
      toast.success('Reminder copied.')
    } catch {
      toast.error('Copy failed. Select the text and copy it manually.')
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>Prepare a reminder</DialogTitle>
          <DialogDescription>
            For {recipientName} ({recipientEmail}). Nothing is sent until you choose to send it.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-2">
          <Label htmlFor="intake-reminder-message">Message to copy</Label>
          <Textarea
            id="intake-reminder-message"
            rows={9}
            value={message}
            onChange={(event) => setMessage(event.target.value)}
          />
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => void copyMessage()}>
              <Copy className="mr-2 h-4 w-4" aria-hidden="true" />Copy message
            </Button>
            {onCopyLink && (
              <Button type="button" variant="outline" size="sm" onClick={onCopyLink}>
                <Link2 className="mr-2 h-4 w-4" aria-hidden="true" />Copy private link
              </Button>
            )}
          </div>
        </div>
        <div className="rounded-lg border bg-muted/40 p-3 text-sm">
          <p className="font-medium">Or email the standard reminder</p>
          <p className="mt-1 text-muted-foreground">
            {sendUnavailableReason
              ?? 'Sends the app’s reminder email with their private link. Your edited message above is not included.'}
          </p>
        </div>
        <DialogFooter className="gap-2">
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Close</Button>
          {!sendUnavailableReason && (
            <Button type="button" disabled={sending} onClick={onSend}>
              {sending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" /> : <Mail className="mr-2 h-4 w-4" aria-hidden="true" />}
              Send reminder email
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export default IntakeReminderDialog
