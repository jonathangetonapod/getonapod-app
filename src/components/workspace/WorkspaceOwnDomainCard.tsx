import { useEffect, useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Globe, Loader2, RefreshCw } from 'lucide-react'
import { toast } from 'sonner'
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { OwnDomainRecord } from '@/components/workspace/OwnDomainRecord'
import { OwnDomainRow } from '@/components/workspace/OwnDomainRow'
import { showOperationError } from '@/lib/billingRecovery'
import { PLATFORM_SUPPORT_EMAIL } from '@/lib/config'
import { normalizeDomainInput } from '@/lib/customDomain'
import { ownDomainProblem } from '@/lib/ownDomainAdvice'
import {
  addWorkspaceOwnDomain,
  getWorkspaceOwnDomain,
  removeWorkspaceOwnDomain,
  workspaceOwnDomainQueryKey,
  type WorkspaceOwnDomain,
} from '@/services/workspaceOwnDomain'

interface WorkspaceOwnDomainCardProps {
  workspaceId: string
}

const waiting = (domain: WorkspaceOwnDomain) => domain.status === 'awaiting_dns' || domain.status === 'provisioning'
const clock = (at: number) => new Date(at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })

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
  const heading = useRef<HTMLHeadingElement>(null)
  const [hostname, setHostname] = useState('')
  // A half-typed address is not a mistake yet. The reason it cannot be used
  // waits until the owner has left the field.
  const [touched, setTouched] = useState(false)
  const [removingId, setRemovingId] = useState<string | null>(null)
  // The hostname that was refused because another workspace has claimed it,
  // when that was last tried and how many times.
  const [claimed, setClaimed] = useState<{ hostname: string; at: number; tries: number } | null>(null)
  const queryKey = workspaceOwnDomainQueryKey(workspaceId)
  const query = useQuery({
    queryKey,
    queryFn: () => getWorkspaceOwnDomain(workspaceId),
    enabled: Boolean(workspaceId),
    retry: false,
    staleTime: 15_000,
    // The scheduled check may move a waiting address on at any time. Reading
    // it again here is what turns "Waiting" into "Live" without a reload.
    refetchInterval: (current) => (current.state.data?.domains.some(waiting) ? 30_000 : false),
  })
  const refresh = () => Promise.all([
    queryClient.invalidateQueries({ queryKey }),
    queryClient.invalidateQueries({ queryKey: ['setup-checklist', workspaceId] }),
  ])

  const addMutation = useMutation({
    mutationFn: (value: string) => addWorkspaceOwnDomain(workspaceId, value),
    onSuccess: async (_result, attempted) => {
      // Taken back from another workspace: the record that proved it is the
      // record the address needs, so there is nothing left to create.
      const tookBack = claimed?.hostname === attempted
      setHostname('')
      setTouched(false)
      setClaimed(null)
      await refresh()
      toast.success(tookBack
        ? 'Address added. Your DNS record is already in place, so it should go live within a few minutes.'
        : 'Address added. Create the DNS record shown below to switch it on.')
      // The form is gone, and the cursor with it.
      heading.current?.focus()
    },
    onError: (error, attempted) => {
      // An answer can be lost on its way back from a request that did its
      // work. Reading the address again shows it if so, whatever was said.
      void refresh()
      // Claimed by somebody else is not the end of it: the owner of the domain
      // can prove it, and the card says how in place of a toast that vanishes.
      // The notice then stays through any other refusal of the same address,
      // because the record it shows is still the way through.
      if ((error as { code?: unknown }).code === 'HOSTNAME_TAKEN' && query.data?.cname_target) {
        setClaimed((previous) => ({
          hostname: attempted,
          at: Date.now(),
          tries: previous?.hostname === attempted ? previous.tries + 1 : 1,
        }))
        return
      }
      showOperationError(error, 'The address could not be added.')
    },
  })
  const removeMutation = useMutation({
    mutationFn: (domain: WorkspaceOwnDomain) => removeWorkspaceOwnDomain(workspaceId, domain.id),
    onSuccess: async () => {
      setRemovingId(null)
      await refresh()
      toast.success('Address removed.')
      heading.current?.focus()
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : 'The address could not be removed.'),
  })

  const copy = async (value: string, done = 'Copied.') => {
    try {
      await navigator.clipboard.writeText(value)
      toast.success(done)
    } catch {
      toast.error('Copy did not work. Select the text and copy it by hand.')
    }
  }

  // The setup checklist links straight here. The card is the last thing in
  // its section and draws after the page does, so it brings itself into view.
  const loaded = Boolean(query.data)
  useEffect(() => {
    if (loaded && window.location.hash === '#own-domain') {
      document.getElementById('own-domain')?.scrollIntoView?.({ block: 'start' })
    }
  }, [loaded])

  // Nothing is shown until it is known: an owner should never read "you have
  // no address" for the moment before theirs loads.
  if (query.isLoading) return null
  const view = query.data
  const platformHost = view?.platform_host ?? 'getonapod.com'
  const domains = view?.domains ?? []
  const live = domains.find((domain) => domain.status === 'active' && domain.is_primary)
  // Read from the list each time, so the dialog describes the address as it
  // is now and not as it was when Remove was pressed.
  const removing = domains.find((domain) => domain.id === removingId) ?? null
  const problem = ownDomainProblem(hostname, platformHost)
  const ready = Boolean(normalizeDomainInput(hostname)) && !problem
  const shownProblem = touched ? problem : null
  // A read that failed over an address already on screen changes nothing
  // worth saying: the next one will do. Only having nothing to show is an error.
  const failed = !view && query.error instanceof Error ? query.error : null
  const support = `mailto:${PLATFORM_SUPPORT_EMAIL}?subject=${encodeURIComponent('Web address already claimed')}`

  return (
    <>
      <Card id="own-domain" data-testid="own-domain-card" className="min-w-0 scroll-mt-24 border-border/70 shadow-sm">
        <CardContent className="space-y-4 p-5 sm:p-6">
          <div className="flex min-w-0 items-start gap-3">
            <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${live ? 'bg-emerald-50 text-emerald-700' : 'bg-muted text-muted-foreground'}`}>
              <Globe className="h-5 w-5" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h3 ref={heading} tabIndex={-1} className="font-semibold outline-none">Your own web address</h3>
              <p className="mt-1 max-w-prose text-sm text-muted-foreground">
                {failed
                  ? failed.message
                  : live
                    ? `Your clients open their portal, dashboards and intake on ${live.hostname}, and the links in your client emails use it too.`
                    : `Your clients open their portal, dashboards and intake on ${platformHost}, and the links in your client emails point there.${view?.can_manage === false ? '' : ' Put them on an address of your own, such as podcasts.youragency.com.'}`}
              </p>
            </div>
          </div>

          {failed && (
            <Button type="button" variant="outline" className="min-h-11" onClick={() => void query.refetch()}>
              <RefreshCw className="mr-2 h-4 w-4" aria-hidden="true" />Try again
            </Button>
          )}

          {domains.map((domain) => (
            <OwnDomainRow
              key={domain.id}
              workspaceId={workspaceId}
              domain={domain}
              platformHost={platformHost}
              canManage={view?.can_manage === true}
              onChanged={refresh}
              onRemove={(target) => setRemovingId(target.id)}
              onCopy={(value, done) => void copy(value, done)}
            />
          ))}

          {view && domains.length === 0 && view.can_manage && (
            <form
              className="space-y-2"
              onSubmit={(event) => {
                event.preventDefault()
                setTouched(true)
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
                  autoCapitalize="none"
                  spellCheck={false}
                  value={hostname}
                  // Not disabled while adding: that would drop the cursor. An
                  // edit made in that moment would be for an address already sent.
                  readOnly={addMutation.isPending}
                  onBlur={() => setTouched(true)}
                  onChange={(event) => {
                    setHostname(event.target.value)
                    if (claimed && normalizeDomainInput(event.target.value) !== claimed.hostname) setClaimed(null)
                  }}
                  aria-invalid={Boolean(shownProblem)}
                  aria-describedby="own-domain-help"
                />
                <Button type="submit" className="min-h-11" disabled={!ready || addMutation.isPending}>
                  {addMutation.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />}
                  {addMutation.isPending ? 'Adding…' : 'Add address'}
                </Button>
              </div>
              <p id="own-domain-help" className={`text-xs ${shownProblem ? 'text-destructive' : 'text-muted-foreground'}`}>
                {shownProblem ?? 'Pick a subdomain you are not already using. Your website and email are not affected, and links you have already sent keep working. Next you will get one DNS record to add.'}
              </p>
              {claimed && view.cname_target && (
                <div role="alert" className="space-y-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">
                  <p className="font-medium">{claimed.hostname} has already been claimed by another workspace.</p>
                  <p>
                    If the domain is yours, you can take it back. Create this record where your domain is managed, wait a few minutes, then press Add address again. Only someone who controls the domain can create that record, so it shows the domain is yours.
                  </p>
                  <OwnDomainRecord hostname={claimed.hostname} type="CNAME" value={view.cname_target} tone="amber" onCopy={(value) => void copy(value)} />
                  {claimed.tries > 1 && (
                    <p className="font-medium">Checked at {clock(claimed.at)}: your record is not visible yet. A new record can take a few minutes to spread, and up to an hour at some DNS hosts.</p>
                  )}
                  <p className="text-xs">
                    Tries are limited each day, so give the record a few minutes before pressing Add address again. If it still does not work,{' '}
                    <a className="font-medium underline underline-offset-4" href={support}>contact support</a>. If it is not your domain, pick a different address.
                  </p>
                </div>
              )}
            </form>
          )}

          {view && domains.length === 0 && !view.can_manage && (
            <p className="text-sm text-muted-foreground">Only the workspace owner can add an address.</p>
          )}
        </CardContent>
      </Card>

      <AlertDialog
        open={Boolean(removing)}
        // Not while the request is out: closing then would leave Remove ready
        // to be pressed a second time for an address already going.
        onOpenChange={(open) => { if (!open && !removeMutation.isPending) setRemovingId(null) }}
      >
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
