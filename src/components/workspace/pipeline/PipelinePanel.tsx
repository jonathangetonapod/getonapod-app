import { useRef } from 'react'
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet'

interface PipelinePanelProps {
  title: string
  /** What the panel holds, for a screen reader; not shown. */
  description: string
  onClose: () => void
  children: React.ReactNode
  testId?: string
}

/**
 * What on the page opened the panel on screen. One panel can lead to another
 * (a client's record to one of its stages), and closing the last of them
 * should land back on the row that started it, so this outlives each panel.
 */
let pageOpener: HTMLElement | null = null

/**
 * The page's right-side panel. Radix keeps focus inside it and closes it on
 * Escape or a click outside; the page underneath keeps its search, filters
 * and scroll position, and focus goes back to whatever opened the panel.
 */
export const PipelinePanel = ({ title, description, onClose, children, testId }: PipelinePanelProps) => {
  const noted = useRef(false)
  if (!noted.current) {
    noted.current = true
    const active = typeof document === 'undefined' ? null : document.activeElement
    if (active instanceof HTMLElement && active !== document.body && !active.closest('[role="dialog"]')) pageOpener = active
  }
  return (
    <Sheet open onOpenChange={(open) => { if (!open) onClose() }}>
      <SheetContent
        side="right"
        className="ppl-panel"
        data-testid={testId}
        onCloseAutoFocus={(event) => {
          // No trigger element for Radix to return to, so it would drop focus on the page body.
          if (!pageOpener?.isConnected) return
          event.preventDefault()
          pageOpener.focus()
        }}
      >
        <div className="ppl-panel-head">
          <SheetTitle asChild><h2>{title}</h2></SheetTitle>
          <SheetDescription className="sr-only">{description}</SheetDescription>
        </div>
        <div className="ppl-panel-body">{children}</div>
      </SheetContent>
    </Sheet>
  )
}
