import { Copy, Pause, Play, UserRoundPlus, X } from 'lucide-react'
import type { WorkspaceMailboxAccount } from '@/services/workspaceCampaigns'
import type { MailboxActions } from './MailboxMenus'

interface MailboxBulkBarProps {
  selected: WorkspaceMailboxAccount[]
  canManage: boolean
  actions: MailboxActions
  onAssign: () => void
  onClear: () => void
}

/** What can be done to the ticked rows, which are only ever rows on screen. */
export const MailboxBulkBar = ({ selected, canManage, actions, onAssign, onClear }: MailboxBulkBarProps) => (
  <div className="mbx-bulk" role="region" aria-label="Bulk actions">
    <b>{selected.length.toLocaleString()} selected</b>
    {canManage && (
      <button type="button" className="mbx-btn mbx-primary" disabled={actions.busy} onClick={onAssign}>
        <UserRoundPlus size={17} strokeWidth={2} aria-hidden="true" />Assign clients
      </button>
    )}
    {canManage && actions.canPause && (
      <>
        <button type="button" className="mbx-btn mbx-outline" disabled={actions.busy} onClick={() => actions.setPaused(selected, true)}>
          <Pause size={17} strokeWidth={1.75} aria-hidden="true" />Pause
        </button>
        <button type="button" className="mbx-btn mbx-outline" disabled={actions.busy} onClick={() => actions.setPaused(selected, false)}>
          <Play size={17} strokeWidth={1.75} aria-hidden="true" />Resume
        </button>
      </>
    )}
    <button type="button" className="mbx-btn mbx-outline" onClick={() => void actions.copyEmails(selected.map((account) => account.email))}>
      <Copy size={17} strokeWidth={1.75} aria-hidden="true" />Copy emails
    </button>
    <button type="button" className="mbx-btn mbx-icon" aria-label="Clear selection" title="Clear selection" onClick={onClear}>
      <X size={17} strokeWidth={1.75} aria-hidden="true" />
    </button>
  </div>
)
