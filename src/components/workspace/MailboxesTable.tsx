import { useEffect, useMemo, useState } from 'react'
import { CircleAlert, Info, RefreshCw, Search } from 'lucide-react'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { useWorkingClientSelection } from '@/components/workspace/WorkingClientContext'
import { useMailboxActions } from '@/hooks/useMailboxActions'
import { useMailboxList } from '@/hooks/useMailboxList'
import { cannotSend, effectiveStatus, formatRelativeTime, mailboxId } from '@/lib/mailboxView'
import { responseProviderLabel } from '@/lib/outreachProviders'
import type { WorkspaceClient } from '@/services/clients'
import type { WorkspaceMailboxAccount, WorkspaceMailboxesResponse } from '@/services/workspaceCampaigns'
import { MailboxAssignDialog } from './mailboxes/MailboxAssignDialog'
import { MailboxBulkBar } from './mailboxes/MailboxBulkBar'
import { MailboxDrawer } from './mailboxes/MailboxDrawer'
import { MailboxGrid } from './mailboxes/MailboxGrid'
import { MailboxInfoDialog, type MailboxInfoTopic } from './mailboxes/MailboxInfoDialog'
import { MailboxOverviewCards } from './mailboxes/MailboxOverviewCards'
import { MailboxPager } from './mailboxes/MailboxPager'
import { MailboxToolbar } from './mailboxes/MailboxToolbar'
import './mailboxes/mailboxes.css'

/**
 * Every sending mailbox: whether the team can send today, what is blocked,
 * and who each mailbox sends for.
 *
 * Every row is judged by one derived status (lib/mailboxView) and raw provider
 * errors are reduced to a label and a hint (lib/mailboxErrors). The overview
 * and the four view counts describe the whole client scope; search and
 * filters only narrow the list.
 */

interface MailboxesTableProps {
  workspaceId: string
  data?: WorkspaceMailboxesResponse
  loading: boolean
  /** A refetch in flight with data already on screen. */
  refreshing?: boolean
  error: Error | null
  onRetry: () => void
  canManage: boolean
  clients: WorkspaceClient[]
  /** Whether the client list actually loaded: a failed load must not read as "no clients". */
  clientsError: Error | null
  onRetryClients: () => void
}

/** A queue of mailbox ids fixed when the panel opened, so saving a change cannot reshuffle it. */
interface DetailQueue {
  ids: string[]
  index: number
}

/** Re-renders every 30 seconds so "Synced 2 min ago" does not freeze. */
const useNow = () => {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000)
    return () => window.clearInterval(timer)
  }, [])
  return now
}

export const MailboxesTable = ({
  workspaceId,
  data,
  loading,
  refreshing = false,
  error,
  onRetry,
  canManage,
  clients,
  clientsError,
  onRetryClients,
}: MailboxesTableProps) => {
  const now = useNow()
  const { workingClientId, setWorkingClient } = useWorkingClientSelection()
  const allAccounts = useMemo(() => data?.accounts ?? [], [data?.accounts])
  const list = useMailboxList(allAccounts, workingClientId)
  const [detail, setDetail] = useState<DetailQueue | null>(null)
  const [assigning, setAssigning] = useState<string[] | null>(null)
  const [info, setInfo] = useState<MailboxInfoTopic | null>(null)
  const [copyFallback, setCopyFallback] = useState<string[] | null>(null)
  const actions = useMailboxActions(workspaceId, {
    // A mailbox an action succeeded for leaves the selection; one that failed stays ticked.
    onDone: (emails) => list.setMany(emails.map((email) => email.trim().toLowerCase()), false),
    onCopyDenied: setCopyFallback,
    canPause: data?.capabilities?.mailboxPause !== false,
  })

  // Nothing opened for one client carries over to another.
  useEffect(() => {
    setDetail(null)
    setAssigning(null)
  }, [workingClientId])

  const byId = useMemo(() => new Map(allAccounts.map((account) => [mailboxId(account), account])), [allAccounts])
  const providerLabel = responseProviderLabel(data)
  const connected = Boolean(data?.connected)
  const syncing = loading || refreshing
  const syncedAgo = formatRelativeTime(data?.last_synced_at, now)
  const workingClient = clients.find((client) => client.id.toLowerCase() === workingClientId)
  const showList = connected && allAccounts.length > 0
  const limits = [
    data?.capabilities?.mailboxSendHistory === false ? 'daily history' : null,
  ].filter(Boolean)

  const openDetail = (account: WorkspaceMailboxAccount, review = false) => {
    const id = mailboxId(account)
    const queue = review ? list.overview.blockedIds : list.filtered.map(mailboxId)
    const ids = queue.includes(id) ? queue : [id]
    setDetail({ ids, index: ids.indexOf(id) })
  }
  const reviewIssues = () => {
    const first = byId.get(list.overview.blockedIds[0])
    if (first) openDetail(first, true)
  }

  const detailAccount = detail ? byId.get(detail.ids[detail.index]) : undefined
  const nextAccount = detail ? byId.get(detail.ids[detail.index + 1]) : undefined
  const assignTargets = (assigning ?? []).flatMap((id) => byId.get(id) ?? [])

  return (
    <div className="mbx" data-testid="mailboxes-page">
      <div className="mbx-title">
        <div className="mbx-row">
          <h1>Mailboxes</h1>
          {showList && <span className="mbx-total" aria-label={`${list.scoped.length} mailboxes${workingClient ? ` for ${workingClient.name}` : ''}`}>{list.scoped.length.toLocaleString()}</span>}
        </div>
        <div className="mbx-row mbx-sync">
          {data && (
            <button type="button" className="mbx-btn mbx-syncinfo" data-testid="mailbox-sync-status" title={data.last_synced_at ?? undefined} onClick={() => setInfo('sync')}>
              <span className="mbx-tick" data-state={!connected ? 'off' : error ? 'stale' : 'ok'} aria-hidden="true" />
              {providerLabel && <span className="mbx-source">{providerLabel} · </span>}
              <span>
                {syncing ? 'Syncing…' : syncedAgo ? <>{connected ? 'Synced' : 'Last synced'} <span className="mbx-ago">{syncedAgo}</span></> : 'Not synced'}
              </span>
              <Info size={14} strokeWidth={1.75} aria-hidden="true" />
              <span className="sr-only">About the sync and data availability</span>
            </button>
          )}
          <button type="button" className="mbx-btn mbx-outline mbx-refresh" onClick={onRetry} disabled={syncing} aria-busy={syncing} aria-label={syncing ? 'Refreshing mailboxes' : 'Refresh mailboxes'}>
            <RefreshCw size={16} strokeWidth={1.75} aria-hidden="true" /><span>{syncing ? 'Refreshing' : 'Refresh'}</span>
          </button>
        </div>
      </div>

      {error && !loading && (
        <div className="mbx-notice" data-tone="error" role="alert">
          <CircleAlert size={16} strokeWidth={1.75} aria-hidden="true" />
          <div>
            <strong>Mailboxes could not be refreshed.</strong> {error.message}
            {data ? ` Showing the list as last synced${syncedAgo ? ` ${syncedAgo}` : ''}.` : ''}
          </div>
          <button type="button" className="mbx-btn mbx-outline" onClick={onRetry}>Retry</button>
        </div>
      )}
      {clientsError && !loading && (
        <div className="mbx-notice" role="status">
          <CircleAlert size={16} strokeWidth={1.75} aria-hidden="true" />
          <div>Clients could not be loaded, so mailboxes cannot be assigned right now: {clientsError.message}</div>
          <button type="button" className="mbx-btn mbx-outline" onClick={onRetryClients}>Try again</button>
        </div>
      )}
      {showList && data?.analytics_errors?.length ? (
        <div className="mbx-notice" role="status">
          <CircleAlert size={16} strokeWidth={1.75} aria-hidden="true" />
          <div>Account details are current, but some figures could not be refreshed: {data.analytics_errors.join(' ')} Sending and warmup numbers may be incomplete.</div>
        </div>
      ) : null}

      {loading && !data && (
        <div className="mbx-grid" style={{ marginTop: 22 }} role="status" aria-busy="true" aria-label="Loading mailboxes">
          {Array.from({ length: 8 }, (_, index) => (
            <div key={index} style={{ display: 'flex', gap: 16, alignItems: 'center', height: 66, padding: '0 18px', borderTop: index ? '1px solid #ebecef' : undefined }}>
              <span className="mbx-skeleton" style={{ width: 16 }} />
              <span className="mbx-skeleton" style={{ width: '28%' }} />
              <span className="mbx-skeleton" style={{ width: '12%' }} />
              <span className="mbx-skeleton" style={{ width: '8%' }} />
              <span className="mbx-skeleton" style={{ width: '14%', marginLeft: 'auto' }} />
            </div>
          ))}
        </div>
      )}
      {!loading && !data && (
        <div className="mbx-grid mbx-empty" style={{ marginTop: 22 }}>
          <h3>No mailbox list to show</h3>
          <p>{error ? 'Nothing has synced yet. Retry once the problem above is fixed.' : 'The mailboxes for this workspace could not be read.'}</p>
        </div>
      )}
      {data && !connected && (
        <div className="mbx-grid mbx-empty" style={{ marginTop: 22 }}>
          <h3>{data.reason ? `${providerLabel ?? 'Your sending platform'} declined the connected key` : 'No sending platform is connected'}</h3>
          <p>
            {data.reason === 'key_rejected'
              ? `${providerLabel ?? 'Your sending platform'} rejected the saved API key. Reconnect it in Client Campaigns with a current key.`
              : data.reason === 'scope_missing'
                ? 'The saved API key cannot read accounts. Reconnect with a key that has all scopes enabled.'
                : 'The workspace owner connects Instantly, Email Bison or ReachInbox in Client Campaigns. Its sending accounts appear here once it is connected.'}
          </p>
        </div>
      )}
      {data && connected && allAccounts.length === 0 && (
        <div className="mbx-grid mbx-empty" style={{ marginTop: 22 }}>
          <h3>No mailboxes found</h3>
          <p>{providerLabel ? `This ${providerLabel} workspace has no sending accounts.` : 'The connected workspace has no sending accounts.'}</p>
        </div>
      )}

      {showList && (
        <>
          <MailboxOverviewCards
            overview={list.overview}
            timeZone={data?.send_day_timezone}
            scoped={Boolean(workingClientId)}
            onShowCoverage={() => setInfo('coverage')}
            onReviewIssues={reviewIssues}
            onViewSending={() => list.setFilter('sending')}
          />
          <MailboxToolbar list={list} />
          {list.selectedAccounts.length > 0 && (
            <MailboxBulkBar
              selected={list.selectedAccounts}
              canManage={canManage}
              actions={actions}
              onAssign={() => setAssigning(list.selectedAccounts.map(mailboxId))}
              onClear={list.clearSelection}
            />
          )}
          {list.filtered.length > 0 ? (
            <MailboxGrid
              list={list}
              providerLabel={providerLabel}
              canManage={canManage}
              actions={actions}
              onOpen={(account) => openDetail(account)}
              onAssign={(account) => setAssigning([mailboxId(account)])}
            />
          ) : (
            <div className="mbx-grid mbx-empty">
              <Search size={25} strokeWidth={1.75} aria-hidden="true" />
              <h3>No matching mailboxes</h3>
              <p>
                {workingClientId && list.filter === 'unassigned'
                  ? 'Unassigned mailboxes only appear under All clients.'
                  : workingClientId && list.scoped.length === 0
                    ? `${workingClient?.name ?? 'This client'} has no mailboxes assigned yet.`
                    : 'Try a different search, client, or filter.'}
              </p>
              {workingClientId && (list.scoped.length === 0 || list.filter === 'unassigned')
                ? <button type="button" className="mbx-btn mbx-outline" onClick={() => setWorkingClient(null)}>Show all clients</button>
                : <button type="button" className="mbx-btn mbx-outline" onClick={list.clearFilters}>Show all mailboxes</button>}
            </div>
          )}
          <MailboxPager
            total={list.filtered.length}
            page={list.page}
            pageCount={list.pageCount}
            pageSize={list.pageSize}
            onPageChange={list.setPage}
            onPageSizeChange={list.setPageSize}
          />
          <div className="mbx-footnote">
            <Info size={15} strokeWidth={1.75} aria-hidden="true" />
            A dash means no data.
            {limits.length > 0 && providerLabel ? ` Manage ${limits.join(' and ')} in ${providerLabel}.` : ''}
            <button type="button" className="mbx-btn mbx-link" onClick={() => setInfo('sync')}>Learn more</button>
          </div>
          <div className="sr-only" role="status">
            {list.filtered.length.toLocaleString()} {list.filtered.length === 1 ? 'mailbox' : 'mailboxes'} found, page {list.page} of {list.pageCount}
          </div>
        </>
      )}

      {detail && detailAccount && !assigning && (
        <MailboxDrawer
          account={detailAccount}
          position={detail.index}
          count={detail.ids.length}
          nextIsIssue={Boolean(nextAccount && cannotSend(effectiveStatus(nextAccount)))}
          providerLabel={providerLabel}
          canManage={canManage}
          actions={actions}
          onStep={(delta) => setDetail({ ids: detail.ids, index: Math.min(Math.max(detail.index + delta, 0), detail.ids.length - 1) })}
          onEdit={() => setAssigning([mailboxId(detailAccount)])}
          onClose={() => setDetail(null)}
        />
      )}
      {assigning && assignTargets.length > 0 && (
        <MailboxAssignDialog
          accounts={assignTargets}
          clients={clients}
          clientsError={clientsError}
          actions={actions}
          onSaved={(emails) => list.setMany(emails.map((email) => email.trim().toLowerCase()), false)}
          onClose={() => setAssigning(null)}
        />
      )}
      {info && (
        <MailboxInfoDialog
          topic={info}
          overview={list.overview}
          data={data}
          providerLabel={providerLabel}
          syncedAgo={syncedAgo}
          onTopicChange={setInfo}
          onClose={() => setInfo(null)}
        />
      )}
      {copyFallback && (
        <Dialog open onOpenChange={(open) => { if (!open) setCopyFallback(null) }}>
          <DialogContent className="mbx-dialog">
            <div className="mbx-dhead">
              <DialogTitle asChild><h2>Copy email addresses</h2></DialogTitle>
              <DialogDescription className="sr-only">The clipboard is not available, so copy the addresses by hand.</DialogDescription>
            </div>
            <div className="mbx-dbody">
              <p>This browser blocked the clipboard. Select the addresses and press ⌘C or Ctrl+C.</p>
              <textarea className="mbx-copyable" aria-label="Email addresses" readOnly rows={Math.min(8, copyFallback.length + 1)} value={copyFallback.join('\n')} onFocus={(event) => event.target.select()} />
            </div>
            <div className="mbx-dfoot">
              <button type="button" className="mbx-btn mbx-primary" onClick={() => setCopyFallback(null)}>Done</button>
            </div>
          </DialogContent>
        </Dialog>
      )}
    </div>
  )
}
