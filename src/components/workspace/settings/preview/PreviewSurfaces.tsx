import { Check, UserRound } from 'lucide-react'
import { reviewBrandFrom, reviewBrandStyle } from '@/components/review/reviewBrand'
import { readableColor } from '@/lib/brandColor'
import { onboardingAccentColor } from '@/lib/onboardingBrand'
import {
  SAMPLE_CLIENT,
  SAMPLE_SHOWS,
  type PreviewBrand,
  type PreviewDelivery,
} from '@/components/workspace/settings/preview/previewTypes'

/*
 * These draw what each client page does with the brand, from the same colour
 * functions those pages use, at any width: the frame they sit in is narrower
 * than the window, so they cannot lean on the window's breakpoints. Nothing
 * in them is a control. A preview that could be clicked would look like it
 * does something for a client.
 */

const Mark = ({ brand, tone }: { brand: PreviewBrand; tone: 'onColor' | 'onWhite' }) => (brand.logoUrl ? (
  <span className={`flex h-8 max-w-24 shrink-0 items-center justify-center rounded-md ${tone === 'onColor' ? 'bg-white px-1.5 py-1' : ''}`}>
    <img src={brand.logoUrl} alt="" className="max-h-full max-w-full object-contain" />
  </span>
) : (
  <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-xs font-bold ${tone === 'onColor' ? 'bg-white/15 ring-1 ring-white/25' : 'bg-slate-900 text-white'}`}>
    {brand.initials}
  </span>
))

const ShowTile = ({ color }: { color: string }) => (
  <span className="flex h-10 w-10 shrink-0 items-end gap-0.5 rounded-lg p-2" style={{ backgroundColor: color }} aria-hidden="true">
    {[55, 100, 70, 40].map((height, index) => (
      <span key={index} className="flex-1 rounded-sm bg-white/80" style={{ height: `${height}%` }} />
    ))}
  </span>
)

/**
 * The shortlist dashboard a client or prospect opens. Primary fills the
 * header and the pick buttons; accent marks the kickers and the main call to
 * action, each with whichever ink reads on it, as the real page does.
 */
export const DashboardSurface = ({ brand }: { brand: PreviewBrand }) => (
  <div style={reviewBrandStyle(reviewBrandFrom(brand.primary, brand.accent))} className="bg-white text-slate-900">
    <div className="relative overflow-hidden bg-[var(--campaign-primary)] p-5 text-[var(--campaign-primary-foreground)]">
      <span className="pointer-events-none absolute -right-10 -top-12 h-36 w-36 rounded-full bg-[var(--campaign-accent)] opacity-25 blur-2xl" aria-hidden="true" />
      <div className="relative flex items-center gap-2.5">
        <Mark brand={brand} tone="onColor" />
        <span className="min-w-0 flex-1 truncate text-sm font-semibold">{brand.name}</span>
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-current/30 text-[10px] font-semibold opacity-90">{SAMPLE_CLIENT.initials}</span>
      </div>
      <p className="relative mt-6 text-[10px] font-bold uppercase tracking-[0.16em] opacity-70">Prepared for {SAMPLE_CLIENT.full}</p>
      <p className="relative mt-1.5 text-xl font-semibold leading-tight tracking-tight">Welcome back, {SAMPLE_CLIENT.first}</p>
      <p className="relative mt-1 text-sm opacity-85">You have 3 new podcast matches.</p>
      <span className="relative mt-4 inline-flex min-h-9 items-center rounded-full bg-[var(--campaign-accent)] px-4 text-xs font-semibold text-[var(--campaign-accent-foreground)]">
        Review matches
      </span>
    </div>
    <div className="p-5">
      <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-[var(--campaign-accent)]">Top matches</p>
      <ul className="mt-1 divide-y divide-slate-100">
        {SAMPLE_SHOWS.map((show) => (
          <li key={show.title} className="flex items-center gap-3 py-2.5">
            <ShowTile color={show.tile} />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[13px] font-semibold">{show.title}</span>
              <span className="block truncate text-xs text-slate-500">{show.detail}</span>
            </span>
            <span className="shrink-0 rounded-full bg-[var(--campaign-primary)] px-3 py-1 text-[11px] font-semibold text-[var(--campaign-primary-foreground)]">Pick</span>
          </li>
        ))}
      </ul>
    </div>
  </div>
)

/**
 * The intake a client fills in. The real one draws its header from dark to
 * the accent and marks progress, choices and the next step in the accent;
 * the primary colour does not appear on it.
 */
export const OnboardingSurface = ({ brand }: { brand: PreviewBrand }) => {
  const accent = onboardingAccentColor(brand.accent)
  const onAccent = readableColor(accent)
  return (
    <div className="bg-slate-50 p-3 text-slate-900">
      <div className="rounded-2xl p-4 text-white" style={{ background: `linear-gradient(135deg, #111827 0%, ${accent} 100%)` }}>
        <div className="flex items-center gap-3">
          <Mark brand={brand} tone="onColor" />
          <span className="min-w-0">
            <span className="block text-[10px] font-bold uppercase tracking-[0.16em] text-white/70">Client intake</span>
            <span className="block truncate text-sm font-bold">{brand.name}</span>
          </span>
        </div>
      </div>
      <div className="mt-3 overflow-hidden rounded-2xl bg-white shadow-sm">
        <div className="h-1.5" style={{ background: `linear-gradient(90deg, ${accent}, ${accent}99, ${accent}55)` }} />
        <div className="space-y-3 p-4">
          <p className="text-xs text-slate-500">Hi {SAMPLE_CLIENT.first},</p>
          <p className="text-base font-bold leading-snug">Welcome. Let’s get your details</p>
          <div className="h-1.5 overflow-hidden rounded-full bg-slate-100">
            <div className="h-full w-1/3 rounded-full" style={{ backgroundColor: accent }} />
          </div>
          <p className="text-[10px] font-bold uppercase tracking-[0.16em]" style={{ color: accent }}>Section 1 of 3</p>
          <div className="space-y-2">
            {['Leadership', 'Growth marketing'].map((option, index) => (
              <div key={option} className="flex items-center gap-2.5 rounded-lg border border-slate-200 p-2.5 text-[13px]">
                <span
                  className="flex h-4 w-4 shrink-0 items-center justify-center rounded border border-slate-300"
                  style={index === 0 ? { backgroundColor: accent, borderColor: accent, color: onAccent } : undefined}
                >
                  {index === 0 && <Check className="h-3 w-3" aria-hidden="true" />}
                </span>
                {option}
              </div>
            ))}
          </div>
          <span className="inline-flex min-h-9 items-center rounded-lg px-4 text-xs font-semibold" style={{ backgroundColor: accent, color: onAccent }}>
            Save &amp; continue
          </span>
        </div>
      </div>
    </div>
  )
}

/**
 * A client email. The envelope is exact: who it is from, which mailbox sends
 * it, where a reply goes and which address its link opens. The wording inside
 * is written in the email workflow, not in this app, so the body is a
 * stand-in and is labelled as one.
 */
export const EmailSurface = ({ brand, delivery }: { brand: PreviewBrand; delivery: PreviewDelivery }) => (
  <div className="bg-white text-slate-900">
    <dl className="space-y-1.5 border-b border-slate-200 p-4 text-xs">
      <div className="flex gap-2">
        <dt className="w-14 shrink-0 text-slate-500">From</dt>
        <dd className="min-w-0 break-words">
          <span className="font-semibold">{delivery.senderName}</span>{' '}
          <span className="text-slate-500">{delivery.senderAddress ? `<${delivery.senderAddress}>` : 'via the Get On A Pod mailbox'}</span>
        </dd>
      </div>
      <div className="flex gap-2">
        <dt className="w-14 shrink-0 text-slate-500">Reply-to</dt>
        <dd className="min-w-0 break-words">{delivery.replyTo ?? 'Nobody yet. Add a reply-to address.'}</dd>
      </div>
      <div className="flex gap-2">
        <dt className="w-14 shrink-0 text-slate-500">To</dt>
        <dd className="flex items-center gap-1.5"><UserRound className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />{SAMPLE_CLIENT.full}</dd>
      </div>
    </dl>
    <div className="space-y-3 p-4 text-[13px] leading-6">
      <div className="flex items-center gap-2.5">
        <Mark brand={brand} tone="onWhite" />
        <span className="min-w-0 truncate text-sm font-semibold">{brand.name}</span>
      </div>
      <p>Hi {SAMPLE_CLIENT.first},</p>
      <p>We found three shows that fit your story. Pick the ones you would like us to pitch.</p>
      <p className="break-all text-xs text-slate-500">
        Link opens: <span className="font-mono text-slate-700">https://{delivery.host}/client/…</span>
      </p>
      <p className="border-t border-slate-200 pt-3 text-xs text-slate-500">
        Sample wording. The sender, reply address and link address above are the real ones.
      </p>
    </div>
  </div>
)
