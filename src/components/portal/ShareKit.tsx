import { useState } from 'react'
import { Copy, Share2 } from 'lucide-react'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { shareTargets, shareText } from '@/lib/portalShare'
import type { PortalExperienceBooking } from '@/services/clientPortal'

interface ShareKitProps {
  booking: PortalExperienceBooking
  episodeUrl: string
}

/*
 * Guarded, because portal links get opened in in-app browsers that lack the
 * clipboard API even over https.
 */
const copy = (value: string, success: string) => {
  if (!navigator.clipboard?.writeText) {
    toast.error('Copying is blocked in this browser. Select the text and copy it yourself.')
    return
  }
  navigator.clipboard.writeText(value).then(() => toast.success(success), () => toast.error('That could not be copied.'))
}

/*
 * Everything needed to share a live episode. No add-on offer lives here:
 * the portal is the agency's, and it does not sell to the agency's client
 * (see the edge contract and commit 294e8015).
 */
export const ShareKit = ({ booking, episodeUrl }: ShareKitProps) => {
  const [text, setText] = useState(() => `${shareText(booking)} ${episodeUrl}`)

  return (
    <div className="space-y-4 rounded-xl border bg-muted/10 p-4">
      <div>
        <h3 className="flex items-center gap-2 text-base font-semibold">
          <Share2 className="h-4 w-4 text-primary" aria-hidden="true" />Share your episode
        </h3>
        <p className="mt-0.5 text-sm text-muted-foreground">Sharing it helps the host and lets your network hear it.</p>
      </div>

      <div className="space-y-2">
        <label htmlFor="share-text" className="text-sm font-medium">Suggested post</label>
        <Textarea id="share-text" value={text} onChange={(event) => setText(event.target.value)} rows={3} />
        <div className="flex flex-wrap gap-2">
          <Button type="button" size="sm" variant="outline" onClick={() => copy(text, 'Post copied.')}>
            <Copy className="mr-2 h-3.5 w-3.5" aria-hidden="true" />Copy post
          </Button>
          <Button type="button" size="sm" variant="outline" onClick={() => copy(episodeUrl, 'Episode link copied.')}>
            <Copy className="mr-2 h-3.5 w-3.5" aria-hidden="true" />Copy link
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm font-medium">Share on</span>
        {shareTargets(episodeUrl, text).map((target) => (
          <Button key={target.key} asChild size="sm" variant="secondary">
            <a href={target.href} target="_blank" rel="noreferrer">{target.label}</a>
          </Button>
        ))}
      </div>
    </div>
  )
}
