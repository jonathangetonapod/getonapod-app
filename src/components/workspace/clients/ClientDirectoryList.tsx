import type { MouseEvent } from 'react'
import {
  Archive,
  ArchiveRestore,
  ArrowUpDown,
  ArrowUpRight,
  CircleCheck,
  ClipboardList,
  Columns3,
  Eye,
  Loader2,
  Pause,
  Pencil,
  Play,
  Trash2,
  UserRound,
} from 'lucide-react'
import { ClientMark } from '@/components/workspace/clients/ClientMark'
import { RowMenu, type RowMenuItem } from '@/components/workspace/RowMenu'
import { CLIENT_STATUS_LABELS, clientBriefProgress, clientNextStep } from '@/lib/clientListView'
import { displayClientWebsite } from '@/lib/clientWebsite'
import type { WorkspaceClient } from '@/services/clients'

export type ClientPanelTab = 'overview' | 'brief' | 'pipeline'

/** Everything a row, a tile and the details panel can do, with the rules that gate it. */
export interface ClientDirectoryActions {
  /** May add, edit, pause, archive and remove clients, and edit briefs. */
  canManage: boolean
  /** Opening a client's portal is owner-only on the server. */
  canOpenPortals: boolean
  workingClientId: string | null
  /** The client whose portal is opening or whose status is saving. */
  busyClientId: string | null
  detailHref: (client: WorkspaceClient) => string
  open: (client: WorkspaceClient, tab: ClientPanelTab) => void
  openPortal: (client: WorkspaceClient) => void
  edit: (client: WorkspaceClient) => void
  remove: (client: WorkspaceClient) => void
  setStatus: (client: WorkspaceClient, status: WorkspaceClient['status']) => void
  setWorking: (client: WorkspaceClient) => void
}

export const ClientStatusBadge = ({ status }: { status: WorkspaceClient['status'] }) => (
  <span className="cdir-status" data-status={status}>{CLIENT_STATUS_LABELS[status]}</span>
)

/** Segmented brief progress, or a check and Ready. Opens the client's host brief. */
export const ClientBriefMeter = ({ client, onOpen }: { client: WorkspaceClient; onOpen: () => void }) => {
  const brief = clientBriefProgress(client)
  return (
    <button
      type="button"
      className={brief.ready ? 'cdir-progress cdir-ready' : 'cdir-progress'}
      title="View host brief"
      aria-label={brief.ready
        ? `${client.name} host brief, ready`
        : `${client.name} host brief, ${brief.done} of ${brief.total} required sections approved`}
      onClick={onOpen}
    >
      {brief.ready ? (
        <><CircleCheck aria-hidden="true" size={17} strokeWidth={2.1} />Ready</>
      ) : (
        <>
          <span className="cdir-bars" aria-hidden="true">
            {Array.from({ length: brief.total }, (_, index) => <i key={index} className={index < brief.done ? 'cdir-full' : undefined} />)}
          </span>
          {brief.done}/{brief.total}
        </>
      )}
    </button>
  )
}

/** The one action a client needs next, from its status and brief progress. */
export const ClientNextStepButton = ({ client, actions }: { client: WorkspaceClient; actions: ClientDirectoryActions }) => {
  const step = clientNextStep(client)
  const busy = actions.busyClientId === client.id
  if (step === 'start-brief' || step === 'finish-brief') {
    return (
      <button type="button" className="cdir-btn cdir-step cdir-accent" onClick={() => actions.open(client, 'brief')}>
        {actions.canManage && <Pencil aria-hidden="true" size={17} />}
        {!actions.canManage ? 'View brief' : step === 'start-brief' ? 'Start brief' : 'Finish brief'}
      </button>
    )
  }
  if (step === 'pipeline') {
    return <button type="button" className="cdir-btn cdir-step cdir-outline" onClick={() => actions.open(client, 'pipeline')}>View pipeline</button>
  }
  // Resuming and restoring change the client, so a viewer without edit rights is offered the record instead.
  if (!actions.canManage) {
    return <button type="button" className="cdir-btn cdir-step cdir-outline" onClick={() => actions.open(client, 'overview')}>View details</button>
  }
  const Icon = busy ? Loader2 : step === 'resume' ? Play : ArchiveRestore
  return (
    <button type="button" className="cdir-btn cdir-step cdir-outline" disabled={busy} onClick={() => actions.setStatus(client, 'active')}>
      <Icon aria-hidden="true" size={17} className={busy ? 'animate-spin' : undefined} />
      {step === 'resume' ? 'Resume' : 'Restore'}
    </button>
  )
}

function menuItems(client: WorkspaceClient, actions: ClientDirectoryActions): RowMenuItem[] {
  const icon = 'mr-2 h-4 w-4'
  const isWorking = actions.workingClientId === client.id.toLowerCase()
  const items: RowMenuItem[] = [
    { label: 'Client details', icon: <UserRound className={icon} />, onSelect: () => actions.open(client, 'overview') },
  ]
  if (actions.canOpenPortals && client.email) {
    items.push({ label: 'Preview portal', icon: <Eye className={icon} />, disabled: actions.busyClientId !== null, onSelect: () => actions.openPortal(client) })
  }
  if (actions.canManage) items.push({ label: 'Edit client', icon: <Pencil className={icon} />, onSelect: () => actions.edit(client) })
  items.push(
    { label: 'Host brief', icon: <ClipboardList className={icon} />, onSelect: () => actions.open(client, 'brief') },
    { label: 'View pipeline', icon: <Columns3 className={icon} />, onSelect: () => actions.open(client, 'pipeline') },
    { label: 'Open full record', icon: <ArrowUpRight className={icon} />, to: actions.detailHref(client) },
  )
  // The working client is an active one everywhere else in the app.
  if (client.status === 'active') {
    items.push({
      label: isWorking ? 'Current working client' : 'Set as working client',
      icon: <CircleCheck className={icon} />,
      disabled: isWorking,
      onSelect: () => actions.setWorking(client),
    })
  }
  if (actions.canManage) {
    items.push('divider')
    if (client.status === 'churned') {
      items.push({ label: 'Restore client', icon: <ArchiveRestore className={icon} />, onSelect: () => actions.setStatus(client, 'active') })
    } else {
      items.push(
        client.status === 'paused'
          ? { label: 'Resume client', icon: <Play className={icon} />, onSelect: () => actions.setStatus(client, 'active') }
          : { label: 'Pause client', icon: <Pause className={icon} />, onSelect: () => actions.setStatus(client, 'paused') },
        { label: 'Archive client', icon: <Archive className={icon} />, onSelect: () => actions.setStatus(client, 'churned') },
      )
    }
    // Removing a client is a rare, final step: last, in red, behind a confirmation.
    items.push('divider', { label: 'Remove client', icon: <Trash2 className={icon} />, destructive: true, onSelect: () => actions.remove(client) })
  }
  return items
}

export const ClientMoreMenu = ({ client, actions }: { client: WorkspaceClient; actions: ClientDirectoryActions }) => (
  // The menu is portalled, but its clicks still bubble here through React.
  <span className="cdir-more" onClick={(event) => event.stopPropagation()} onKeyDown={(event) => event.stopPropagation()}>
    <RowMenu label={`More actions for ${client.name}`} items={menuItems(client, actions)} />
  </span>
)

interface ClientRecordProps {
  client: WorkspaceClient
  actions: ClientDirectoryActions
  layout: 'list' | 'grid'
}

const ClientRecord = ({ client, actions, layout }: ClientRecordProps) => {
  // The name is the row's one keyboard stop for opening it; the row itself is
  // a mouse convenience, and never fires while someone is selecting text.
  const openFromRow = (event: MouseEvent<HTMLElement>) => {
    if ((event.target as HTMLElement).closest('button, a, [role="menu"], [role="menuitem"]')) return
    if (window.getSelection()?.toString()) return
    actions.open(client, 'overview')
  }
  const isWorking = actions.workingClientId === client.id.toLowerCase()
  const identity = (
    <button type="button" className="cdir-identity" title={client.name} aria-label={isWorking ? `Open ${client.name}, working client` : `Open ${client.name}`} onClick={() => actions.open(client, 'overview')}>
      <ClientMark name={client.name} />
      <span className="cdir-crop">
        <strong>{client.name}</strong>
        <small>{displayClientWebsite(client.website) || 'No website'}</small>
      </span>
      {isWorking && <span className="cdir-working" title="The client chosen in the header">Working</span>}
    </button>
  )
  const person = (
    <div className="cdir-person" title={client.email || undefined}>
      <span>{client.contact_person || 'No contact'}</span>
      <small>{client.email || 'No email'}</small>
    </div>
  )
  const badge = <ClientStatusBadge status={client.status} />
  const meter = <ClientBriefMeter client={client} onOpen={() => actions.open(client, 'brief')} />
  const next = <ClientNextStepButton client={client} actions={actions} />
  const more = <ClientMoreMenu client={client} actions={actions} />

  return layout === 'grid' ? (
    <article className="cdir-record cdir-tile" data-client-id={client.id} data-working={isWorking || undefined} onClick={openFromRow}>
      <div className="cdir-spread">{identity}{more}</div>
      {person}
      <div className="cdir-spread">{badge}{meter}</div>
      {next}
    </article>
  ) : (
    <article className="cdir-record cdir-row" data-client-id={client.id} data-working={isWorking || undefined} onClick={openFromRow}>
      {identity}{person}{badge}{meter}{next}{more}
    </article>
  )
}

interface ClientDirectoryListProps {
  clients: WorkspaceClient[]
  actions: ClientDirectoryActions
  layout: 'list' | 'grid'
  onToggleNameSort: () => void
}

/** One page of clients, as table rows or as tiles. Same data and actions either way. */
export const ClientDirectoryList = ({ clients, actions, layout, onToggleNameSort }: ClientDirectoryListProps) => (
  layout === 'grid' ? (
    <div className="cdir-grid" data-testid="client-directory-grid">
      {clients.map((client) => <ClientRecord key={client.id} client={client} actions={actions} layout="grid" />)}
    </div>
  ) : (
    <div className="cdir-table" data-testid="client-directory-list">
      <div className="cdir-head cdir-row">
        <button type="button" onClick={onToggleNameSort} aria-label="Sort by client name">Client <ArrowUpDown aria-hidden="true" size={14} /></button>
        <span className="cdir-person">Contact</span>
        <span>Status</span>
        <span>Host brief</span>
        <span>Next step</span>
        <span />
      </div>
      {clients.map((client) => <ClientRecord key={client.id} client={client} actions={actions} layout="list" />)}
    </div>
  )
)
