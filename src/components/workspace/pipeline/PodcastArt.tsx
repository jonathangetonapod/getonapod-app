import { useState } from 'react'
import { Mic } from 'lucide-react'
import { cn } from '@/lib/utils'

/**
 * A show's cover, or a microphone when there is none or it does not load. The
 * fallback sits underneath, so a slow or broken cover never leaves a blank
 * tile. No referrer is sent: some feed hosts refuse covers asked for from
 * another site's page.
 */
export const PodcastArt = ({ imageUrl, className }: { imageUrl: string | null | undefined; className?: string }) => {
  const [failedUrl, setFailedUrl] = useState<string | null>(null)
  const url = imageUrl?.trim() || null
  return (
    <span aria-hidden="true" className={cn('ppl-art', className)}>
      <Mic />
      {url && failedUrl !== url && (
        <img
          key={url}
          src={url}
          alt=""
          loading="lazy"
          referrerPolicy="no-referrer"
          onLoad={(event) => { if (event.currentTarget.naturalWidth <= 1) setFailedUrl(url) }}
          onError={() => setFailedUrl(url)}
        />
      )}
    </span>
  )
}
