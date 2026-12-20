import { useEffect, useState } from 'react'
import { Check, Copy, Pencil, Plus, TriangleAlert } from 'lucide-react'
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet'
import { ClientMark } from '@/components/workspace/clients/ClientMark'
import {
  cannotSend,
  effectiveStatus,
  mailboxError,
  mailboxSubtitle,
  shownHealth,
  statusLabel,
  warmupState,
} from '@/lib/mailboxView'
import type { WorkspaceMailboxAccount } from '@/services/workspaceCampaigns'
import { ConnectionChip, ErrorDetails, HealthCell, ProviderMark, SendHistory, WarmupCell } from './MailboxCells'
import type { MailboxActions } from './MailboxMenus'

interface MailboxDrawerProps {
  account: WorkspaceMailboxAccount
  /** Where this mailbox sits in the queue being stepped through, from 0. */
  position: number
  count: number
  /** The next mailbox in the queue also cannot send. */
  nextIsIssue: boolean
  providerLabel: string | null
  canManage: boolean
  actions: MailboxActions
  onStep: (delta: number) => void
  onEdit: () => void
  onClose: () => void
}

/** A client once, with the campaign the mailbox sends for them when it has a name. */
function assignedClients(account: WorkspaceMailboxAccount): Array<{ id: string; name: string; campaign: string }> {
  const seen = new Map<string, { id: string; name: string; campaign: string }>()
  for (const link of account.campaigns ?? []) {
    if (!seen.has(link.client_id)) {
      seen.set(link.client_id, { id: link.client_id, name: link.client_name || 'Unknown client', campaign: link.campaign_status })
    }
  }
  return [...seen.values()]
}

/**
 * One mailbox in full, beside the list it was opened from. The list keeps its
 * search, filters, page and scroll position underneath; Previous and Next walk
 * the queue the panel was opened with, so reviewing issues never means closing it.
 */
export const MailboxDrawer = ({
  account,
  position,
  count,
  nextIsIssue,
  providerLabel,
  canManage,
  actions,
  onStep,
  onEdit,
  onClose,
}: MailboxDrawerProps) => {
  const [copied, setCopied] = useState(false)
  useEffect(() => setCopied(false), [account.email])

  const platform = providerLabel ?? 'your sending platform'
  const status = effectiveStatus(account)
  const blocked = cannotSend(status)
  const error = mailboxError(account)
  const clients = assignedClients(account)
  const warmup = warmupState(account)
  const last = position + 1 >= count
  const sentKnown = typeof account.sent_today === 'number'

  const copy = async () => {
    if (!(await actions.copyEmails([account.email]))) return
    setCopied(true)
    window.setTimeout(() => setCopied(false), 1400)
  }

  return (
    <Sheet open onOpenChange={(open) => { if (!open) onClose() }}>
      <SheetContent side="right" className="mbx-panel" data-testid="mailbox-details">
        <div className="mbx-dhead">
          <SheetTitle asChild><h2>{blocked ? 'Sending issue' : 'Mailbox details'}</h2></SheetTitle>
          <SheetDescription className="sr-only">{account.email}: connection, sending, warmup and clients.</SheetDescription>
        </div>
        <div className="mbx-dbody">
          <div className="mbx-identity">
            <ProviderMark account={account} />
            <div>
              <h3>{account.email}</h3>
              <small>{mailboxSubtitle(account, providerLabel)}</small>
            </div>
            <button type="button" className="mbx-btn mbx-icon" aria-label={`Copy ${account.email}`} title="Copy email" onClick={() => void copy()}>
              {copied ? <Check size={17} strokeWidth={1.75} aria-hidden="true" /> : <Copy size={17} strokeWidth={1.75} aria-hidden="true" />}
            </button>
            <span className="sr-only" role="status">{copied ? 'Copied' : ''}</span>
          </div>

          {blocked && error && (
            <div className="mbx-box" data-tone="error">
              <h3><TriangleAlert size={17} strokeWidth={1.75} aria-hidden="true" />{status === 'disconnected' ? 'Mailbox disconnected' : error.label}</h3>
              <p>{error.hint}</p>
              <p>
                {status === 'disconnected'
                  ? `Reconnect this address in ${platform}, then refresh Mailboxes to check that it can send.`
                  : `Fix this in ${platform}, then refresh Mailboxes to check that it can send.`}
                {' '}It stays listed as an issue until a refresh shows it sending again.
              </p>
              {error.raw && error.raw.trim() !== String(error.hint ?? '').trim() && <ErrorDetails raw={error.raw} />}
            </div>
          )}
          {status === 'paused' && (
            <div className="mbx-box" data-tone="warn">
              <h3>{statusLabel(account, status)}</h3>
              <p>
                This mailbox is not sending.{' '}
                {account.status === 2 && actions.canPause && canManage
                  ? 'Resume it from its row menu.'
                  : `Manage it in ${platform}.`}
              </p>
            </div>
          )}
          {account.has_signature === false && (
            <div className="mbx-box" data-tone="warn">
              <h3>No signature</h3>
              <p>Outreach from this mailbox ends without a name. Add a signature in {platform}.</p>
            </div>
          )}

          <div>
            <h3>Sending details</h3>
            <dl className="mbx-dl">
              <div><dt>Connection</dt><dd><ConnectionChip account={account} /></dd></div>
              <div>
                <dt>Health</dt>
                <dd>{shownHealth(account) === null ? (blocked ? 'Unavailable while it cannot send' : 'No data') : <HealthCell account={account} />}</dd>
              </div>
              <div>
                <dt>Sent today</dt>
                <dd>{sentKnown ? account.sent_today : 'No data'}</dd>
              </div>
              <div>
                <dt>Daily limit</dt>
                <dd>{typeof account.daily_limit === 'number' ? account.daily_limit : 'Not reported'}</dd>
              </div>
              {(account.send_history?.length ?? 0) > 1 && (
                <div><dt>Last {account.send_history!.length} days</dt><dd><SendHistory account={account} /></dd></div>
              )}
              <div>
                <dt>Warmup</dt>
                <dd>
                  {warmup.kind === 'on' && warmup.sent !== null
                    ? <><WarmupCell account={account} />sent{account.warmup_limit ? ` · target ${account.warmup_limit}/day` : ''}</>
                    : warmup.kind === 'on'
                      ? `Warming, no count reported${account.warmup_limit ? ` · target ${account.warmup_limit}/day` : ''}`
                      : warmup.kind === 'off' ? 'Off' : 'Not reported'}
                </dd>
              </div>
            </dl>
          </div>

          <div className="mbx-assignments">
            <div className="mbx-spread">
              <h3>Sends for</h3>
              {canManage && (
                <button type="button" className="mbx-btn mbx-link" onClick={onEdit}>
                  {clients.length
                    ? <><Pencil size={15} strokeWidth={1.75} aria-hidden="true" />Edit clients</>
                    : <><Plus size={15} strokeWidth={1.75} aria-hidden="true" />Assign client</>}
                </button>
              )}
            </div>
            {clients.map((client) => (
              <div key={client.id} className="mbx-clientrow">
                <ClientMark name={client.name} />
                <span className="mbx-crop">{client.name}</span>
                {client.campaign && <small>Campaign {client.campaign}</small>}
              </div>
            ))}
            {clients.length === 0 && <small>No client assigned</small>}
            {blocked && <small>Assigning a client won’t reconnect this mailbox.</small>}
          </div>
        </div>
        <div className="mbx-dfoot">
          <span className="mbx-tiny" aria-live="polite">{position + 1} of {count}</span>
          <div className="mbx-row">
            <button type="button" className="mbx-btn mbx-outline" disabled={position === 0} onClick={() => onStep(-1)}>Previous</button>
            {last
              ? <button type="button" className="mbx-btn mbx-primary" onClick={onClose}>Done</button>
              : <button type="button" className="mbx-btn mbx-primary" onClick={() => onStep(1)}>{blocked && nextIsIssue ? 'Next issue' : 'Next mailbox'}</button>}
          </div>
        </div>
      </SheetContent>
    </Sheet>
  )
}
