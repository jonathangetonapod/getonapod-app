import { Fragment } from 'react'
import { Flame, Mail } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { linkifyText } from '@/lib/mailboxErrors'
import {
  MAILBOX_HOST_LABEL,
  cannotSend,
  connectionLabel,
  effectiveStatus,
  healthScore,
  mailboxHost,
  sendDataPoints,
  shownHealth,
  statusLabel,
  warmupState,
  type EffectiveStatus,
} from '@/lib/mailboxView'
import type { WorkspaceMailboxAccount } from '@/services/workspaceCampaigns'

const DOT: Record<EffectiveStatus, string> = {
  error: 'bg-red-500',
  disconnected: 'bg-orange-500',
  paused: 'bg-amber-400',
  warming: 'bg-sky-500',
  healthy: 'bg-emerald-500',
}

const ERROR_CHIP = {
  error: 'border-red-200 bg-red-50 text-red-700 hover:bg-red-50',
  disconnected: 'border-orange-200 bg-orange-50 text-orange-800 hover:bg-orange-50',
}

export const ErrorChip = ({ kind, children }: { kind: 'error' | 'disconnected'; children: string }) => (
  <Badge variant="outline" className={`shrink-0 px-2 py-0 text-[10px] font-semibold ${ERROR_CHIP[kind]}`}>{children}</Badge>
)

export const StatusSummary = ({ account, status }: { account: WorkspaceMailboxAccount; status: EffectiveStatus }) => {
  const blocked = cannotSend(status)
  const score = healthScore(account)
  return (
    <>
      <div className="flex items-center gap-2">
        <span className={`h-2 w-2 shrink-0 rounded-full ${DOT[status]}`} aria-hidden="true" />
        {blocked
          ? <ErrorChip kind={status === 'disconnected' ? 'disconnected' : 'error'}>{statusLabel(account, status)}</ErrorChip>
          : <span className="text-sm font-medium">{statusLabel(account, status)}</span>}
      </div>
      {/* The warmup score says nothing about a mailbox that cannot send,
          so it is greyed rather than replaced with an invented number. */}
      <p className={`mt-1 pl-4 text-xs tabular-nums ${blocked ? 'text-muted-foreground/50' : score !== null && score < 80 ? 'text-amber-700' : 'text-muted-foreground'}`}>
        {score === null
          ? 'No score'
          : <><span className="sr-only">Health </span>{score}%{blocked && <span className="sr-only">, not meaningful while this mailbox cannot send</span>}</>}
      </p>
    </>
  )
}

export const ErrorDetails = ({ raw }: { raw: string }) => (
  <p className="mbx-raw">
    {linkifyText(raw).map((part, index) => (
      <Fragment key={index}>
        {part.href
          ? <a href={part.href} target="_blank" rel="noopener noreferrer">{part.text}</a>
          : part.text}
      </Fragment>
    ))}
  </p>
)

interface CellProps {
  account: WorkspaceMailboxAccount
}

/** The mailbox's host where the platform reports it; a plain envelope where it does not. */
export const ProviderMark = ({ account }: CellProps) => {
  const host = mailboxHost(account)
  return (
    <span className="mbx-provider" aria-hidden="true" title={host ? MAILBOX_HOST_LABEL[host] : undefined}>
      {host === 'google' && (
        <svg viewBox="0 0 24 24"><path d="M2 19V6L12 13 22 6v13" fill="none" stroke="#e94235" strokeWidth="4" strokeLinejoin="round" /><path d="M2 8v12" stroke="#4185f4" strokeWidth="4" /><path d="M22 8v12" stroke="#34a853" strokeWidth="4" /><path d="M0 9V6q0-3 3-1l1 1v6Z" fill="#c5221f" /><path d="M24 9V6q0-3-3-1l-1 1v6Z" fill="#fbbc04" /></svg>
      )}
      {host === 'microsoft' && (
        <svg viewBox="0 0 20 20"><path fill="#f35325" d="M1 1h8.4v8.4H1z" /><path fill="#81bc06" d="M10.6 1H19v8.4h-8.4z" /><path fill="#05a6f0" d="M1 10.6h8.4V19H1z" /><path fill="#ffba08" d="M10.6 10.6H19V19h-8.4z" /></svg>
      )}
      {host !== 'google' && host !== 'microsoft' && <Mail strokeWidth={1.75} />}
    </span>
  )
}

const CHIP_TONE: Record<EffectiveStatus, 'good' | 'bad' | 'hold'> = {
  error: 'bad',
  disconnected: 'bad',
  paused: 'hold',
  warming: 'good',
  healthy: 'good',
}

/** One short status, with the color always paired with words. */
export const ConnectionChip = ({ account }: CellProps) => {
  const status = effectiveStatus(account)
  const label = connectionLabel(account, status)
  return <span className="mbx-stat" data-tone={CHIP_TONE[status]} title={label}><span>{label}</span></span>
}

const SIGNAL_STEPS = [1, 50, 80, 90]

/**
 * A missing score is a dash, never 0%. The bars only draw the number: green
 * from 80 up and amber below, the one band this app has always used.
 */
export const HealthCell = ({ account }: CellProps) => {
  const blocked = cannotSend(effectiveStatus(account))
  const score = shownHealth(account)
  if (score === null) {
    const why = blocked ? 'Health is unavailable while this mailbox cannot send' : 'Health was not reported'
    return <span className="mbx-dash" title={why}><span aria-hidden="true">—</span><span className="sr-only">{why}</span></span>
  }
  return (
    <span className="mbx-score">
      <span className="mbx-signal" aria-hidden="true">
        {SIGNAL_STEPS.map((step, index) => (
          <i key={step} data-on={score >= step ? (score >= 80 ? 'good' : 'low') : undefined} style={{ height: `${5 + index * 3}px` }} />
        ))}
      </span>
      {score}%
    </span>
  )
}

/** Sent today over the configured limit. No reported count is a dash; a reported zero is 0. */
export const SentCell = ({ account }: CellProps) => {
  const known = typeof account.sent_today === 'number'
  const limit = typeof account.daily_limit === 'number' ? account.daily_limit : null
  const title = known
    ? 'Sent today / daily limit'
    : `No send count reported${limit === null ? '' : `. Daily limit ${limit}`}`
  return (
    <span className="mbx-sentnum" title={title}>
      {known ? account.sent_today : <><span aria-hidden="true" className="mbx-dash">—</span><span className="sr-only">No send count reported</span></>}
      <span>/ {limit ?? <><span aria-hidden="true">—</span><span className="sr-only">no limit reported</span></>}</span>
    </span>
  )
}

/** Warmup mail only, never added to outreach sends. Off, not reported and zero each read differently. */
export const WarmupCell = ({ account }: CellProps) => {
  const warmup = warmupState(account)
  const text = warmup.kind === 'off' ? 'Off' : warmup.kind === 'unknown' || warmup.sent === null ? '—' : String(warmup.sent)
  const title = warmup.kind === 'off'
    ? 'Not warming'
    : warmup.kind === 'unknown'
      ? 'Warmup status was not reported'
      : warmup.sent === null
        ? 'Warming, with no count reported'
        : `${warmup.sent} warmup emails sent in the platform's reporting window`
  return (
    <span className="mbx-warmup" data-state={warmup.kind} title={title}>
      <Flame size={16} strokeWidth={1.75} aria-hidden="true" />
      <span aria-hidden={text === '—'}>{text}</span>
      {text === '—' && <span className="sr-only">{title}</span>}
    </span>
  )
}

export const SendHistory = ({ account }: CellProps) => {
  if (sendDataPoints(account) < 2) return null
  const history = account.send_history ?? []
  const peak = Math.max(...history.map((day) => day.sent), 1)
  const total = history.reduce((sum, day) => sum + day.sent, 0)
  return (
    <span
      className="mbx-spark"
      role="img"
      title={history.map((day) => `${day.date}: ${day.sent}`).join('\n')}
      aria-label={`${total} sent over the last ${history.length} days`}
    >
      {history.map((day) => (
        <i key={day.date} data-on={day.sent > 0} style={{ height: `${Math.max((day.sent / peak) * 18, 2)}px` }} />
      ))}
    </span>
  )
}
