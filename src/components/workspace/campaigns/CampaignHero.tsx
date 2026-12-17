import { ArrowUpRight, MessagesSquare } from 'lucide-react'
import { Link } from 'react-router-dom'
import type { WorkspaceClientCampaign } from '@/services/workspaceCampaigns'

const STATUS: Record<WorkspaceClientCampaign['status'], { label: string; className: string }> = {
  active: { label: 'Active', className: 'bg-emerald-900/60 text-emerald-100' },
  paused: { label: 'Paused', className: 'bg-violet-900/70 text-violet-100' },
  draft: { label: 'Draft', className: 'bg-sky-900/60 text-sky-100' },
  completed: { label: 'Completed', className: 'bg-slate-700 text-slate-100' },
  attention: { label: 'Needs attention', className: 'bg-amber-900/70 text-amber-100' },
}

interface CampaignHeroProps {
  clientName: string
  campaign: WorkspaceClientCampaign | null
  providerLabel: string
  detailHref: string
  repliesHref: string
}

/** Who this is, which campaign, and its real status, before anything else. */
export const CampaignHero = ({ clientName, campaign, providerLabel, detailHref, repliesHref }: CampaignHeroProps) => {
  const status = campaign ? STATUS[campaign.status] : null
  return (
    <section
      aria-labelledby="campaign-hero-title"
      className="relative isolate overflow-hidden rounded-2xl bg-[#28213f] px-5 py-6 text-white sm:px-8 sm:py-7"
    >
      {/* Decorative sound rings, as in the reference; hidden from assistive tech. */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-56 top-1/2 -z-10 h-56 w-[440px] -translate-y-1/2 -rotate-[19deg] opacity-70 sm:-right-24"
        style={{
          background: 'repeating-radial-gradient(ellipse at 55% 50%, transparent 0 6px, #a58de19c 7px 8px, transparent 9px 12px)',
          maskImage: 'linear-gradient(90deg, transparent, #000 34%)',
          WebkitMaskImage: 'linear-gradient(90deg, transparent, #000 34%)',
        }}
      />
      <div className="flex flex-wrap items-center gap-2 text-sm text-[#d9cfee]">
        {status ? (
          <span className={`inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-xs font-semibold ${status.className}`}>
            <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden="true" />
            {status.label}
          </span>
        ) : (
          <span className="rounded-md bg-white/10 px-2 py-0.5 text-xs font-semibold">No campaign yet</span>
        )}
        <span>Client campaign{campaign ? ` · ${providerLabel}` : ''}</span>
      </div>
      <h1 id="campaign-hero-title" className="mt-2 break-words text-3xl font-bold tracking-tight sm:text-5xl">{clientName}</h1>
      <p className="mt-1 break-words text-base text-[#e7e0f5]">{campaign?.name || 'Podcast outreach'}</p>
      {campaign && (
        <div className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-sm">
          <Link to={detailHref} className="inline-flex items-center gap-1 font-semibold text-white underline-offset-4 hover:underline">
            Campaign details<ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
          <Link to={repliesHref} className="inline-flex items-center gap-1.5 font-semibold text-white underline-offset-4 hover:underline">
            <MessagesSquare className="h-3.5 w-3.5" aria-hidden="true" />All replies
          </Link>
        </div>
      )}
    </section>
  )
}
