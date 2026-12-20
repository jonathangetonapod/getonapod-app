import { Copy, Ellipsis, Eye, Pause, Play, UserRoundPlus } from 'lucide-react'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { cannotSend, effectiveStatus } from '@/lib/mailboxView'
import type { WorkspaceMailboxAccount } from '@/services/workspaceCampaigns'
import type { useMailboxActions } from '@/hooks/useMailboxActions'

export type MailboxActions = ReturnType<typeof useMailboxActions>

interface MailboxActionsMenuProps {
  account: WorkspaceMailboxAccount
  canManage: boolean
  actions: MailboxActions
  onOpenDetails: () => void
  onAssign: () => void
}

/**
 * A row's menu. Pause and Resume appear only where the sending platform can
 * do them for one mailbox; reconnecting is never offered, because no
 * platform's API can re-run a mailbox's sign-in.
 */
export const MailboxActionsMenu = ({ account, canManage, actions, onOpenDetails, onAssign }: MailboxActionsMenuProps) => (
  <DropdownMenu>
    <DropdownMenuTrigger asChild>
      <button type="button" className="mbx-btn mbx-icon mbx-more" aria-label={`Actions for ${account.email}`} title={`Actions for ${account.email}`}>
        <Ellipsis size={17} strokeWidth={1.75} aria-hidden="true" />
      </button>
    </DropdownMenuTrigger>
    <DropdownMenuContent align="end" sideOffset={6} className="mbx-menu">
      <DropdownMenuItem onSelect={onOpenDetails}>
        <Eye aria-hidden="true" />{cannotSend(effectiveStatus(account)) ? 'Show error details' : 'View details'}
      </DropdownMenuItem>
      {canManage && (
        <DropdownMenuItem onSelect={onAssign}><UserRoundPlus aria-hidden="true" />Assign to clients</DropdownMenuItem>
      )}
      {canManage && actions.canPause && (account.status === 2
        ? <DropdownMenuItem onSelect={() => actions.setPaused([account], false)}><Play aria-hidden="true" />Resume sending</DropdownMenuItem>
        : <DropdownMenuItem onSelect={() => actions.setPaused([account], true)}><Pause aria-hidden="true" />Pause sending</DropdownMenuItem>)}
      <DropdownMenuItem onSelect={() => void actions.copyEmails([account.email])}><Copy aria-hidden="true" />Copy email</DropdownMenuItem>
    </DropdownMenuContent>
  </DropdownMenu>
)
