import { Link } from 'react-router-dom'
import { ArrowUpRight, CircleCheck, CircleDashed, Lock, Search, UserRound, UsersRound } from 'lucide-react'
import { ClientMark } from '@/components/workspace/clients/ClientMark'
import { displayClientWebsite } from '@/lib/clientWebsite'
import { safeExternalUrl } from '@/lib/externalUrl'
import { PipelinePanel } from './PipelinePanel'
import {
  formattedDate,
  funnelStages,
  setupItems,
  type ClientRollup,
  type FunnelStage,
} from './pipelineRollup'

const STATUS_LABELS: Record<string, string> = { active: 'Active', paused: 'Paused', churned: 'Archived' }

interface ClientRecordPanelProps {
  rollup: ClientRollup
  baseHref: string
  canManage: boolean
  /** True when this client is already the only one on screen. */
  focused: boolean
  onClose: () => void
  onOpenStage: (clientId: string, stage: FunnelStage['key']) => void
  onFocusClient: (clientId: string | null) => void
}

/**
 * A client, read without leaving the pipeline: who to reach, what setup is
 * left and how many podcasts sit at each stage. The full record is one link away.
 */
export const ClientRecordPanel = ({
  rollup, baseHref, canManage, focused, onClose, onOpenStage, onFocusClient,
}: ClientRecordPanelProps) => {
  const { client } = rollup
  const recordHref = `${baseHref}/clients/${encodeURIComponent(client.id)}`
  const website = safeExternalUrl(client.website || '')
  const websiteLabel = displayClientWebsite(client.website)
  const setup = setupItems(client, canManage, rollup.pipelineStarted)
  const counted = setup.filter((item) => item.done !== null)
  return (
    <PipelinePanel title="Client record" description={`${client.name}: contact, setup progress and pipeline stages.`} onClose={onClose} testId="pipeline-client-panel">
      <div className="ppl-spread">
        <div className="ppl-identity">
          <ClientMark name={client.name} imageUrl={safeExternalUrl(client.photo_url || '')} size="panel" />
          <span>
            <strong>{client.name}</strong>
            <small>{websiteLabel || 'No website'}</small>
          </span>
        </div>
        <span className="ppl-status" data-status={client.status}>{STATUS_LABELS[client.status] ?? client.status}</span>
      </div>

      <div className="ppl-block">
        <small>Primary contact</small>
        <b>{client.contact_person || 'No contact saved'}</b>
        {client.email ? <a href={`mailto:${client.email}`}>{client.email}</a> : <small>No email saved</small>}
        <div className="ppl-rule" />
        <small>Website</small>
        {website ? <a href={website} target="_blank" rel="noreferrer">{websiteLabel}</a> : <span>{websiteLabel || 'Not provided'}</span>}
        <div className="ppl-rule" />
        <small>Last activity</small>
        <span>{rollup.lastActivityAt ? formattedDate(rollup.lastActivityAt, true) : 'No podcast activity yet'}</span>
      </div>

      <div className="ppl-block">
        <h3>Setup · {counted.filter((item) => item.done).length} of {counted.length}</h3>
        {setup.map((item) => {
          const Icon = item.done === null ? Lock : item.done ? CircleCheck : CircleDashed
          return (
            <div key={item.key} className="ppl-checkline" data-done={item.done === true}>
              <Icon aria-hidden="true" />
              <span>{item.label}<span className="sr-only">{item.done === null ? '' : item.done ? ' (done)' : ' (to do)'}</span></span>
              <small>{item.detail}</small>
              {item.done === false && (
                <Link to={`${recordHref}?tab=${item.tab}`} aria-label={`Fix ${item.label.toLowerCase()} for ${client.name}`}>Fix</Link>
              )}
            </div>
          )
        })}
      </div>

      <div>
        {funnelStages(rollup, baseHref).map((stage) => (
          <button
            key={stage.key}
            type="button"
            className="ppl-btn ppl-entry"
            onClick={() => onOpenStage(client.id, stage.key)}
            aria-label={`${stage.label}: ${stage.count.toLocaleString()}`}
          >
            {stage.label}<span className="ppl-entry-count">{stage.count.toLocaleString()}</span>
          </button>
        ))}
      </div>

      <button type="button" className="ppl-btn ppl-outline" onClick={() => onFocusClient(focused ? null : client.id)}>
        {focused ? <UsersRound aria-hidden="true" size={17} /> : <UserRound aria-hidden="true" size={17} />}
        {focused ? 'Show all clients' : 'Focus on this client'}
      </button>
      {client.status === 'active' && (
        <Link className="ppl-btn ppl-outline" to={`${baseHref}/podcast-finder?client=${encodeURIComponent(client.id)}`}>
          <Search aria-hidden="true" size={17} />Find podcasts
        </Link>
      )}
      <Link className="ppl-btn ppl-outline" to={recordHref}>
        <ArrowUpRight aria-hidden="true" size={17} />Open full client record
      </Link>
    </PipelinePanel>
  )
}
