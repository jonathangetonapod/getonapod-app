import { useState } from 'react'
import { Bell, ClipboardList } from 'lucide-react'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { ClientMark } from '@/components/workspace/clients/ClientMark'
import { clientBriefProgress, clientNeedsBrief } from '@/lib/clientListView'
import type { WorkspaceClient } from '@/services/clients'

interface ClientBriefBellProps {
  clients: WorkspaceClient[]
  onOpenBrief: (client: WorkspaceClient) => void
  onViewAll: () => void
}

/**
 * Active clients whose host brief is not ready, from the same list the
 * directory shows. The dot means there are some and the list has not been
 * opened on this visit; it counts nothing that is not on the page.
 */
export const ClientBriefBell = ({ clients, onOpenBrief, onViewAll }: ClientBriefBellProps) => {
  const pending = clients.filter(clientNeedsBrief)
  const [seen, setSeen] = useState(false)
  return (
    <DropdownMenu onOpenChange={(open) => { if (open) setSeen(true) }}>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          className="cdir-btn cdir-icon cdir-bell"
          data-unseen={pending.length > 0 && !seen}
          title="Incomplete host briefs"
          aria-label={pending.length ? `Incomplete host briefs: ${pending.length}` : 'Incomplete host briefs: none'}
        >
          <Bell aria-hidden="true" size={18} />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" sideOffset={6} collisionPadding={8} className="cdir-menu cdir-bell-menu">
        <DropdownMenuLabel className="cdir-menu-legend">Incomplete host briefs</DropdownMenuLabel>
        {pending.length === 0 && <p className="cdir-menu-empty">No outstanding items</p>}
        {pending.map((client) => {
          const brief = clientBriefProgress(client)
          return (
            <DropdownMenuItem key={client.id} className="cdir-option cdir-note" onSelect={() => onOpenBrief(client)}>
              <ClientMark name={client.name} size="mini" className="cdir-mark-note" />
              <span className="cdir-crop">
                <strong>{client.name}</strong>
                <small>{brief.done} of {brief.total} required sections approved</small>
              </span>
            </DropdownMenuItem>
          )
        })}
        <DropdownMenuSeparator />
        <DropdownMenuItem className="cdir-option" onSelect={onViewAll}>
          <ClipboardList aria-hidden="true" size={17} />View all incomplete briefs
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
