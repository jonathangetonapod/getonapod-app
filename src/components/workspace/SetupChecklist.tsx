import { useCallback, useEffect, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowRight, CheckCircle2, Circle, CircleHelp, ListChecks, Loader2, X } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { plural } from '@/lib/plural'
import { platformBillingWorkspaceHref } from '@/lib/workspaceRoutes'
import { getWorkspaceClients } from '@/services/clients'
import {
  getWorkspaceCampaignOverview,
  getWorkspaceMailboxes,
  type WorkspaceInstantlyIntegration,
} from '@/services/workspaceCampaigns'
import { getWorkspaceGmailConnection } from '@/services/workspaceGmail'
import { getWorkspaceMailboxConnection } from '@/services/workspaceMailbox'
import { listWorkspaceOnboarding } from '@/services/workspaceOnboarding'
import { getWorkspaceOwnDomain } from '@/services/workspaceOwnDomain'
import {
  getWorkspaceSubscriptionOverview,
  listWorkspaceStaff,
  type WorkspaceStaffView,
} from '@/services/workspaceStaff'

export interface SetupStep {
  key: string
  label: string
  href: string
  required: boolean
  done: boolean
  /** Its source could not be read, so whether it is done is not known. */
  unknown: boolean
  /** Set aside by the agency; it no longer lists or holds setup open. */
  dismissed: boolean
}

export interface SetupProgress {
  steps: SetupStep[]
  requiredDone: number
  requiredTotal: number
  /** Every required step is verified as done. Dismissal never completes setup. */
  complete: boolean
  /** Required steps whose source could not be read. */
  requiredUnknown: number
  /** Required steps dismissed before they were done. */
  requiredDismissed: number
  /** Nothing has answered yet, so the steps are not known either way. */
  loading: boolean
  /** The Instantly connection, for pages that show its status beside the steps. */
  integration: WorkspaceInstantlyIntegration | null
  dismissStep: (key: string) => void
  restoreDismissedSteps: () => void
}

interface UseSetupProgressOptions {
  workspaceId: string
  baseHref: string
  enabled?: boolean
  /**
   * A staff view the caller already holds. The settings page loads it for its
   * own roster, and reading it twice there would race the page's own request.
   */
  staffView?: WorkspaceStaffView | null
}

/*
 * Every read below swallows its own failure and resolves to null. A step whose
 * source cannot be read is shown as unknown rather than not done (telling an
 * agency to connect Instantly when it already has is wrong in a way they act
 * on), and without a red banner: the checklist is a nudge, and an error on a
 * page that otherwise works would be louder than the thing it reports.
 */
const dismissedStepsKey = (workspaceId: string) => `setup-checklist-dismissed-steps:${workspaceId}`
const optionalKeys = new Set(['client-brand', 'own-domain', 'client-email', 'onboarding', 'team'])
const stepOrder = ['client', 'reply-to', 'billing', 'instantly', 'mailbox', 'client-brand', 'own-domain', 'client-email', 'onboarding', 'team']

const stepHelp: Record<string, string> = {
  client: 'Add the person or company you want to book on podcasts. You can fill in more details later.',
  'reply-to': 'Give clients an email address they can reply to when you share their onboarding and updates.',
  billing: 'Activate a plan or resolve billing to add clients and use workspace features.',
  instantly: 'Connect your agency’s sending platform — Instantly, Email Bison or ReachInbox — when you are ready to prepare outreach.',
  mailbox: 'Assign a sending mailbox to your client so their outreach uses the right email address.',
  'own-domain': 'Until your own address is live, the links in your client emails and your portal address are on getonapod.com. Add a subdomain such as podcasts.youragency.com, create one DNS record, and they switch over.',
  'client-email': 'Client emails come from the Get On A Pod mailbox under your name until you connect your own mailbox: Gmail, or the one from your web host or mail provider. It takes a minute.',
}

function readDismissedSteps(workspaceId: string): string[] {
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(dismissedStepsKey(workspaceId)) ?? '[]')
    return Array.isArray(parsed) ? parsed.filter((key): key is string => typeof key === 'string' && optionalKeys.has(key)) : []
  } catch {
    return []
  }
}

function writeDismissedSteps(workspaceId: string, keys: string[]) {
  try {
    if (keys.length) window.localStorage.setItem(dismissedStepsKey(workspaceId), JSON.stringify(keys))
    else window.localStorage.removeItem(dismissedStepsKey(workspaceId))
  } catch {
    // Private browsing or blocked storage: the steps come back next visit.
  }
}

const quietly = <T,>(read: () => Promise<T>) => async (): Promise<T | null> => {
  try {
    return await read()
  } catch {
    return null
  }
}

// The hook lives beside the card so the settings header and the card count the
// same steps; the two are only ever imported together.
// eslint-disable-next-line react-refresh/only-export-components
export function useSetupProgress({
  workspaceId,
  baseHref,
  enabled = true,
  staffView,
}: UseSetupProgressOptions): SetupProgress {
  const active = enabled && Boolean(workspaceId)
  const [dismissedKeys, setDismissedKeys] = useState(() => readDismissedSteps(workspaceId))
  useEffect(() => {
    setDismissedKeys(readDismissedSteps(workspaceId))
  }, [workspaceId])
  const dismissStep = useCallback((key: string) => {
    if (!optionalKeys.has(key)) return
    setDismissedKeys((current) => {
      const next = current.includes(key) ? current : [...current, key]
      writeDismissedSteps(workspaceId, next)
      return next
    })
  }, [workspaceId])
  const restoreDismissedSteps = useCallback(() => {
    writeDismissedSteps(workspaceId, [])
    setDismissedKeys([])
  }, [workspaceId])

  // Short-lived and refreshed on focus: most steps are finished on another
  // page, and a checklist that still says "not done" on the way back reads as
  // if the work did not take. Mutations that finish a step also invalidate
  // ['setup-checklist', workspaceId] directly.
  const common = { enabled: active, retry: false as const, staleTime: 10_000, refetchOnWindowFocus: true }

  const clientsQuery = useQuery({
    queryKey: ['setup-checklist', workspaceId, 'clients'],
    queryFn: quietly(() => getWorkspaceClients(workspaceId)),
    ...common,
  })
  const campaignsQuery = useQuery({
    queryKey: ['setup-checklist', workspaceId, 'campaigns'],
    queryFn: quietly(() => getWorkspaceCampaignOverview(workspaceId)),
    ...common,
  })
  const mailboxesQuery = useQuery({
    queryKey: ['setup-checklist', workspaceId, 'mailboxes'],
    queryFn: quietly(() => getWorkspaceMailboxes(workspaceId)),
    ...common,
  })
  const staffQuery = useQuery({
    queryKey: ['setup-checklist', workspaceId, 'staff'],
    queryFn: quietly(() => listWorkspaceStaff(workspaceId)),
    ...common,
    enabled: active && staffView === undefined,
  })
  const onboardingQuery = useQuery({
    queryKey: ['setup-checklist', workspaceId, 'onboarding'],
    queryFn: quietly(() => listWorkspaceOnboarding(workspaceId, ['templates'])),
    ...common,
  })
  const billingQuery = useQuery({
    queryKey: ['setup-checklist', workspaceId, 'billing'],
    queryFn: quietly(() => getWorkspaceSubscriptionOverview(workspaceId)),
    ...common,
  })
  // What a client sees that still names the platform: the address their pages
  // are on, and the address their emails come from.
  const domainQuery = useQuery({
    queryKey: ['setup-checklist', workspaceId, 'own-domain'],
    queryFn: quietly(() => getWorkspaceOwnDomain(workspaceId)),
    ...common,
  })
  const gmailQuery = useQuery({
    queryKey: ['setup-checklist', workspaceId, 'client-email'],
    queryFn: quietly(() => getWorkspaceGmailConnection(workspaceId)),
    ...common,
  })

  // The same step, done another way: a mailbox that is not Gmail.
  const ownMailboxQuery = useQuery({
    queryKey: ['setup-checklist', workspaceId, 'client-mailbox'],
    queryFn: quietly(() => getWorkspaceMailboxConnection(workspaceId)),
    ...common,
  })
  const mailbox = ownMailboxQuery.data ?? null
  // Gmail not switched on is no reason to hide the step from an owner who can
  // connect another kind of mailbox.
  const emailStepOffered = !(gmailQuery.data?.available === false && !gmailQuery.data.status)
    || Boolean(mailbox?.status || mailbox?.can_manage)

  const staff = staffView === undefined ? staffQuery.data ?? null : staffView
  const integration = campaignsQuery.data?.integration ?? null
  const members = (staff?.members ?? []).filter((member) => member.status !== 'revoked')
  // null is a failed read (see quietly); undefined is one still pending.
  const staffUnknown = staff === null

  const steps: SetupStep[] = ([
    {
      key: 'client-brand',
      label: 'Name what your clients see',
      href: `${baseHref}/settings#client-branding`,
      required: false,
      done: Boolean(staff?.workspace.client_brand_name?.trim()),
      unknown: staffUnknown,
    },
    {
      // Every client email carries this as its reply-to. Left empty, replies
      // go to the owner's login address, which is rarely the one intended.
      key: 'reply-to',
      label: 'Set the email clients reply to',
      href: `${baseHref}/settings#client-contact-email`,
      required: true,
      done: Boolean(staff?.workspace.client_contact_email?.trim()),
      unknown: staffUnknown,
    },
    {
      key: 'instantly',
      label: 'Connect a sending platform',
      href: `${baseHref}/client-campaigns`,
      required: true,
      done: integration?.connected === true,
      unknown: campaignsQuery.data === null,
    },
    {
      key: 'mailbox',
      label: 'Connect a sending mailbox to a client',
      href: `${baseHref}/mailboxes`,
      required: true,
      done: (mailboxesQuery.data?.accounts ?? []).some((account) => (account.campaigns?.length ?? 0) > 0),
      unknown: mailboxesQuery.data === null,
    },
    {
      key: 'client',
      label: 'Add your first client',
      href: `${baseHref}/clients`,
      required: true,
      done: (clientsQuery.data?.length ?? 0) > 0,
      unknown: clientsQuery.data === null,
    },
    {
      // Done only when it is serving: an address still waiting on its DNS
      // record changes nothing a client sees, and that wait is the step.
      key: 'own-domain',
      // An address that was serving and stopped is not a step never taken.
      label: (domainQuery.data?.domains ?? []).some((domain) => domain.status === 'failed')
        ? 'Fix your own web address: it has stopped working'
        : (domainQuery.data?.domains ?? []).some((domain) => domain.status === 'awaiting_dns' || domain.status === 'provisioning')
          ? 'Finish setting up your own web address'
          : 'Put client pages on your own web address',
      href: `${baseHref}/settings?section=domain#own-domain`,
      required: false,
      done: (domainQuery.data?.domains ?? []).some((domain) => domain.status === 'active' && domain.is_primary),
      unknown: domainQuery.data === null,
    },
    // Not offered until connecting is switched on, so the list never points
    // at something that cannot be done.
    ...(!emailStepOffered ? [] : [{
      key: 'client-email',
      label: gmailQuery.data?.status === 'reconnect_needed'
        ? 'Reconnect Gmail for client emails'
        : mailbox?.status === 'reconnect_needed'
          ? 'Update your mailbox password for client emails'
          : 'Send client emails from your own address',
      href: `${baseHref}/settings?section=email`,
      required: false,
      done: gmailQuery.data?.connected === true || mailbox?.connected === true,
      unknown: gmailQuery.data === null && !mailbox?.connected,
    }]),
    {
      key: 'onboarding',
      label: 'Publish an onboarding template',
      href: `${baseHref}/onboarding`,
      required: false,
      done: (onboardingQuery.data?.templates ?? []).some((template) => template.status === 'published'),
      unknown: onboardingQuery.data === null,
    },
    {
      key: 'billing',
      label: staff?.workspace.is_default ? 'No subscription needed for this workspace' : 'Activate your workspace subscription',
      href: baseHref === '/app' ? `${baseHref}/settings/billing` : platformBillingWorkspaceHref(workspaceId),
      required: true,
      done: staff?.workspace.is_default === true
        || ['active', 'comped'].includes(billingQuery.data?.billing_status ?? '')
        || (billingQuery.data?.billing_status === 'trialing' && Date.parse(billingQuery.data.trial_ends_at ?? '') > Date.now()),
      unknown: staff?.workspace.is_default !== true && billingQuery.data === null,
    },
    {
      key: 'team',
      label: 'Invite your team',
      href: `${baseHref}/settings#workspace-access`,
      required: false,
      done: members.length > 1,
      unknown: staffUnknown,
    },
  ] satisfies Omit<SetupStep, 'dismissed'>[])
    .sort((left, right) => stepOrder.indexOf(left.key) - stepOrder.indexOf(right.key))
    .map((step) => ({ ...step, dismissed: !step.required && dismissedKeys.includes(step.key) }))

  const required = steps.filter((step) => step.required)
  const isDone = (step: SetupStep) => step.done && !step.unknown
  const requiredDone = required.filter(isDone).length
  const requiredDismissed = required.filter((step) => step.dismissed && !isDone(step)).length
  // A dismissed step is not reported as unchecked: the agency has said it does
  // not need the reminder.
  const requiredUnknown = required.filter((step) => step.unknown && !step.dismissed).length
  // Waits for every read, so the card does not appear half-filled and then
  // reshuffle as the rest arrive.
  const loading = active && [
    clientsQuery,
    campaignsQuery,
    mailboxesQuery,
    onboardingQuery,
    billingQuery,
    domainQuery,
    gmailQuery,
    ownMailboxQuery,
    ...(staffView === undefined ? [staffQuery] : []),
  ].some((query) => query.isPending)

  return {
    steps,
    requiredDone,
    requiredTotal: required.length,
    complete: requiredDone === required.length,
    requiredUnknown,
    requiredDismissed,
    loading,
    integration,
    dismissStep,
    restoreDismissedSteps,
  }
}

// Previous versions allowed incomplete setup to be dismissed as complete.
const dismissalKey = (workspaceId: string) => `setup-checklist-dismissed-v2:${workspaceId}`

function readDismissed(workspaceId: string): boolean {
  try {
    return window.localStorage.getItem(dismissalKey(workspaceId)) === '1'
  } catch {
    return false
  }
}

function writeDismissed(workspaceId: string) {
  try {
    window.localStorage.setItem(dismissalKey(workspaceId), '1')
  } catch {
    // Private browsing or blocked storage: the card comes back next visit.
  }
}

interface SetupChecklistProps {
  workspaceId: string
  baseHref: string
  canManage: boolean
  onAddClient?: () => void
  /** Platform review always shows the saved facts, ignoring local dismissals. */
  review?: boolean
  /** Show every step even when only one is left (otherwise it folds to one line). */
  startExpanded?: boolean
  /** Render nothing once every required step is done, instead of a "Setup complete" bar. */
  hideWhenComplete?: boolean
}

export const SetupChecklist = ({ workspaceId, baseHref, canManage, onAddClient, review = false, startExpanded = false, hideWhenComplete = false }: SetupChecklistProps) => {
  const queryClient = useQueryClient()
  const [dismissed, setDismissed] = useState(() => readDismissed(workspaceId))
  // Nearly done, the card is one line so the client list is the first thing
  // on screen (on a phone it used to sit several screens down).
  const [expanded, setExpanded] = useState(startExpanded)
  useEffect(() => {
    setDismissed(readDismissed(workspaceId))
  }, [workspaceId])

  const progress = useSetupProgress({ workspaceId, baseHref, enabled: canManage })

  const visibleSteps = progress.steps.filter((step) => review || !step.dismissed)
  const dismissedCount = progress.steps.length - visibleSteps.length
  // Client creation requires subscription access. During an eligible trial
  // clients come first; a known billing block must be resolved before that.
  const billingStep = progress.steps.find((step) => step.key === 'billing')
  const nextStep = billingStep && !billingStep.done && !billingStep.unknown
    ? billingStep
    : progress.steps.find((step) => step.required && (!step.done || step.unknown))
  const clientDone = progress.steps.some((step) => step.key === 'client' && step.done && !step.unknown)

  if (!canManage || (!review && dismissed && progress.complete)) return null
  if (hideWhenComplete && !review && !progress.loading && progress.complete) return null
  if (progress.loading) return <div role="status" className="flex items-center gap-2 rounded-lg border p-5 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />Checking workspace setup…</div>

  const dismiss = () => {
    writeDismissed(workspaceId)
    setDismissed(true)
  }

  const remaining = progress.requiredTotal - progress.requiredDone
  if (!review && !expanded && remaining <= 1 && (progress.complete || (nextStep && !nextStep.unknown))) {
    return (
      <div data-testid="setup-checklist" data-compact="true" className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border bg-card px-4 py-2.5 text-sm">
        {progress.complete
          ? <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
          : <ListChecks className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />}
        <span className="font-medium">{progress.complete ? 'Setup complete' : `Setup ${progress.requiredDone} of ${progress.requiredTotal} done`}</span>
        {!progress.complete && nextStep && <span className="min-w-0 text-muted-foreground">Next: {nextStep.label}</span>}
        <span className="ml-auto flex items-center gap-1">
          {!progress.complete && nextStep && (nextStep.key === 'client' && onAddClient
            ? <Button type="button" size="sm" className="h-8" onClick={onAddClient}>Add your first client</Button>
            : <Button asChild size="sm" className="h-8"><Link to={nextStep.href}>Continue setup</Link></Button>)}
          <Button type="button" size="sm" variant="ghost" className="h-8" onClick={() => setExpanded(true)}>Show all steps</Button>
          {progress.complete && <Button type="button" size="sm" variant="ghost" className="h-8" onClick={dismiss}>Dismiss</Button>}
        </span>
      </div>
    )
  }

  const renderStep = (step: SetupStep) => (
    <li
      key={step.key}
      data-step={step.key}
      data-done={step.unknown ? 'unknown' : step.done ? 'true' : 'false'}
      className="flex items-center gap-2 py-2.5 sm:gap-3"
    >
      {step.unknown
        ? <CircleHelp className="h-5 w-5 shrink-0 text-muted-foreground/60" aria-hidden="true" />
        : step.done
          ? <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" aria-hidden="true" />
          : <Circle className="h-5 w-5 shrink-0 text-muted-foreground/60" aria-hidden="true" />}
      <span className="sr-only">{step.unknown ? 'Could not check:' : step.done ? 'Done:' : 'Not done:'}</span>
      <span className={step.done && !step.unknown ? 'min-w-0 flex-1 text-sm text-muted-foreground line-through' : 'min-w-0 flex-1 text-sm font-medium'}>
        {step.label}
        {step.unknown && <span className="ml-2 text-xs font-normal text-muted-foreground">Could not be checked right now</span>}
      </span>
      <Badge variant={step.required ? 'outline' : 'secondary'} className="hidden shrink-0 rounded-full font-normal sm:inline-flex">
        {step.required ? 'Required' : 'Optional'}
      </Badge>
      <Link
        to={step.href}
        className="shrink-0 text-sm font-medium text-primary underline-offset-4 hover:underline"
        aria-label={`Open ${step.label}`}
      >
        Open
      </Link>
      {!step.required && !review && <Button
        type="button"
        size="icon"
        variant="ghost"
        className="h-8 w-8 shrink-0 text-muted-foreground"
        onClick={() => progress.dismissStep(step.key)}
        aria-label={`Dismiss ${step.label}`}
        title="Dismiss this step"
      >
        <X className="h-4 w-4" aria-hidden="true" />
      </Button>}
    </li>
  )

  return (
    <Card data-testid="setup-checklist" className="border-border/70 shadow-sm">
      <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <CardTitle className="flex items-center gap-2 text-lg">
            {progress.complete
              ? <CheckCircle2 className="h-5 w-5 text-emerald-600" aria-hidden="true" />
              : <ListChecks className="h-5 w-5" aria-hidden="true" />}
            {progress.complete ? 'Setup complete' : 'Set up your workspace'}
          </CardTitle>
          <CardDescription>
            {progress.complete
              ? 'Every required step is done. You can continue working with your clients.'
              : 'Start with your first client, then prepare your workspace for outreach. Your progress saves as you go.'}
          </CardDescription>
        </div>
        <div className="flex shrink-0 items-center gap-3">
          <p className="text-sm text-muted-foreground">
            {progress.requiredDone} of {progress.requiredTotal} required steps done
            {progress.requiredDismissed > 0 && `, ${progress.requiredDismissed} dismissed`}
            {progress.requiredUnknown > 0 && ` (${progress.requiredUnknown} could not be checked)`}
          </p>
          {progress.complete && !review && (
            <Button type="button" size="sm" variant="outline" onClick={dismiss}>Dismiss</Button>
          )}
        </div>
      </CardHeader>
      <CardContent className="space-y-5">
        {nextStep && (
          <div className="rounded-lg border border-primary/20 bg-primary/5 p-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{review ? 'Next step for this agency' : 'Your next step'}</p>
            <p className="mt-1 text-lg font-semibold">{nextStep.unknown ? 'Check setup progress' : `Next: ${nextStep.label}`}</p>
            <p className="mt-1 max-w-xl text-sm text-muted-foreground">{nextStep.unknown ? 'We could not confirm this step. Check again before repeating work you have already done.' : stepHelp[nextStep.key]}</p>
            {nextStep.unknown ? (
              <Button className="mt-3" variant="outline" onClick={() => void queryClient.invalidateQueries({ queryKey: ['setup-checklist', workspaceId] })}>Check again</Button>
            ) : nextStep.key === 'client' && onAddClient ? (
              <Button className="mt-3" onClick={onAddClient}>Add your first client<ArrowRight className="ml-2 h-4 w-4" /></Button>
            ) : (
              <Button className="mt-3" asChild><Link to={nextStep.href}>{review ? 'Open this step' : 'Continue setup'}<ArrowRight className="ml-2 h-4 w-4" /></Link></Button>
            )}
          </div>
        )}
        {clientDone && !review && (
          <p className="text-sm text-muted-foreground">Your first client is in place. <Link className="font-medium text-primary underline underline-offset-4" to={`${baseHref}/podcast-finder`}>Find podcasts for your client</Link> while you prepare outreach.</p>
        )}
        <ol aria-label="Required setup steps" className="divide-y divide-border/70">
          {visibleSteps.filter((step) => step.required).map(renderStep)}
        </ol>
        <details className="rounded-lg border px-4 py-3">
          <summary className="cursor-pointer text-sm font-medium">Optional: branding, your own web address, client intake and team</summary>
          <p className="mt-2 text-sm text-muted-foreground">Personalize these whenever you are ready.</p>
          <ul className="mt-2 divide-y divide-border/70">
            {visibleSteps.filter((step) => !step.required).map(renderStep)}
          </ul>
        </details>
        {dismissedCount > 0 && (
          <Button
            type="button"
            size="sm"
            variant="link"
            className="mt-2 h-auto px-0 text-muted-foreground"
            onClick={progress.restoreDismissedSteps}
          >
            Show {plural(dismissedCount, 'dismissed step')}
          </Button>
        )}
      </CardContent>
    </Card>
  )
}

export default SetupChecklist
