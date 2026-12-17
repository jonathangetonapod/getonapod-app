import { useEffect, useMemo, useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertCircle, Archive, CalendarPlus, CheckCircle2, ClipboardCheck, Copy, ExternalLink, Loader2, Mail, MessageSquareWarning, MoreHorizontal, RefreshCw } from 'lucide-react'
import { toast } from 'sonner'
import IntakeAnswersPanel from '@/components/onboarding/IntakeAnswersPanel'
import IntakeReminderDialog from '@/components/onboarding/IntakeReminderDialog'
import { ArchivedIntakes, IntakeActivityCard } from '@/components/onboarding/IntakeSidePanels'
import type { IntakeRowAction } from '@/components/onboarding/IntakeTable'
import { intakeStatusMeta } from '@/components/onboarding/intakeStatusMeta'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import {
  archivedIntakes,
  completedSections,
  formatIntakeDate,
  intakeActionAvailability,
  orderCurrentIntakes,
  pinnedSectionCount,
  reminderDraft,
} from '@/lib/clientIntake'
import { CHASE_AFTER_DAYS, intakeStatus, intakeStatusLabels, type IntakeStatus } from '@/lib/intakeStatus'
import {
  approveOnboardingAnswers,
  getWorkspaceOnboardingDetail,
  type OnboardingInstanceSummary,
  type OnboardingTemplate,
} from '@/services/workspaceOnboarding'

interface Props {
  workspaceId: string
  /** The page's onboarding query key; detail reads share its cache. */
  queryKey: readonly unknown[]
  clientId: string
  clientName: string
  agencyName: string
  /** This client's intakes, archived included. */
  instances: OnboardingInstanceSummary[]
  templates: OnboardingTemplate[]
  now: number
  canManage: boolean
  /** A published form exists, so New intake has something to send. */
  canStartIntake: boolean
  emailConfigured: boolean
  busy: boolean
  pendingEmailIds: Set<string>
  /** ?instance= from the address, preferred when it is a current intake. */
  preferredInstanceId: string | null
  onNewIntake: () => void
  onOpenTemplates: () => void
  onAction: (action: IntakeRowAction, instance: OnboardingInstanceSummary) => void
  onRefresh: () => Promise<void>
}

function message(instance: OnboardingInstanceSummary, status: IntakeStatus, total: number | null): string {
  const who = instance.recipient_name || instance.client_name
  if (status === 'approved') return instance.approved_at ? `Approved on ${formatIntakeDate(instance.approved_at)}. These answers are ready for outreach.` : 'Approved. These answers are ready for outreach.'
  if (status === 'review') return `${who} submitted ${total === null ? 'the form' : `all ${total} sections`}${instance.submitted_at ? ` on ${formatIntakeDate(instance.submitted_at)}` : ''}. Your team’s review is next.`
  if (status === 'expired') {
    return instance.status === 'revoked' || instance.revoked_at
      ? `The link was revoked before ${who} submitted the form. The record is kept.`
      : `The link expired${instance.capability_expires_at ? ` on ${formatIntakeDate(instance.capability_expires_at)}` : ''} before ${who} submitted the form. The record is kept.`
  }
  if (instance.status === 'changes_requested') return `Changes were requested${instance.changes_requested_at ? ` on ${formatIntakeDate(instance.changes_requested_at)}` : ''}. Waiting for ${who} to resubmit.`
  if (status === 'chasing') {
    if (!instance.viewed_at && (instance.delivery?.status === 'failed' || instance.delivery?.status === 'skipped')) return `The invitation email did not reach ${who}. Follow up with the link directly.`
    return `No activity from ${who} for ${CHASE_AFTER_DAYS} days or more.`
  }
  return instance.started_at ? `${who} is still completing the form.` : `${who} has not started the form yet.`
}

const ClientIntakeView = (props: Props) => {
  const { workspaceId, queryKey, clientId, clientName, instances, templates, now, canManage, canStartIntake, emailConfigured, busy, pendingEmailIds, onAction } = props
  const queryClient = useQueryClient()
  const current = useMemo(() => orderCurrentIntakes(instances, now), [instances, now])
  const archived = useMemo(() => archivedIntakes(instances), [instances])
  const [selectedId, setSelectedId] = useState<string | null>(() => (
    props.preferredInstanceId && current.some((instance) => instance.id === props.preferredInstanceId) ? props.preferredInstanceId : null
  ))
  const intake = current.find((instance) => instance.id === selectedId) ?? current[0] ?? null
  const status = intake ? intakeStatus(intake, now) : null

  const detailKey = [...queryKey, 'detail', intake?.id ?? 'none']
  const detailQuery = useQuery({
    queryKey: detailKey,
    queryFn: () => getWorkspaceOnboardingDetail(workspaceId, intake?.id ?? ''),
    enabled: Boolean(intake),
    retry: false,
  })
  // Never show a detail that is not this client's selected intake.
  const detail = detailQuery.data && intake && detailQuery.data.id === intake.id && detailQuery.data.client_id === clientId ? detailQuery.data : null
  // The 30-second list poll is what notices a submission; refresh the answers with it.
  // Compared with the list's own earlier value, never with the detail's, so
  // two serializations of one timestamp cannot loop.
  const refetchDetail = detailQuery.refetch
  const intakeStamp = intake ? `${intake.id}|${intake.status}|${intake.updated_at}` : null
  const lastStampRef = useRef(intakeStamp)
  useEffect(() => {
    const previous = lastStampRef.current
    lastStampRef.current = intakeStamp
    if (previous && intakeStamp && previous !== intakeStamp && previous.split('|')[0] === intakeStamp.split('|')[0]) void refetchDetail()
  }, [intakeStamp, refetchDetail])

  const total = intake ? pinnedSectionCount(intake, templates, detail ? detail.definition.sections.length : null) : null
  const done = intake ? completedSections(intake, total) : 0
  const showingSubmission = Boolean(intake && ['submitted', 'approved'].includes(intake.status))

  const [openSections, setOpenSections] = useState<Set<string>>(() => new Set())
  const [expandRequested, setExpandRequested] = useState(false)
  // Approval is offered once the answers have been opened, never before.
  const [answersOpened, setAnswersOpened] = useState(false)
  const changeOpenSections = (next: Set<string>) => {
    if (next.size > 0) setAnswersOpened(true)
    setOpenSections(next)
  }
  const [reminderOpen, setReminderOpen] = useState(false)
  const [approveError, setApproveError] = useState<string | null>(null)
  const headingRef = useRef<HTMLHeadingElement>(null)
  const primaryRef = useRef<HTMLButtonElement>(null)

  // Choosing another current intake starts its view fresh.
  const intakeId = intake?.id ?? null
  useEffect(() => {
    setOpenSections(new Set())
    setExpandRequested(false)
    setAnswersOpened(false)
    setApproveError(null)
    setReminderOpen(false)
  }, [intakeId])

  useEffect(() => {
    if (!expandRequested || !detail) return
    setOpenSections(new Set(detail.definition.sections.map((section) => section.id)))
    setExpandRequested(false)
  }, [detail, expandRequested])

  const focusAnswers = () => {
    if (showingSubmission) {
      setAnswersOpened(true)
      if (detail) setOpenSections(new Set(detail.definition.sections.map((section) => section.id)))
      else setExpandRequested(true)
    }
    window.requestAnimationFrame(() => {
      headingRef.current?.focus({ preventScroll: true })
      headingRef.current?.scrollIntoView?.({ block: 'start', behavior: 'smooth' })
    })
  }

  const approveMutation = useMutation({
    mutationFn: (instanceId: string) => approveOnboardingAnswers(workspaceId, instanceId),
    onSuccess: async () => {
      setApproveError(null)
      await props.onRefresh()
      toast.success(`${clientName}’s intake approved.`)
      window.requestAnimationFrame(() => primaryRef.current?.focus())
    },
    onError: (error) => {
      const text = error instanceof Error ? error.message : 'Unable to approve the intake.'
      setApproveError(text)
      toast.error(text)
    },
  })

  const availability = intake && status ? intakeActionAvailability(intake, status, now, pendingEmailIds.has(intake.id)) : null
  const canReplace = canManage && canStartIntake

  const primary = (() => {
    if (!intake || !status) return null
    if (status === 'approved') return { label: 'View submitted answers', run: focusAnswers }
    if (status === 'review') return { label: 'Review answers', run: focusAnswers }
    if (status === 'chasing') return { label: 'Prepare reminder', run: () => setReminderOpen(true) }
    if (status === 'expired' && canReplace) return { label: 'Prepare replacement intake', run: props.onNewIntake }
    return { label: 'View section progress', run: focusAnswers }
  })()

  const meta = status ? intakeStatusMeta[status] : null
  const segments = total !== null ? Array.from({ length: total }, (_, index) => index < done) : []
  const progressText = total !== null
    ? `${done} of ${total} section${total === 1 ? '' : 's'} complete`
    : intake?.started_at ? `On section ${done + 1}` : 'Not started'

  const approveFooter = intake && intake.status === 'submitted' && canManage && !answersOpened ? (
    <p className="mt-5 border-t pt-4 text-sm text-muted-foreground">Open the answers to review them. Approval is offered after the last section.</p>
  ) : intake && intake.status === 'submitted' && canManage ? (
    <div className="mt-5 space-y-3 border-t pt-5">
      {approveError && (
        <p className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm" role="alert">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" aria-hidden="true" />
          <span>Approval did not go through. {/[.!?]$/u.test(approveError.trim()) ? approveError.trim() : `${approveError.trim()}.`} The intake is still awaiting review. Try again.</span>
        </p>
      )}
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button type="button" variant="outline" disabled={approveMutation.isPending} onClick={() => onAction('review', intake)}>
          <MessageSquareWarning className="mr-2 h-4 w-4" aria-hidden="true" />Request changes
        </Button>
        <Button type="button" disabled={approveMutation.isPending || !detail} onClick={() => approveMutation.mutate(intake.id)}>
          {approveMutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" /> : <CheckCircle2 className="mr-2 h-4 w-4" aria-hidden="true" />}
          {approveMutation.isPending ? 'Approving…' : 'Approve intake'}
        </Button>
      </div>
    </div>
  ) : null

  return (
    <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(240px,320px)]">
      <div className="min-w-0 space-y-5">
        {current.length > 1 && (
          <div role="group" aria-label={`Current intakes (${current.length})`} className="space-y-2">
            <p className="text-sm font-medium text-muted-foreground">Current intakes ({current.length}) · choose one to view</p>
            <div className="flex flex-wrap gap-2">
              {current.map((candidate) => {
                const selected = candidate.id === intake?.id
                return (
                  <Button key={candidate.id} type="button" size="sm" variant={selected ? 'default' : 'outline'} aria-pressed={selected} onClick={() => setSelectedId(candidate.id)}>
                    {candidate.template_name} v{candidate.template_version} · {intakeStatusLabels[intakeStatus(candidate, now)]}
                  </Button>
                )
              })}
            </div>
          </div>
        )}

        {intake && status && meta && primary ? (
          <section aria-labelledby="current-intake-title" className="rounded-2xl border border-primary/20 bg-primary/[0.06] p-5 sm:p-6">
            <div className="flex items-start justify-between gap-3">
              <p className="text-sm font-medium text-muted-foreground">Current intake</p>
              <div className="flex items-center gap-1">
                <Badge variant="outline" className={`whitespace-nowrap ${meta.pill}`}>{intakeStatusLabels[status]}</Badge>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button type="button" size="icon" variant="ghost" className="h-8 w-8" aria-label="More intake actions"><MoreHorizontal className="h-4 w-4" /></Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem onClick={() => onAction('review', intake)}><ClipboardCheck className="mr-2 h-4 w-4" />{canManage ? 'Open reviewer and sharing' : 'Open reviewer'}</DropdownMenuItem>
                    {canManage && availability?.linkLive && <DropdownMenuItem disabled={busy} onClick={() => onAction('copy', intake)}><Copy className="mr-2 h-4 w-4" />Copy private link</DropdownMenuItem>}
                    {canManage && availability?.linkLive && <DropdownMenuItem disabled={busy} onClick={() => onAction('preview', intake)}><ExternalLink className="mr-2 h-4 w-4" />Fill in the form for them</DropdownMenuItem>}
                    {canManage && availability?.canRemind && status !== 'chasing' && <DropdownMenuItem disabled={busy} onClick={() => setReminderOpen(true)}><Mail className="mr-2 h-4 w-4" />Prepare reminder</DropdownMenuItem>}
                    {canManage && availability?.deliveryUnconfirmed && <DropdownMenuItem disabled={busy} onClick={() => onAction('check_delivery', intake)}><RefreshCw className="mr-2 h-4 w-4" />Check delivery</DropdownMenuItem>}
                    {canManage && availability?.canExtend && <DropdownMenuItem disabled={busy} onClick={() => onAction('extend', intake)}><CalendarPlus className="mr-2 h-4 w-4" />Extend link 14 days</DropdownMenuItem>}
                    {canManage && availability?.live && <DropdownMenuItem disabled={busy} onClick={() => onAction('rotate', intake)}><RefreshCw className="mr-2 h-4 w-4" />Rotate secure link</DropdownMenuItem>}
                    {canManage && availability?.live && <DropdownMenuItem className="text-destructive" onClick={() => onAction('revoke', intake)}>Revoke link</DropdownMenuItem>}
                    {canManage && <DropdownMenuSeparator />}
                    {canManage && <DropdownMenuItem onClick={() => onAction('archive', intake)}><Archive className="mr-2 h-4 w-4" />Archive</DropdownMenuItem>}
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            </div>
            <h2 id="current-intake-title" className="mt-4 text-2xl font-semibold tracking-tight sm:text-[1.7rem]">
              {intake.template_name} <span className="font-normal text-muted-foreground">v{intake.template_version}</span>
            </h2>
            <p className="mt-2 text-muted-foreground">{message(intake, status, total)}</p>
            <div className="mt-4 flex flex-wrap items-center gap-3 text-sm">
              {segments.length > 0 && (
                <span className="flex gap-1" aria-hidden="true">
                  {segments.map((filled, index) => <i key={index} className={`inline-block h-1.5 w-4 rounded-full ${filled ? 'bg-primary' : 'bg-muted-foreground/25'}`} />)}
                </span>
              )}
              <span>{progressText}</span>
            </div>
            <Button ref={primaryRef} type="button" className="mt-5 w-full sm:w-auto" onClick={primary.run}>{primary.label}</Button>
          </section>
        ) : (
          <Card>
            <CardContent className="space-y-3 p-5 sm:p-6">
              <h2 className="text-lg font-semibold tracking-tight">No current intake</h2>
              <p className="text-sm text-muted-foreground">
                {archived.length > 0
                  ? `${clientName}’s earlier intakes are archived below. Send a new one to collect fresh answers.`
                  : canManage ? `Send ${clientName} the intake form to collect their details.` : `No intake for ${clientName} has been shared with you.`}
              </p>
              {canReplace && <Button type="button" onClick={props.onNewIntake}>New intake</Button>}
              {canManage && !canStartIntake && <Button type="button" variant="outline" onClick={props.onOpenTemplates}>Publish a form template first</Button>}
            </CardContent>
          </Card>
        )}

        {intake && status && (
          <IntakeAnswersPanel
            showingSubmission={showingSubmission}
            detail={detail}
            loading={detailQuery.isLoading}
            error={detailQuery.isError ? (detailQuery.error instanceof Error ? detailQuery.error.message : 'Unable to load the answers.') : null}
            onRetry={() => void detailQuery.refetch()}
            completed={done}
            started={Boolean(intake.started_at)}
            openSections={openSections}
            onOpenSectionsChange={changeOpenSections}
            headingRef={headingRef}
            footer={approveFooter}
            onOpenDraft={() => onAction('review', intake)}
          />
        )}
      </div>

      <aside className="min-w-0 space-y-5" aria-label="Intake activity and history">
        {intake && <IntakeActivityCard instance={intake} now={now} />}
        <ArchivedIntakes instances={archived} canManage={canManage} onView={(instance) => onAction('review', instance)} onPurge={(instance) => onAction('purge', instance)} />
      </aside>

      {intake && (
        <IntakeReminderDialog
          open={reminderOpen}
          onOpenChange={setReminderOpen}
          recipientName={intake.recipient_name}
          recipientEmail={intake.recipient_email}
          draft={reminderDraft(intake, done, total, props.agencyName)}
          sendUnavailableReason={!canManage
            ? 'Only owners and admins can email reminders. Copy the message and send it yourself.'
            : !emailConfigured
              ? 'Email sending is not set up on this platform. Copy the message and the link instead.'
              : availability?.deliveryUnconfirmed
                ? 'The last email’s delivery is unconfirmed. Use Check delivery before sending another message.'
                : !availability?.canRemind
                  ? 'This link cannot be emailed again. Extend or replace it first.'
                  : null}
          sending={busy}
          onSend={() => { onAction('remind', intake); setReminderOpen(false) }}
          onCopyLink={canManage && availability?.linkLive ? () => onAction('copy', intake) : null}
        />
      )}
    </div>
  )
}

export default ClientIntakeView
