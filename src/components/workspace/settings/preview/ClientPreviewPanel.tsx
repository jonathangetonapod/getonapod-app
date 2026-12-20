import { useState } from 'react'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { ClientPreview } from '@/components/workspace/settings/preview/ClientPreview'
import type {
  PreviewBrand,
  PreviewDelivery,
  PreviewDevice,
  PreviewSurface,
} from '@/components/workspace/settings/preview/previewTypes'
import { cn } from '@/lib/utils'

interface ClientPreviewPanelProps {
  brand: PreviewBrand
  delivery: PreviewDelivery
  /** The view this section opens on. */
  defaultSurface: PreviewSurface
  /** Whether the full-screen preview is open; the section's header has the button. */
  fullOpen: boolean
  onFullOpenChange: (open: boolean) => void
  domainHref: string
  emailHref: string
  className?: string
}

/**
 * The preview beside an editor, and the full-screen one opened from the
 * section header. The two share a view and a device, so opening the large one
 * shows what was already being looked at.
 */
export const ClientPreviewPanel = ({
  brand, delivery, defaultSurface, fullOpen, onFullOpenChange, domainHref, emailHref, className,
}: ClientPreviewPanelProps) => {
  const [surface, setSurface] = useState<PreviewSurface>(defaultSurface)
  const [device, setDevice] = useState<PreviewDevice>('desktop')
  const shared = { brand, delivery, surface, device, onSurfaceChange: setSurface, onDeviceChange: setDevice }
  return (
    <>
      <div className={cn('min-w-0 overflow-hidden rounded-xl border border-border bg-card shadow-sm', className)}>
        <ClientPreview {...shared} domainHref={domainHref} emailHref={emailHref} />
      </div>
      <Dialog open={fullOpen} onOpenChange={onFullOpenChange}>
        <DialogContent className="flex max-h-[92dvh] flex-col gap-0 overflow-hidden p-0 sm:max-w-5xl">
          <DialogHeader className="border-b border-border px-5 py-4">
            <DialogTitle>Preview as a client</DialogTitle>
            <DialogDescription>Your draft, on sample data. Clients keep seeing the saved version until you save.</DialogDescription>
          </DialogHeader>
          <div className="min-h-0 flex-1 overflow-y-auto">
            <ClientPreview {...shared} full />
          </div>
        </DialogContent>
      </Dialog>
    </>
  )
}
