import { forwardRef } from 'react'
import { Link } from 'react-router-dom'
import { Check, CircleCheck, Ellipsis, Globe, Mail, Podcast, Search, SlidersHorizontal, UserRound, UsersRound, X } from 'lucide-react'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { ClientMark } from '@/components/workspace/clients/ClientMark'
import { safeExternalUrl } from '@/lib/externalUrl'
import {
  daysSince,
  funnelStages,
  isStale,
  setupItems,
  type ClientRollup,
  type FunnelStage,
} from './pipelineRollup'

/** 'current' is every client still being served: active and paused, not archived. */
export type ClientTableFilter = 'current' | 'active' | 'paused' | 'attention' | 'churned'

const CLIENT_TABLE_FILTER_LABELS: Record<ClientTableFilter, string> = {
  current: 'Active and paused',
  active: 'Active',
  paused: 'Paused',
  attention: 'Needs attention',
  churned: 'Archived',
}

const FILTERS = Object.keys(CLIENT_TABLE_FILTER_LABELS) as ClientTableFilter[]

/** The words under a client's name: where they stand, said once. */
function standing(rollup: ClientRollup, canManage: boolean): { label: string; tone: 'ppl-live' | 'ppl-wait' } {
  const { client } = rollup
  if (client.status === 'churned') return { label: 'Archived', tone: 'ppl-wait' }
  if (client.status === 'paused') return { label: 'Paused', tone: 'ppl-wait' }
  const counted = setupItems(client, canManage, rollup.pipelineStarted).filter((item) => item.done !== null)
  const done = counted.filter((item) => item.done).length
  if (done < counted.length) return { label: `Setup ${done}/${counted.length}`, tone: 'ppl-wait' }
  if (isStale(rollup)) return { label: `Quiet ${daysSince(rollup.lastActivityAt)} days`, tone: 'ppl-wait' }
  return { label: 'Active', tone: 'ppl-live' }
}

const cellTone = (stage: FunnelStage) => (
  stage.count === 0 ? 'zero' : stage.key === 'review' ? 'review' : stage.key === 'placements' ? 'placed' : undefined
)

interface RowProps {
  rollup: ClientRollup
  baseHref: string
  canManage: boolean
  /** True when this client is the only one on screen. */
  focused: boolean
  onOpenClient: (clientId: string) => void
  onOpenStage: (clientId: string, stage: FunnelStage['key']) => void
  onFocusClient: (clientId: string | null) => void
}

const ClientRow = ({ rollup, baseHref, canManage, focused, onOpenClient, onOpenStage, onFocusClient }: RowProps) => {
  const { client } = rollup
  const state = standing(rollup, canManage)
  const website = safeExternalUrl(client.website || '')
  const recordHref = `${baseHref}/clients/${encodeURIComponent(client.id)}`
  const contact = client.contact_person || client.email
  return (
    <li className="ppl-client" data-stale={isStale(rollup) || undefined}>
      <button type="button" className="ppl-btn ppl-rowname" onClick={() => onOpenClient(client.id)} aria-label={`${client.name}, ${state.label}. Open client record`}>
        <ClientMark name={client.name} imageUrl={safeExternalUrl(client.photo_url || '')} />
        <span className="ppl-crop">
          <strong title={client.name}>{client.name}</strong>
          <small className="ppl-crop"><span className={state.tone}>{state.label}</span>{contact ? ` · ${contact}` : ''}</small>
        </span>
      </button>
      {funnelStages(rollup, baseHref).map((stage) => (
        <button
          key={stage.key}
          type="button"
          className="ppl-btn ppl-cell"
          data-tone={cellTone(stage)}
          onClick={() => onOpenStage(client.id, stage.key)}
          aria-label={`${client.name} · ${stage.count.toLocaleString()} ${stage.label.toLowerCase()}`}
        >
          {stage.count.toLocaleString()}<small>{stage.label}</small>
        </button>
      ))}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button type="button" className="ppl-btn ppl-icon" aria-label={`More for ${client.name}`} title={`More for ${client.name}`}>
            <Ellipsis aria-hidden="true" size={17} />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" sideOffset={6} collisionPadding={8} className="ppl-menu">
          <DropdownMenuLabel className="ppl-legend">{client.name}</DropdownMenuLabel>
          <DropdownMenuItem className="ppl-option" onSelect={() => onOpenClient(client.id)}><UserRound aria-hidden="true" />Client record</DropdownMenuItem>
          <DropdownMenuItem className="ppl-option" onSelect={() => onFocusClient(focused ? null : client.id)}>
            <UsersRound aria-hidden="true" />{focused ? 'Show all clients' : 'Focus on client'}
          </DropdownMenuItem>
          <DropdownMenuItem className="ppl-option" onSelect={() => onOpenStage(client.id, 'podcasts')}><Podcast aria-hidden="true" />All podcasts</DropdownMenuItem>
          {client.status === 'active' && (
            <DropdownMenuItem asChild className="ppl-option">
              <Link to={`${baseHref}/podcast-finder?client=${encodeURIComponent(client.id)}`}><Search aria-hidden="true" />Find podcasts</Link>
            </DropdownMenuItem>
          )}
          <DropdownMenuSeparator />
          <DropdownMenuItem asChild className="ppl-option"><Link to={recordHref}><CircleCheck aria-hidden="true" />Open full client record</Link></DropdownMenuItem>
          {website && <DropdownMenuItem asChild className="ppl-option"><a href={website} target="_blank" rel="noreferrer"><Globe aria-hidden="true" />Website</a></DropdownMenuItem>}
          {client.email && <DropdownMenuItem asChild className="ppl-option"><a href={`mailto:${client.email}`}><Mail aria-hidden="true" />Email {client.email}</a></DropdownMenuItem>}
        </DropdownMenuContent>
      </DropdownMenu>
    </li>
  )
}

interface ClientPipelineTableProps extends Omit<RowProps, 'rollup' | 'focused'> {
  rollups: ClientRollup[]
  /** The one client on screen; the search and filter are the portfolio's, so they hide. */
  focusClientId: string | null
  search: string
  onSearch: (value: string) => void
  filter: ClientTableFilter
  onFilter: (filter: ClientTableFilter) => void
}

/**
 * One line per client: who they are and how many podcasts sit at each stage.
 * Every count opens the records it counts.
 */
export const ClientPipelineTable = forwardRef<HTMLInputElement, ClientPipelineTableProps>(({
  rollups, focusClientId, search, onSearch, filter, onFilter, ...row
}, searchRef) => {
  const narrowed = Boolean(search.trim()) || filter !== 'current'
  return (
    <section className="ppl-directory" aria-labelledby="pipeline-clients-heading">
      <div className="ppl-sectionhead">
        <h2 id="pipeline-clients-heading">{focusClientId ? 'Pipeline stages' : 'Client pipeline'}</h2>
        {!focusClientId && (
          <div className="ppl-tools">
            <label className="ppl-search">
              <Search aria-hidden="true" />
              <input
                ref={searchRef}
                aria-label="Search clients"
                aria-keyshortcuts="/"
                placeholder="Search clients"
                autoComplete="off"
                value={search}
                onChange={(event) => onSearch(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key !== 'Escape' || !search) return
                  event.stopPropagation()
                  onSearch('')
                }}
              />
              {search
                ? <button type="button" className="ppl-btn" aria-label="Clear search" onClick={() => onSearch('')}><X aria-hidden="true" size={16} /></button>
                : <kbd aria-hidden="true">/</kbd>}
            </label>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button type="button" className="ppl-btn ppl-outline" data-active={filter !== 'current'} aria-label={`Filter clients, ${CLIENT_TABLE_FILTER_LABELS[filter]}`}>
                  <SlidersHorizontal aria-hidden="true" />{filter === 'current' ? 'Filter' : CLIENT_TABLE_FILTER_LABELS[filter]}
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" sideOffset={6} collisionPadding={8} className="ppl-menu">
                <DropdownMenuLabel className="ppl-legend">Show clients</DropdownMenuLabel>
                <DropdownMenuRadioGroup value={filter} onValueChange={(value) => onFilter(value as ClientTableFilter)}>
                  {FILTERS.map((option) => (
                    <DropdownMenuRadioItem key={option} value={option} className="ppl-option [&>span:first-child]:hidden" data-current={option === filter}>
                      {CLIENT_TABLE_FILTER_LABELS[option]}
                      {option === filter && <Check aria-hidden="true" className="ppl-tick" />}
                    </DropdownMenuRadioItem>
                  ))}
                </DropdownMenuRadioGroup>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        )}
      </div>
      <p className="sr-only" role="status">{rollups.length} {rollups.length === 1 ? 'client' : 'clients'} shown</p>
      {rollups.length === 0 ? (
        <div className="ppl-empty">
          <UsersRound aria-hidden="true" size={24} />
          <h3>No matching clients</h3>
          <small>{narrowed ? 'Clear the search and filter to see every active and paused client.' : 'There are no active or paused clients in this workspace.'}</small>
          {narrowed && <button type="button" className="ppl-btn ppl-outline" onClick={() => { onSearch(''); onFilter('current') }}>Clear filters</button>}
        </div>
      ) : (
        <div className="ppl-box">
          <div className="ppl-ph" aria-hidden="true">
            <span>Client</span><span>Podcasts</span><span>To review</span><span>Approved</span><span>Outreach</span><span>Placements</span><span />
          </div>
          <ul>
            {rollups.map((rollup) => (
              <ClientRow key={rollup.client.id} rollup={rollup} focused={focusClientId === rollup.client.id} {...row} />
            ))}
          </ul>
        </div>
      )}
    </section>
  )
})
ClientPipelineTable.displayName = 'ClientPipelineTable'
