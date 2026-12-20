import { Globe, Info, Lock, Mail, Monitor, Smartphone } from 'lucide-react'
import { Link } from 'react-router-dom'
import ClientOnboardingPreview from '@/components/onboarding/ClientOnboardingPreview'
import { starterOnboardingTemplate } from '@/components/onboarding/starterTemplate'
import { DashboardSurface, EmailSurface, OnboardingSurface } from '@/components/workspace/settings/preview/PreviewSurfaces'
import {
  SAMPLE_CLIENT,
  type PreviewBrand,
  type PreviewDelivery,
  type PreviewDevice,
  type PreviewSurface,
} from '@/components/workspace/settings/preview/previewTypes'
import { cn } from '@/lib/utils'

interface ClientPreviewProps {
  brand: PreviewBrand
  delivery: PreviewDelivery
  surface: PreviewSurface
  device: PreviewDevice
  onSurfaceChange: (surface: PreviewSurface) => void
  onDeviceChange: (device: PreviewDevice) => void
  /** The large version in the full-screen dialog. */
  full?: boolean
  domainHref?: string
  emailHref?: string
}

const SURFACES: Array<{ id: PreviewSurface; label: string }> = [
  { id: 'dashboard', label: 'Dashboard' },
  { id: 'onboarding', label: 'Onboarding' },
  { id: 'email', label: 'Email' },
]
const DEVICES: Array<{ id: PreviewDevice; label: string; icon: typeof Monitor }> = [
  { id: 'desktop', label: 'Desktop', icon: Monitor },
  { id: 'mobile', label: 'Mobile', icon: Smartphone },
]

/**
 * What a client will see, beside the controls that change it. It reads the
 * draft, so a colour tried here is seen here and nowhere else until saved.
 */
export const ClientPreview = ({
  brand, delivery, surface, device, onSurfaceChange, onDeviceChange, full = false, domainHref, emailHref,
}: ClientPreviewProps) => {
  const mobile = device === 'mobile'
  // The whole intake, as the builder previews it, where there is room for it:
  // its layout follows the window, so it is only true to life at full width.
  const realIntake = full && surface === 'onboarding' && !mobile

  return (
    <section aria-label="Live preview" className="min-w-0">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 border-b border-border px-4 py-3">
        <h2 className="text-sm font-semibold">Live preview</h2>
        <div role="group" aria-label="Client view" className="order-3 flex w-full gap-0.5 rounded-lg bg-muted p-0.5 sm:order-none sm:w-auto">
          {SURFACES.map((item) => (
            <button
              key={item.id}
              type="button"
              aria-pressed={surface === item.id}
              onClick={() => onSurfaceChange(item.id)}
              className={cn(
                'min-h-8 flex-1 rounded-md px-3 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                surface === item.id ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground',
              )}
            >
              {item.label}
            </button>
          ))}
        </div>
        <div role="group" aria-label="Device" className="flex gap-0.5">
          {DEVICES.map((item) => (
            <button
              key={item.id}
              type="button"
              aria-pressed={device === item.id}
              aria-label={`${item.label} preview`}
              title={`${item.label} preview`}
              onClick={() => onDeviceChange(item.id)}
              className={cn(
                'flex h-8 w-8 items-center justify-center rounded-md transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                device === item.id ? 'bg-primary/10 text-primary' : 'text-muted-foreground hover:bg-muted hover:text-foreground',
              )}
            >
              <item.icon className="h-4 w-4" aria-hidden="true" />
            </button>
          ))}
        </div>
      </div>

      <div
        className={cn('flex items-start justify-center bg-muted/50 p-4 sm:p-6', full ? 'min-h-[26rem]' : 'min-h-[24rem]')}
        style={{ backgroundImage: 'radial-gradient(hsl(var(--border)) 1px, transparent 1px)', backgroundSize: '15px 15px' }}
      >
        <div
          data-testid="client-preview-frame"
          data-device={device}
          className={cn(
            'w-full overflow-hidden bg-white shadow-lg shadow-slate-900/10 transition-[max-width] duration-200 motion-reduce:transition-none',
            mobile ? 'max-w-[19rem] rounded-[1.6rem] border-[5px] border-slate-800' : cn('rounded-xl border border-slate-200', full ? 'max-w-4xl' : 'max-w-2xl'),
          )}
        >
          <div className="relative flex h-8 items-center justify-center gap-1.5 border-b border-slate-200 bg-white px-10 text-[11px] text-slate-500">
            {!mobile && (
              <span className="absolute left-3 flex gap-1" aria-hidden="true">
                {[0, 1, 2].map((dot) => <span key={dot} className="h-1.5 w-1.5 rounded-full bg-slate-300" />)}
              </span>
            )}
            {surface === 'email' ? <Mail className="h-3 w-3 shrink-0" aria-hidden="true" /> : <Lock className="h-3 w-3 shrink-0" aria-hidden="true" />}
            <span className="truncate">{surface === 'email' ? `${SAMPLE_CLIENT.first}’s inbox` : delivery.host}</span>
          </div>
          {/* Sample content, described once for a screen reader and otherwise left out of its way. */}
          <p className="sr-only">
            Sample {surface === 'email' ? 'client email' : surface === 'onboarding' ? 'client intake' : 'client dashboard'} for {brand.name}, drawn in your brand colors.
          </p>
          {realIntake ? (
            <ClientOnboardingPreview
              definition={starterOnboardingTemplate(brand.name).definition}
              workspaceName={brand.name}
              workspaceLogoUrl={brand.logoUrl}
              accentColor={brand.accent}
              recipientName={SAMPLE_CLIENT.first}
              className="rounded-none border-0"
            />
          ) : (
            <div aria-hidden="true" className="select-none">
              {surface === 'dashboard' && <DashboardSurface brand={brand} />}
              {surface === 'onboarding' && <OnboardingSurface brand={brand} />}
              {surface === 'email' && <EmailSurface brand={brand} delivery={delivery} />}
            </div>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-t border-border px-4 py-2.5 text-xs text-muted-foreground">
        {full ? (
          <span className="flex items-center gap-1.5"><Info className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />Sample client. Nothing here is sent or saved.</span>
        ) : surface === 'email' ? (
          <>
            <span className="flex min-w-0 items-center gap-1.5">
              <Mail className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate">{delivery.senderAddress ? `Sent from ${delivery.senderAddress}` : 'Sent from the Get On A Pod mailbox'}</span>
            </span>
            {emailHref && <Link to={emailHref} className="font-medium text-primary underline-offset-4 hover:underline">Email settings</Link>}
          </>
        ) : (
          <>
            <span className="flex min-w-0 items-center gap-1.5">
              <Globe className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate">{delivery.customDomain ? delivery.host : `Default address: ${delivery.host}`}</span>
            </span>
            {domainHref && <Link to={domainHref} className="font-medium text-primary underline-offset-4 hover:underline">Manage domain</Link>}
          </>
        )}
      </div>
    </section>
  )
}
