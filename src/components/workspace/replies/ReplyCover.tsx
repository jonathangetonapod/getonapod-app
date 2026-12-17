import { cn } from '@/lib/utils'
import { coverFor } from '@/components/workspace/replies/repliesModel'

interface ReplyCoverProps {
  title: string
  large?: boolean
}

/** Decorative tile for a show; the title beside it carries the meaning. */
export const ReplyCover = ({ title, large = false }: ReplyCoverProps) => {
  const { initials, tone } = coverFor(title)
  return (
    <span
      aria-hidden="true"
      className={cn(
        'grid shrink-0 place-items-center font-semibold tracking-tight',
        large ? 'h-14 w-14 rounded-xl text-lg sm:h-[72px] sm:w-[72px] sm:text-2xl' : 'h-10 w-10 rounded-lg text-sm',
        tone,
      )}
    >
      {initials}
    </span>
  )
}
