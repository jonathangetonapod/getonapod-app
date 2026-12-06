import { Headphones, Star } from 'lucide-react'

import { compactNumber } from '@/lib/compactNumber'
import { ratingText } from '@/lib/portalPrepKit'
import type { PortalShowRating } from '@/services/clientPortal'

interface ShowFactsProps {
  fitReason?: string | null
  audienceSize?: number | null
  rating?: PortalShowRating | null
  /** Further short facts for the second line, such as "3 opens". */
  extra?: string[]
}

/**
 * Why a show suits the client first, then reach and rating as the quieter
 * second line. Renders nothing when there is nothing true to say.
 */
export const ShowFacts = ({ fitReason, audienceSize, rating, extra = [] }: ShowFactsProps) => {
  const audience = compactNumber(audienceSize)
  return (
    <>
      {fitReason && <p className="mt-1 line-clamp-2 text-sm text-foreground/80">{fitReason}</p>}
      {(audience || rating || extra.length > 0) && (
        <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
          {audience && (
            <span className="inline-flex items-center gap-1">
              <Headphones className="h-3 w-3" aria-hidden="true" />{audience} listeners
            </span>
          )}
          {rating && (
            <span className="inline-flex items-center gap-1">
              <Star className="h-3 w-3 text-amber-500" aria-hidden="true" />{ratingText(rating)}
            </span>
          )}
          {extra.map((fact) => <span key={fact}>{fact}</span>)}
        </p>
      )}
    </>
  )
}
