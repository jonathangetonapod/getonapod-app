import { useState } from 'react'
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet'
import './billing.css'

interface BillingPanelProps {
  /** The workspace the panel acts on, shown above the title. */
  workspaceName: string
  title: string
  /** What the panel holds, for a screen reader; not shown. */
  description: string
  onClose: () => void
  children: React.ReactNode
  /** The line beside the footer's button. */
  footnote?: string
  /** Replaces the footer's Done button. */
  footerAction?: React.ReactNode
}

/**
 * The page's right-side panel. Radix keeps focus inside it and closes it on
 * Escape or a click outside; focus then returns to whatever opened it.
 */
export const BillingPanel = ({ workspaceName, title, description, onClose, children, footnote, footerAction }: BillingPanelProps) => {
  // The button that opened the panel. The page opens it without a Radix
  // trigger, so the panel itself remembers where focus goes back to.
  const [opener] = useState(() => (document.activeElement instanceof HTMLElement ? document.activeElement : null))
  return (
    <Sheet open onOpenChange={(open) => { if (!open) onClose() }}>
      <SheetContent
        side="right"
        className="bill-panel"
        onCloseAutoFocus={(event) => {
          if (!opener?.isConnected) return
          event.preventDefault()
          opener.focus()
        }}
      >
        <div className="bill-panel-head">
          {workspaceName && <small>{workspaceName}</small>}
          <SheetTitle asChild><h2>{title}</h2></SheetTitle>
          <SheetDescription className="sr-only">{description}</SheetDescription>
        </div>
        <div className="bill-panel-body">{children}</div>
        <div className="bill-panel-foot">
          <small>{footnote}</small>
          {footerAction ?? <button type="button" className="bill-btn bill-outline" onClick={onClose}>Done</button>}
        </div>
      </SheetContent>
    </Sheet>
  )
}
