import { useEffect, useRef, useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { AlertTriangle, CheckCircle2, ExternalLink, Loader2, RefreshCw } from 'lucide-react'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { OwnDomainRecord } from '@/components/workspace/OwnDomainRecord'
import { PLATFORM_SUPPORT_EMAIL } from '@/lib/config'
import { subdomainLabel } from '@/lib/customDomain'
import { ownDomainInstructions, ownDomainRecordAdvice } from '@/lib/ownDomainAdvice'
import type { WorkspaceDomainStatus } from '@/services/workspaceDomains'
import { checkWorkspaceOwnDomain, type WorkspaceOwnDomain, type WorkspaceOwnDomainRecord } from '@/services/workspaceOwnDomain'

interface OwnDomainRowProps {
  workspaceId: string
  domain: WorkspaceOwnDomain
  platformHost: string
  canManage: boolean
  /** Read the address again, here and wherever else it is shown. */
  onChanged: () => Promise<unknown>
  onRemove: (domain: WorkspaceOwnDomain) => void
  onCopy: (value: string, done?: string) => void
}

// How often an open page asks whether a waiting address has gone live. The
// scheduled check runs every ten minutes, which is a long time to watch a
// page that said it would update.
const AUTO_CHECK_MS = 60_000

const STATUS_LABEL: Record<WorkspaceDomainStatus, string> = {
  active: 'Live',
  awaiting_dns: 'Waiting for your DNS record',
  provisioning: 'Almost live',
  failed: 'Not working',
  disabled: 'Turned off',
}
const STATUS_STYLE: Record<WorkspaceDomainStatus, string> = {
  active: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  awaiting_dns: 'border-amber-300 bg-amber-50 text-amber-900',
  provisioning: 'border-blue-200 bg-blue-50 text-blue-800',
  failed: 'border-destructive/30 bg-destructive/10 text-destructive',
  disabled: '',
}

const clock = (at: number) => new Date(at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
const sentence = (text: string) => text.replace(/[.\s]+$/u, '')

/** One address: where it has got to, what its DNS record says, and what to do next. */
export const OwnDomainRow = ({ workspaceId, domain, platformHost, canManage, onChanged, onRemove, onCopy }: OwnDomainRowProps) => {
  // What the last check read from the owner's DNS record, and the status the
  // address had then. Advice about a record outlives its use the moment the
  // status moves on, so it is only shown while that status still holds.
  const [checked, setChecked] = useState<{ record: WorkspaceOwnDomainRecord; status: WorkspaceDomainStatus; at: number } | null>(null)
  const settingUp = domain.status === 'awaiting_dns' || domain.status === 'provisioning'
  const checkable = settingUp || domain.status === 'failed'

  const check = useMutation({
    // `quiet` is a check nobody pressed a button for.
    mutationFn: (_quiet: boolean) => checkWorkspaceOwnDomain(workspaceId, domain.id),
    onSuccess: async (result) => {
      // What the record says stays on the card: it is the thing to act on,
      // and a toast is gone before anybody has opened their DNS host.
      setChecked(result.record ? { record: result.record, status: result.status, at: Date.now() } : null)
      await onChanged()
      if (result.status === 'active') toast.success('Your address is live.')
    },
    onError: (error, quiet) => {
      if (!quiet) toast.error(error instanceof Error ? error.message : 'The address could not be checked.')
    },
  })

  const { mutate, isPending } = check
  const busy = useRef(false)
  busy.current = isPending
  // Once on arrival, so the card opens on what the record says today and
  // not on whatever the last scheduled check happened to store.
  useEffect(() => {
    if (checkable) mutate(true)
    // Only when the address itself changes: a status that moves on is
    // already the result of a check.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [domain.id, mutate])
  useEffect(() => {
    if (!settingUp) return undefined
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible' && !busy.current) mutate(true)
    }, AUTO_CHECK_MS)
    return () => window.clearInterval(timer)
  }, [settingUp, mutate, domain.id])

  // Said aloud when the status changes under the owner, not on arrival.
  const firstStatus = useRef(domain.status)
  const announcement = domain.status === firstStatus.current ? '' : `${domain.hostname}: ${STATUS_LABEL[domain.status]}`

  const finding = checkable && checked && checked.status === domain.status ? checked : null
  const advice = finding ? ownDomainRecordAdvice(finding.record, domain.hostname, domain.status) : null
  const support = `mailto:${PLATFORM_SUPPORT_EMAIL}?subject=${encodeURIComponent(`Web address ${domain.hostname}`)}`

  return (
    <div className="space-y-3 rounded-lg border p-4">
      <span className="sr-only" role="status">{announcement}</span>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <span className="break-all font-mono text-sm">{domain.hostname}</span>
          <Badge variant="outline" className={STATUS_STYLE[domain.status]}>{STATUS_LABEL[domain.status]}</Badge>
        </div>
        <div className="flex flex-wrap gap-2">
          {checkable && (
            <Button type="button" variant="outline" size="sm" disabled={isPending} onClick={() => mutate(false)}>
              {isPending
                ? <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                : <RefreshCw className="mr-2 h-3.5 w-3.5" aria-hidden="true" />}
              {isPending ? 'Checking…' : 'Check now'}
            </Button>
          )}
          {canManage && domain.status !== 'disabled' && (
            <Button type="button" variant="outline" size="sm" onClick={() => onRemove(domain)}>Remove</Button>
          )}
        </div>
      </div>

      {domain.status === 'active' && (
        <div className="space-y-2 text-sm text-muted-foreground">
          <p className="flex items-start gap-2">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
            <span>
              {domain.is_primary
                ? `New client links use this address. Links you sent before it went live still work. Your team still signs in at ${platformHost}.`
                : 'This address is working, but client links are built from a different one.'}
            </span>
          </p>
          <a
            className="inline-flex items-center gap-1 font-medium text-primary underline-offset-4 hover:underline"
            href={`https://${domain.hostname}/portal/login`}
            target="_blank"
            rel="noreferrer"
          >
            See your client sign-in page<ExternalLink className="h-3.5 w-3.5" aria-hidden="true" /><span className="sr-only">(opens in a new tab)</span>
          </a>
        </div>
      )}

      {settingUp && (
        // The stretch this card exists for: the address is added, the owner
        // thinks it is done, and their clients still see ours.
        <p className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-950">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
          <span>
            Not live yet. Until it is, the links in your client emails and your portal address stay on {platformHost}.
            {domain.status === 'provisioning' ? ' Your record is in place and the secure certificate is being issued, which usually takes a few minutes. If this has not changed in an hour, contact support.' : ''}
          </span>
        </p>
      )}

      {domain.status === 'failed' && (
        <p className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" aria-hidden="true" />
          <span>
            This address is not working, so client links are on {platformHost}.
            {domain.last_error ? ` ${sentence(domain.last_error)}.` : ''}
            {advice ? '' : ' Press Check now to see what your DNS record says.'}
          </span>
        </p>
      )}

      {checkable && (
        // Always here, so that what a check finds is announced when it arrives.
        <div aria-live="polite">
          {advice && finding && (
            <div
              data-testid="own-domain-check"
              className={`rounded-lg border px-3 py-2 text-sm ${advice.tone === 'ok' ? 'border-emerald-200 bg-emerald-50 text-emerald-950' : advice.tone === 'fix' ? 'border-amber-300 bg-amber-50 text-amber-950' : 'bg-muted/30'}`}
            >
              <p className="font-medium">{advice.title}</p>
              <p className="mt-1">{advice.detail}</p>
              <p className="mt-1 text-xs opacity-80">
                Checked at {clock(finding.at)}.{settingUp ? ' This page checks again every minute while it is open.' : ''}
              </p>
            </div>
          )}
        </div>
      )}

      {domain.status === 'disabled' && (
        <p className="text-sm text-muted-foreground">
          This address has been turned off, so client links are on {platformHost}.{' '}
          <a className="font-medium text-primary underline underline-offset-4" href={support}>Contact support</a> to turn it back on or to use a different one.
        </p>
      )}

      {checkable && domain.dns_record_value && (
        <div className="space-y-3 rounded-lg border bg-muted/20 p-3 text-sm">
          <p className="font-medium">
            {domain.status === 'provisioning'
              ? 'The record you created:'
              : domain.status === 'failed'
                ? 'The record this address needs:'
                : 'Create this one record where your domain is managed:'}
          </p>
          <OwnDomainRecord hostname={domain.hostname} type={domain.dns_record_type} value={domain.dns_record_value} onCopy={onCopy} />
          {domain.status === 'awaiting_dns' && (
            <ul className="list-disc space-y-1 pl-5 text-xs text-muted-foreground">
              <li>Most DNS hosts want only <span className="font-mono">{subdomainLabel(domain.hostname)}</span> in the Name field and add your domain themselves. A few want the full address, <span className="font-mono">{domain.hostname}</span>.</li>
              <li>Your domain is managed wherever you bought it or where your website is set up, for example GoDaddy, Namecheap or Cloudflare. This adds one new address and does not change your website or email.</li>
              <li>On Cloudflare, set Proxy status to DNS only: a grey cloud, not orange.</li>
              <li>It usually goes live within a few minutes of the record being saved, though some DNS hosts take up to an hour. This page checks every minute while it is open, and we keep checking after you close it.</li>
            </ul>
          )}
          {domain.status !== 'provisioning' && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => onCopy(ownDomainInstructions(domain.hostname, domain.dns_record_value ?? ''), 'Instructions copied. Send them to whoever looks after your website.')}
            >
              Copy instructions to send to someone
            </Button>
          )}
        </div>
      )}
    </div>
  )
}
