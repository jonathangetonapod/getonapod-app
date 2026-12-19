import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertTriangle, CheckCircle2, Copy, Globe, Loader2, RefreshCw } from 'lucide-react'
import { toast } from 'sonner'
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { isRootDomain, normalizeDomainInput } from '@/lib/customDomain'
import {
  addWorkspaceOwnDomain,
  checkWorkspaceOwnDomain,
  getWorkspaceOwnDomain,
  removeWorkspaceOwnDomain,
  workspaceOwnDomainQueryKey,
  type WorkspaceOwnDomain,
} from '@/services/workspaceOwnDomain'

interface WorkspaceOwnDomainCardProps {
  workspaceId: string
}

const HOSTNAME_PATTERN = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/u

/** Why what was typed cannot be used, in the owner's own terms. Null when it can. */
// Exported for its test; the card is the only caller.
// eslint-disable-next-line react-refresh/only-export-components
export function ownDomainProblem(value: string, platformHost: string): string | null {
  const hostname = normalizeDomainInput(value)
  if (!hostname) return null
  if (!hostname.includes('.') || !HOSTNAME_PATTERN.test(hostname) || hostname.length > 253) {
    return 'Enter an address like podcasts.youragency.com: letters, numbers and hyphens, with dots between.'
  }
  if (hostname === platformHost || hostname.endsWith(`.${platformHost}`)) {
    return 'That is our address. Use one on a domain you own and can edit the DNS for.'
  }
  if (isRootDomain(hostname) || hostname.startsWith('www.')) {
    const root = hostname.startsWith('www.') ? hostname.slice(4) : hostname
    return `${hostname} is the address your website is on, and pointing it here would replace your site. Use a subdomain such as podcasts.${root}.`
  }
  return null
}

const waiting = (domain: WorkspaceOwnDomain) => domain.status === 'awaiting_dns' || domain.status === 'provisioning'

/**
 * The agency's own web address for the pages its clients open.
 *
 * Until one is serving, every client link (the portal, dashboards, intake, and
 * the links inside client emails) is on the platform's address. That was true
 * and nothing said so: an owner found out when a client asked what
 * getonapod.com was. So this card states which address is in use right now,
 * and the wait between adding the DNS record and going live is spelled out,
 * because that is the stretch in which the old address is still the one
 * clients see.
 */
export const WorkspaceOwnDomainCard = ({ workspaceId }: WorkspaceOwnDomainCardProps) => {
  const queryClient = useQueryClient()
  const [hostname, setHostname] = useState('')
  const [removing, setRemoving] = useState<WorkspaceOwnDomain | null>(null)
  // The hostname that was refused because another workspace has claimed it.
  const [claimed, setClaimed] = useState<string | null>(null)
  const queryKey = workspaceOwnDomainQueryKey(workspaceId)
  const query = useQuery({
    queryKey,
    queryFn: () => getWorkspaceOwnDomain(workspaceId),
    enabled: Boolean(workspaceId),
    retry: false,
    staleTime: 15_000,
    // A waiting address is re-checked on the server every minute. Reading it
    // again here is what turns "Waiting" into "Live" without a reload.
    refetchInterval: (current) => (current.state.data?.domains.some(waiting) ? 30_000 : false),
  })
  const refresh = () => Promise.all([
    queryClient.invalidateQueries({ queryKey }),
    queryClient.invalidateQueries({ queryKey: ['setup-checklist', workspaceId] }),
  ])

  const addMutation = useMutation({
    mutationFn: (value: string) => addWorkspaceOwnDomain(workspaceId, value),
    onSuccess: async () => {
      setHostname('')
      setClaimed(null)
      await refresh()
      toast.success('Address added. Create the DNS record shown below to switch it on.')
    },
    onError: (error, attempted) => {
      // Claimed by somebody else is not the end of it: the owner of the domain
      // can prove it, and the card says how in place of a toast that vanishes.
      if ((error as { code?: unknown }).code === 'HOSTNAME_TAKEN' && query.data?.cname_target) {
        setClaimed(attempted)
        return
      }
      setClaimed(null)
      toast.error(error instanceof Error ? error.message : 'The address could not be added.')
    },
  })
  const checkMutation = useMutation({
    mutationFn: (domain: WorkspaceOwnDomain) => checkWorkspaceOwnDomain(workspaceId, domain.id),
    onSuccess: async (status) => {
      await refresh()
      if (status === 'active') toast.success('Your address is live.')
      else if (status === 'provisioning') toast.success('The record is in place. The secure certificate is being issued.')
      else if (status === 'awaiting_dns') toast.message('The record is not visible yet. This is checked again every minute.')
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : 'The address could not be checked.'),
  })
  const removeMutation = useMutation({
    mutationFn: (domain: WorkspaceOwnDomain) => removeWorkspaceOwnDomain(workspaceId, domain.id),
    onSuccess: async () => {
      setRemoving(null)
      await refresh()
      toast.success('Address removed.')
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : 'The address could not be removed.'),
  })

  const copy = async (value: string) => {
    try {
      await navigator.clipboard.writeText(value)
      toast.success('Copied.')
    } catch {
      toast.error('Copy did not work. Select the text and copy it by hand.')
    }
  }

  // Nothing is shown until it is known: an owner should never read "you have
  // no address" for the moment before theirs loads.
  if (query.isLoading) return null
  const view = query.data
  const platformHost = view?.platform_host ?? 'getonapod.com'
  const domains = view?.domains ?? []
  const live = domains.find((domain) => domain.status === 'active' && domain.is_primary)
  const problem = ownDomainProblem(hostname, platformHost)
  const ready = Boolean(normalizeDomainInput(hostname)) && !problem

  return (
    <>
      <Card id="own-domain" data-testid="own-domain-card" className="min-w-0 border-border/70 shadow-sm">
        <CardContent className="space-y-4 p-5 sm:p-6">
          <div className="flex min-w-0 items-start gap-3">
            <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${live ? 'bg-emerald-50 text-emerald-700' : 'bg-muted text-muted-foreground'}`}>
              <Globe className="h-5 w-5" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h3 className="font-semibold">Your own web address</h3>
              <p className="mt-1 max-w-prose text-sm text-muted-foreground">
                {query.error instanceof Error
                  ? query.error.message
                  : live
                    ? `Your clients open their portal, dashboards and intake on ${live.hostname}, and the links in your client emails use it too.`
                    : `Your clients open their portal, dashboards and intake on ${platformHost}, and the links in your client emails point there. Put them on an address of your own, such as podcasts.youragency.com.`}
              </p>
            </div>
          </div>

          {query.error && (
            <Button type="button" variant="outline" className="min-h-11" onClick={() => void query.refetch()}>
              <RefreshCw className="mr-2 h-4 w-4" aria-hidden="true" />Try again
            </Button>
          )}

          {domains.map((domain) => (
            <div key={domain.id} className="space-y-3 rounded-lg border p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex min-w-0 flex-wrap items-center gap-2">
                  <span className="truncate font-mono text-sm">{domain.hostname}</span>
                  {domain.status === 'active' && <Badge variant="outline" className="border-emerald-200 bg-emerald-50 text-emerald-800">Live</Badge>}
                  {domain.status === 'awaiting_dns' && <Badge variant="outline" className="border-amber-300 bg-amber-50 text-amber-900">Waiting for your DNS record</Badge>}
                  {domain.status === 'provisioning' && <Badge variant="outline" className="border-blue-200 bg-blue-50 text-blue-800">Almost live</Badge>}
                  {domain.status === 'failed' && <Badge variant="outline" className="border-destructive/30 bg-destructive/10 text-destructive">Not working</Badge>}
                  {domain.status === 'disabled' && <Badge variant="outline">Turned off</Badge>}
                </div>
                <div className="flex flex-wrap gap-2">
                  {domain.status !== 'active' && domain.status !== 'disabled' && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={checkMutation.isPending}
                      onClick={() => checkMutation.mutate(domain)}
                    >
                      {checkMutation.isPending
                        ? <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                        : <RefreshCw className="mr-2 h-3.5 w-3.5" aria-hidden="true" />}
                      Check now
                    </Button>
                  )}
                  {view?.can_manage && domain.status !== 'disabled' && (
                    <Button type="button" variant="outline" size="sm" onClick={() => setRemoving(domain)}>Remove</Button>
                  )}
                </div>
              </div>

              {domain.status === 'active' && (
                <p className="flex items-start gap-2 text-sm text-muted-foreground">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
                  <span>
                    {domain.is_primary
                      ? 'New client links use this address. Links you sent before it went live still work.'
                      : 'This address is working, but client links are built from a different one.'}
                  </span>
                </p>
              )}

              {waiting(domain) && (
                // The stretch this card exists for: the address is added, the
                // owner thinks it is done, and their clients still see ours.
                <p className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-950">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
                  <span>
                    Not live yet. Until it is, the links in your client emails and your portal address stay on {platformHost}.
                    {domain.status === 'provisioning' ? ' Your record is in place and the secure certificate is being issued, which usually takes a few minutes.' : ''}
                  </span>
                </p>
              )}

              {domain.status === 'awaiting_dns' && domain.last_error && (
                // What the last check actually found. A record that exists but
                // points at the wrong value reads as "still waiting" otherwise.
                <p className="text-xs text-muted-foreground">Last check: {domain.last_error}.</p>
              )}

              {domain.status === 'disabled' && (
                <p className="text-sm text-muted-foreground">
                  This address has been turned off, so client links are on {platformHost}. Contact support to turn it back on or to use a different one.
                </p>
              )}

              {domain.status === 'failed' && (
                <p className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" aria-hidden="true" />
                  <span>
                    This address is not working, so client links are on {platformHost}.
                    {domain.last_error ? ` ${domain.last_error}.` : ''} Check the record below at your DNS host, then press Check now.
                  </span>
                </p>
              )}

              {domain.status !== 'active' && domain.status !== 'disabled' && domain.dns_record_value && (
                <div className="rounded-lg border bg-muted/20 p-3 text-sm">
                  <p className="font-medium">
                    {domain.status === 'provisioning' ? 'The record you created:' : 'Create this one record where your domain is managed:'}
                  </p>
                  <dl className="mt-2 grid gap-2 text-xs sm:grid-cols-3">
                    <div><dt className="text-muted-foreground">Type</dt><dd className="mt-0.5 font-mono">{domain.dns_record_type}</dd></div>
                    <div className="min-w-0"><dt className="text-muted-foreground">Name</dt><dd className="mt-0.5 truncate font-mono">{domain.dns_record_name ?? domain.hostname}</dd></div>
                    <div className="min-w-0">
                      <dt className="text-muted-foreground">Value</dt>
                      <dd className="mt-0.5 flex items-center gap-1">
                        <span className="truncate font-mono">{domain.dns_record_value}</span>
                        <button
                          type="button"
                          className="shrink-0 text-muted-foreground hover:text-foreground"
                          onClick={() => void copy(domain.dns_record_value ?? '')}
                          aria-label={`Copy the DNS value for ${domain.hostname}`}
                        >
                          <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </dd>
                    </div>
                  </dl>
                  {domain.status === 'awaiting_dns' && (
                    <ul className="mt-3 list-disc space-y-1 pl-5 text-xs text-muted-foreground">
                      <li>Your domain is managed wherever you bought it or where your website is set up, for example GoDaddy, Namecheap or Cloudflare. Whoever looks after your website can add this for you.</li>
                      <li>On Cloudflare, set Proxy status to DNS only: a grey cloud, not orange.</li>
                      <li>It usually goes live a few minutes after the record is saved. This page checks every minute, so you can leave it.</li>
                    </ul>
                  )}
                </div>
              )}
            </div>
          ))}

          {view && domains.length === 0 && view.can_manage && (
            <form
              className="space-y-2"
              onSubmit={(event) => {
                event.preventDefault()
                if (ready && !addMutation.isPending) addMutation.mutate(normalizeDomainInput(hostname))
              }}
            >
              <Label htmlFor="own-domain-hostname">The address your clients should see</Label>
              <div className="flex flex-wrap gap-2">
                <Input
                  id="own-domain-hostname"
                  className="min-h-11 max-w-sm flex-1 font-mono"
                  placeholder="podcasts.youragency.com"
                  autoComplete="off"
                  spellCheck={false}
                  value={hostname}
                  onChange={(event) => {
                    setHostname(event.target.value)
                    if (claimed && normalizeDomainInput(event.target.value) !== claimed) setClaimed(null)
                  }}
                  aria-invalid={Boolean(problem)}
                  aria-describedby="own-domain-help"
                />
                <Button type="submit" className="min-h-11" disabled={!ready || addMutation.isPending}>
                  {addMutation.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />}
                  {addMutation.isPending ? 'Adding…' : 'Add address'}
                </Button>
              </div>
              <p id="own-domain-help" className={`text-xs ${problem ? 'text-destructive' : 'text-muted-foreground'}`}>
                {problem ?? 'Pick a subdomain you are not already using. Next you will get one DNS record to add, and the address goes live a few minutes after that.'}
              </p>
              {claimed && view.cname_target && (
                <div role="alert" className="space-y-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">
                  <p className="font-medium">{claimed} has already been claimed by another workspace.</p>
                  <p>
                    If the domain is yours, you can take it back. Create this record where your domain is managed, wait a few minutes, then press Add address again. Only someone who controls the domain can do that, which is the proof.
                  </p>
                  <dl className="grid gap-2 text-xs sm:grid-cols-3">
                    <div><dt className="text-amber-900/80">Type</dt><dd className="mt-0.5 font-mono">CNAME</dd></div>
                    <div className="min-w-0"><dt className="text-amber-900/80">Name</dt><dd className="mt-0.5 truncate font-mono">{claimed}</dd></div>
                    <div className="min-w-0">
                      <dt className="text-amber-900/80">Value</dt>
                      <dd className="mt-0.5 flex items-center gap-1">
                        <span className="truncate font-mono">{view.cname_target}</span>
                        <button
                          type="button"
                          className="shrink-0 text-amber-900/80 hover:text-amber-950"
                          onClick={() => void copy(view.cname_target ?? '')}
                          aria-label={`Copy the DNS value for ${claimed}`}
                        >
                          <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </dd>
                    </div>
                  </dl>
                  <p className="text-xs">If it is not your domain, pick a different address.</p>
                </div>
              )}
            </form>
          )}

          {view && domains.length === 0 && !view.can_manage && (
            <p className="text-sm text-muted-foreground">Only the workspace owner can add an address.</p>
          )}
        </CardContent>
      </Card>

      <AlertDialog open={Boolean(removing)} onOpenChange={(open) => { if (!open) setRemoving(null) }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove {removing?.hostname}?</AlertDialogTitle>
            <AlertDialogDescription>
              {removing?.status === 'active'
                ? `Links you have already sent on ${removing.hostname} will stop working, and new client links go back to ${platformHost}.`
                : `Client links stay on ${platformHost}. You can add an address again at any time.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={removeMutation.isPending}>Keep it</AlertDialogCancel>
            <AlertDialogAction
              disabled={removeMutation.isPending}
              onClick={(event) => {
                // Stay open until the request settles, so a failure is seen.
                event.preventDefault()
                if (removing) removeMutation.mutate(removing)
              }}
            >
              {removeMutation.isPending ? 'Removing…' : 'Remove address'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
