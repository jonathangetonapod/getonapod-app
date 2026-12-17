import { Activity, AlertTriangle, CheckCircle2, Loader2, PauseCircle, PlugZap, RefreshCw } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { formatRate, sendingHealth, type SendingIssueKind } from '@/lib/campaignConversations'
import type { SyncFreshness } from '@/lib/syncFreshness'
import type { WorkspaceClientCampaign } from '@/services/workspaceCampaigns'

interface SendingHealthCardProps {
  campaign: WorkspaceClientCampaign
  providerLabel: string
  connected: boolean
  freshness: SyncFreshness | null
  canManage: boolean
  syncing: boolean
  onSync: () => void
  optionsHref: string
  mailboxesHref: string
  connectionHref: string
}

const Line = ({ label, value, tone }: { label: string; value: string; tone?: 'warn' }) => (
  <div className="flex items-center justify-between gap-3 border-t py-2.5 text-sm">
    <span>{label}</span>
    <strong className={`tabular-nums ${tone === 'warn' ? 'text-amber-800' : ''}`}>{value}</strong>
  </div>
)

/** Where each kind of problem is actually fixed. */
const FIX: Record<SendingIssueKind, 'options' | 'mailboxes'> = {
  provider_attention: 'options',
  campaign_error: 'options',
  provider_missing: 'options',
  bounce_rate: 'mailboxes',
}

/**
 * Whether sending needs a person. Warning styling comes from the same rule
 * as the Needs attention count on All clients, so the two cannot disagree.
 */
export const SendingHealthCard = ({
  campaign, providerLabel, connected, freshness, canManage, syncing, onSync, optionsHref, mailboxesHref, connectionHref,
}: SendingHealthCardProps) => {
  const health = sendingHealth(campaign, providerLabel)
  const fixes = [...new Set(health.issues.map((issue) => FIX[issue.kind]))]
  const bounceWarn = health.issues.some((issue) => issue.kind === 'bounce_rate')
  return (
    <section aria-labelledby="sending-health-title" className="overflow-hidden rounded-xl border bg-card">
      <div className="flex items-center justify-between gap-3 px-4 pb-3 pt-4 sm:px-5">
        <h2 id="sending-health-title" className="text-lg font-semibold tracking-tight">Sending health</h2>
        <Activity className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
      </div>
      <div className="px-4 pb-4 sm:px-5">
        {!connected ? (
          <p className="inline-flex items-center gap-1.5 rounded-md bg-red-50 px-2 py-1 text-xs font-semibold text-red-800">
            <PlugZap className="h-3.5 w-3.5" aria-hidden="true" />{providerLabel} is not connected
          </p>
        ) : health.needsAttention ? (
          <p className="inline-flex items-center gap-1.5 rounded-md bg-amber-50 px-2 py-1 text-xs font-semibold text-amber-900">
            <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />Needs attention
          </p>
        ) : campaign.status === 'active' ? (
          <p className="inline-flex items-center gap-1.5 rounded-md bg-emerald-50 px-2 py-1 text-xs font-semibold text-emerald-800">
            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />Sending automatically
          </p>
        ) : (
          <p className="inline-flex items-center gap-1.5 rounded-md bg-muted px-2 py-1 text-xs font-semibold text-muted-foreground">
            <PauseCircle className="h-3.5 w-3.5" aria-hidden="true" />{campaign.status === 'paused' ? 'Paused' : campaign.status === 'completed' ? 'Completed' : 'Not sending yet'}
          </p>
        )}
        {health.issues.length > 0 && (
          <ul className="mt-2 space-y-1 text-sm text-amber-900">
            {health.issues.map((issue) => <li key={issue.kind} className="break-words">{issue.label}</li>)}
          </ul>
        )}
        <p className="mb-3 mt-2 text-xs text-muted-foreground">
          {health.queued > 0
            ? campaign.status === 'active'
              ? `Queued pitches go out in the campaign's next sending window.${health.sendingNow > 0 ? ` ${health.sendingNow} already started without a launch.` : ''}`
              : 'Queued pitches wait until the campaign is launched.'
            : 'No pitches are waiting to send.'}
        </p>
        <Line label="Pitches in queue" value={health.queued.toLocaleString()} />
        <Line label="Emails sent" value={health.sent.toLocaleString()} />
        <Line
          label="Bounced"
          value={health.sent > 0 ? `${health.bounced.toLocaleString()} · ${formatRate(health.bounceRate)}` : '—'}
          tone={bounceWarn ? 'warn' : undefined}
        />
        <Line label="Unsubscribed" value={health.sent > 0 ? health.unsubscribed.toLocaleString() : '—'} />
        <div className="flex items-center justify-between gap-3 border-t py-2.5 text-sm">
          <span>Last sync</span>
          <span className={freshness?.stale ? 'text-right font-semibold text-amber-800' : 'text-right font-semibold'}>
            {freshness ? freshness.label.replace(/^Totals synced /, '') : '—'}
          </span>
        </div>
        <div className="mt-2 flex flex-col gap-2">
          {!connected && (
            <Button asChild variant="outline" className="w-full"><Link to={connectionHref}>Manage connection</Link></Button>
          )}
          {connected && fixes.includes('options') && (
            <Button asChild className="w-full"><Link to={optionsHref}>Resolve in campaign options</Link></Button>
          )}
          {connected && fixes.includes('mailboxes') && (
            <Button asChild variant={fixes.includes('options') ? 'outline' : 'default'} className="w-full"><Link to={mailboxesHref}>Review mailboxes</Link></Button>
          )}
          {connected && canManage && (
            <Button type="button" variant="outline" className="w-full" onClick={onSync} disabled={syncing}>
              {syncing ? <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" /> : <RefreshCw className="mr-2 h-4 w-4" aria-hidden="true" />}
              {syncing ? 'Syncing…' : `Sync with ${providerLabel}`}
            </Button>
          )}
        </div>
      </div>
    </section>
  )
}
