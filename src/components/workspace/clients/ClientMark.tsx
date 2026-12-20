import { useState } from 'react'
import { clientInitials, clientMarkTint } from '@/lib/clientListView'
import { cn } from '@/lib/utils'

interface ClientMarkProps {
  name: string
  /** The client's own picture or logo, where the page has one. */
  imageUrl?: string | null
  size?: 'mini' | 'row' | 'panel'
  className?: string
}

/** A client's picture, or its initials on a tint that stays the same for that name. */
export const ClientMark = ({ name, imageUrl, size = 'row', className }: ClientMarkProps) => {
  const [failedUrl, setFailedUrl] = useState<string | null>(null)
  const showImage = Boolean(imageUrl) && failedUrl !== imageUrl
  return (
    <span
      aria-hidden="true"
      className={cn('cdir-mark', size !== 'row' && `cdir-mark-${size}`, className)}
      style={showImage ? undefined : clientMarkTint(name)}
    >
      {showImage
        ? <img src={imageUrl!} alt="" onError={() => setFailedUrl(imageUrl!)} />
        : clientInitials(name)}
    </span>
  )
}
