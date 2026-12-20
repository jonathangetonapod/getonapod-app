import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Check, ChevronDown, Plus } from 'lucide-react'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { ClientMark } from '@/components/workspace/clients/ClientMark'

interface ClientSwitcherProps {
  clients: Array<{ id: string; name: string }>
  workingClientId: string | null
  /** The working client's name, also when it is not among the listed clients. */
  workingClientName: string | null
  /** Clients left out of the list (paused or archived), said rather than hidden. */
  inactiveClientCount: number
  /** Where Add client leads; left out for a viewer who cannot add one. */
  addClientHref?: string
  onChange: (clientId: string | null) => void
}

/**
 * The compact working-client selector: a mark, one line of text and a chevron.
 * Radix supplies Enter, Space, the arrow keys, Escape, outside click and the
 * return of focus to the trigger; the choice is announced below.
 */
export const ClientSwitcher = ({
  clients,
  workingClientId,
  workingClientName,
  inactiveClientCount,
  addClientHref,
  onChange,
}: ClientSwitcherProps) => {
  const [announcement, setAnnouncement] = useState('')
  const label = workingClientId ? workingClientName || 'Selected client' : 'All clients'
  const choose = (clientId: string | null, name: string) => {
    onChange(clientId)
    setAnnouncement(clientId ? `Working on ${name}` : 'Working on all clients')
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            className="cdir-switcher"
            aria-label={`Working client, ${label}`}
            title={`Switch client · ${label}`}
          >
            {workingClientId && <ClientMark name={label} size="mini" />}
            <span className="cdir-crop">{label}</span>
            <ChevronDown aria-hidden="true" className="cdir-switcher-chevron" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" sideOffset={6} collisionPadding={8} className="cdir-switcher-menu">
          <DropdownMenuLabel className="cdir-menu-legend">Switch client</DropdownMenuLabel>
          <DropdownMenuItem
            className="cdir-switcher-option"
            data-current={workingClientId === null}
            aria-label="All clients"
            aria-current={workingClientId === null ? 'true' : undefined}
            onSelect={() => choose(null, '')}
          >
            <span className="cdir-crop">All clients</span>
            {workingClientId === null && <Check aria-hidden="true" className="cdir-tick" />}
          </DropdownMenuItem>
          {clients.map((client) => {
            const current = client.id.toLowerCase() === workingClientId
            return (
              <DropdownMenuItem
                key={client.id}
                className="cdir-switcher-option"
                data-current={current}
                title={client.name}
                onSelect={() => choose(client.id.toLowerCase(), client.name)}
              >
                <ClientMark name={client.name} size="mini" />
                <span className="cdir-crop">{client.name}</span>
                {current && <Check aria-hidden="true" className="cdir-tick" />}
                {current && <span className="sr-only">, current working client</span>}
              </DropdownMenuItem>
            )
          })}
          {inactiveClientCount > 0 && (
            <p className="cdir-switcher-note">
              {inactiveClientCount === 1
                ? '1 paused or archived client is not listed.'
                : `${inactiveClientCount} paused or archived clients are not listed.`}
              {' '}Resume a client on the Clients page to work on it.
            </p>
          )}
          {addClientHref && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem asChild className="cdir-switcher-option">
                <Link to={addClientHref}><Plus aria-hidden="true" className="h-[15px] w-[15px]" />Add client</Link>
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      <span className="sr-only" role="status" aria-live="polite">{announcement}</span>
    </>
  )
}
