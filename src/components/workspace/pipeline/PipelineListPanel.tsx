import { ChevronRight, CircleCheck } from 'lucide-react'
import { ClientMark } from '@/components/workspace/clients/ClientMark'
import { safeExternalUrl } from '@/lib/externalUrl'
import type { ClientPodcastSystemClient, ClientPodcastSystemItem } from '@/services/clientPodcastSystem'
import { PipelinePanel } from './PipelinePanel'
import { PodcastArt } from './PodcastArt'

interface PipelineListPanelProps {
  title: string
  /** Whose records these are: a client's name, or "All clients". */
  scope: string
  /** Shortlist records, already in the order they should be read. */
  items?: ClientPodcastSystemItem[]
  /** What goes under each show's name, after the client. */
  describe?: (item: ClientPodcastSystemItem) => string
  /** Off when every record belongs to the one client named above the list. */
  showClient?: boolean
  /** Clients instead of shows, for the Active clients stat. */
  clients?: ClientPodcastSystemClient[]
  emptyTitle: string
  emptyDetail: string
  onOpenItem?: (itemId: string) => void
  onOpenClient?: (clientId: string) => void
  onClose: () => void
  /** The ways on from here: the full existing view, the calendar, Podcast Finder. */
  children?: React.ReactNode
}

/** The records behind a number, each one a way into its own detail. */
export const PipelineListPanel = ({
  title, scope, items, describe, showClient = true, clients, emptyTitle, emptyDetail, onOpenItem, onOpenClient, onClose, children,
}: PipelineListPanelProps) => {
  const count = clients ? clients.length : items?.length ?? 0
  return (
    <PipelinePanel title={title} description={`${title} for ${scope}: ${count}.`} onClose={onClose} testId="pipeline-list-panel">
      <div className="ppl-spread">
        <b>{scope}</b>
        <span className="ppl-pill">{count.toLocaleString()}</span>
      </div>
      {count === 0 ? (
        <div className="ppl-empty">
          <CircleCheck aria-hidden="true" size={24} />
          <h3>{emptyTitle}</h3>
          <small>{emptyDetail}</small>
        </div>
      ) : (
        <div>
          {clients?.map((client) => (
            <button key={client.id} type="button" className="ppl-btn ppl-entry" onClick={() => onOpenClient?.(client.id)}>
              <ClientMark name={client.name} imageUrl={safeExternalUrl(client.photo_url || '')} />
              <span className="ppl-crop">
                <strong>{client.name}</strong>
                {(client.contact_person || client.email) && <small>{client.contact_person || client.email}</small>}
              </span>
              <ChevronRight aria-hidden="true" size={16} />
            </button>
          ))}
          {items?.map((item) => (
            <button key={item.id} type="button" className="ppl-btn ppl-entry" onClick={() => onOpenItem?.(item.id)}>
              <PodcastArt imageUrl={item.podcast.image_url} />
              <span className="ppl-crop">
                <strong>{item.podcast.name}</strong>
                <small>{[showClient ? item.client.name : null, describe?.(item)].filter(Boolean).join(' · ')}</small>
              </span>
              <ChevronRight aria-hidden="true" size={16} />
            </button>
          ))}
        </div>
      )}
      {children}
    </PipelinePanel>
  )
}
