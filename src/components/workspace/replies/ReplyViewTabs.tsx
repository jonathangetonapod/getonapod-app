import { cn } from '@/lib/utils'
import { REPLY_VIEWS, type ReplyView } from '@/components/workspace/replies/repliesModel'

interface ReplyViewTabsProps {
  view: ReplyView
  counts: Record<ReplyView, number>
  onChange: (view: ReplyView) => void
}

export const ReplyViewTabs = ({ view, counts, onChange }: ReplyViewTabsProps) => (
  <nav aria-label="Reply views" className="mb-4 mt-6 flex gap-6 overflow-x-auto border-b">
    {REPLY_VIEWS.map(({ id, label }) => {
      const active = id === view
      return (
        <button
          key={id}
          type="button"
          aria-pressed={active}
          onClick={() => onChange(id)}
          className={cn(
            'flex shrink-0 items-center gap-1.5 whitespace-nowrap border-b-[3px] border-transparent px-0.5 pb-3 pt-2.5 text-sm font-semibold text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
            active && 'border-primary text-primary hover:text-primary',
          )}
        >
          {label}
          <span className={cn('rounded px-1.5 text-xs', active ? 'bg-primary/10 text-primary' : 'bg-muted text-muted-foreground')}>
            {counts[id]}
          </span>
        </button>
      )
    })}
  </nav>
)
