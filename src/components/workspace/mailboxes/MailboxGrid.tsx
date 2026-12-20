import { useEffect, useRef, type MouseEvent } from 'react'
import { ArrowDown, ArrowUp, ChevronDown, ChevronRight, Loader2, Plus } from 'lucide-react'
import { ClientMark } from '@/components/workspace/clients/ClientMark'
import type { MailboxListState } from '@/hooks/useMailboxList'
import {
  MAILBOX_SORT_LABEL,
  clientNames,
  mailboxId,
  mailboxSubtitle,
  type MailboxSortKey,
} from '@/lib/mailboxView'
import type { WorkspaceMailboxAccount } from '@/services/workspaceCampaigns'
import { ConnectionChip, HealthCell, ProviderMark, SentCell, WarmupCell } from './MailboxCells'
import { MailboxActionsMenu, type MailboxActions } from './MailboxMenus'

const COLUMNS: MailboxSortKey[] = ['email', 'status', 'health', 'sent', 'warmup', 'client']

interface MailboxGridProps {
  list: MailboxListState
  providerLabel: string | null
  canManage: boolean
  actions: MailboxActions
  onOpen: (account: WorkspaceMailboxAccount) => void
  onAssign: (account: WorkspaceMailboxAccount) => void
}

interface ClientCellProps {
  account: WorkspaceMailboxAccount
  canManage: boolean
  busy: boolean
  onAssign: () => void
}

const ClientCell = ({ account, canManage, busy, onAssign }: ClientCellProps) => {
  const names = clientNames(account)
  const summary = names.length ? names.join(', ') : 'Unassigned'
  if (!canManage) {
    return (
      <span className="mbx-readonly mbx-crop" title={summary}>
        {names.length ? `${names[0]}${names.length > 1 ? ` +${names.length - 1}` : ''}` : 'Unassigned'}
      </span>
    )
  }
  return (
    <button
      type="button"
      className="mbx-assign"
      data-empty={names.length === 0}
      disabled={busy}
      aria-label={`Client for ${account.email}: ${summary}`}
      title={summary}
      onClick={onAssign}
    >
      {busy && <Loader2 size={15} className="animate-spin" aria-hidden="true" />}
      {names.length === 0
        ? <><Plus size={17} strokeWidth={1.75} aria-hidden="true" />Assign client</>
        : (
          <>
            <ClientMark name={names[0]} />
            <span className="mbx-crop">{names[0]}</span>
            {names.length > 1 && <span className="mbx-plus">+{names.length - 1}</span>}
            <ChevronDown size={14} strokeWidth={1.75} aria-hidden="true" />
          </>
        )}
    </button>
  )
}

/**
 * One table for every mailbox: a sticky header whose labels sort, optional
 * group rows, and a row that opens the details panel wherever it is clicked
 * outside a control.
 */
export const MailboxGrid = ({ list, providerLabel, canManage, actions, onOpen, onAssign }: MailboxGridProps) => {
  const selectAllRef = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (selectAllRef.current) selectAllRef.current.indeterminate = list.someVisibleSelected && !list.allVisibleSelected
  }, [list.allVisibleSelected, list.someVisibleSelected])

  const openFromRow = (event: MouseEvent, account: WorkspaceMailboxAccount) => {
    if ((event.target as HTMLElement).closest('button, a, input, label, [role="menu"]')) return
    // Dragging to select the address is not a click on the row.
    if (window.getSelection()?.toString()) return
    onOpen(account)
  }

  return (
    <div className="mbx-grid">
      <table className="mbx-table" aria-label="Mailbox accounts">
        <colgroup>
          <col className="mbx-c-check" />
          {COLUMNS.map((key) => <col key={key} className={`mbx-c-${key}`} />)}
          <col className="mbx-c-more" />
        </colgroup>
        <thead>
          <tr>
            <th scope="col">
              <label className="mbx-checklabel">
                <input
                  ref={selectAllRef}
                  type="checkbox"
                  className="mbx-check"
                  aria-label="Select all shown mailboxes"
                  checked={list.allVisibleSelected}
                  disabled={list.visibleRows.length === 0}
                  onChange={(event) => list.selectAllVisible(event.target.checked)}
                />
              </label>
            </th>
            {COLUMNS.map((key) => {
              const active = list.sort.key === key
              return (
                <th key={key} scope="col" className={`mbx-c-${key}`} aria-sort={active ? (list.sort.direction === 'asc' ? 'ascending' : 'descending') : undefined}>
                  <button type="button" title={`Sort by ${MAILBOX_SORT_LABEL[key]}`} onClick={() => list.toggleSort(key)}>
                    {MAILBOX_SORT_LABEL[key]}
                    {active && (list.sort.direction === 'asc'
                      ? <ArrowUp size={14} strokeWidth={1.75} aria-hidden="true" />
                      : <ArrowDown size={14} strokeWidth={1.75} aria-hidden="true" />)}
                  </button>
                </th>
              )
            })}
            <th scope="col"><span className="sr-only">Actions</span></th>
          </tr>
        </thead>
        <tbody>
          {list.slices.map((slice) => {
            const folded = list.isFolded(slice.key)
            return [
              list.groupBy !== 'none' && (
                <tr key={`group:${slice.key}`} className="mbx-cluster">
                  <td colSpan={COLUMNS.length + 2}>
                    <button type="button" aria-expanded={!folded} onClick={() => list.toggleFold(slice.key)}>
                      {folded
                        ? <ChevronRight size={17} strokeWidth={1.75} aria-hidden="true" />
                        : <ChevronDown size={17} strokeWidth={1.75} aria-hidden="true" />}
                      <span className="mbx-crop">{slice.label}</span>
                      <span className="mbx-pill">
                        {slice.total === slice.accounts.length ? slice.total.toLocaleString() : `${slice.accounts.length} of ${slice.total.toLocaleString()}`}
                      </span>
                    </button>
                  </td>
                </tr>
              ),
              ...(folded ? [] : slice.accounts.map((account) => {
                const id = mailboxId(account)
                const selected = list.isSelected(id)
                return (
                  <tr key={id} data-mailbox={id} data-selected={selected} onClick={(event) => openFromRow(event, account)}>
                    <td className="mbx-c-check">
                      <label className="mbx-checklabel">
                        <input
                          type="checkbox"
                          className="mbx-check"
                          aria-label={`Select ${account.email}`}
                          checked={selected}
                          onChange={(event) => list.setSelectedOne(id, event.target.checked)}
                        />
                      </label>
                    </td>
                    <td className="mbx-c-email">
                      <button type="button" className="mbx-email" aria-label={`View ${account.email}`} title={account.email} onClick={() => onOpen(account)}>
                        <ProviderMark account={account} />
                        <span>
                          <span className="mbx-crop">{account.email}</span>
                          <small>{mailboxSubtitle(account, providerLabel)}</small>
                        </span>
                      </button>
                    </td>
                    <td className="mbx-c-status"><ConnectionChip account={account} /></td>
                    <td className="mbx-c-health"><HealthCell account={account} /></td>
                    <td className="mbx-c-sent"><SentCell account={account} /></td>
                    <td className="mbx-c-warmup"><WarmupCell account={account} /></td>
                    <td className="mbx-c-client">
                      <ClientCell account={account} canManage={canManage} busy={actions.pendingEmails.has(account.email)} onAssign={() => onAssign(account)} />
                    </td>
                    <td className="mbx-c-more">
                      <MailboxActionsMenu account={account} canManage={canManage} actions={actions} onOpenDetails={() => onOpen(account)} onAssign={() => onAssign(account)} />
                    </td>
                  </tr>
                )
              })),
            ]
          })}
        </tbody>
      </table>
    </div>
  )
}
