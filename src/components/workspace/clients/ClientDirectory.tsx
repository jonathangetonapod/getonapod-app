import { useEffect, useMemo, useState } from 'react'
import { ChevronLeft, ChevronRight, Plus, Search, Users } from 'lucide-react'
import { toast } from 'sonner'
import { ClientDetailsPanel } from '@/components/workspace/clients/ClientDetailsPanel'
import { ClientDirectoryList, type ClientDirectoryActions, type ClientPanelTab } from '@/components/workspace/clients/ClientDirectoryList'
import { ClientDirectoryToolbar } from '@/components/workspace/clients/ClientDirectoryToolbar'
import { useWorkingClientSelection } from '@/components/workspace/WorkingClientContext'
import {
  CLIENT_DIRECTORY_PAGE_SIZE,
  clientDirectoryCounts,
  clientDirectoryPages,
  clientListView,
  type ClientBriefStage,
  type ClientDirectoryView,
  type ClientListSort,
} from '@/lib/clientListView'
import { plural } from '@/lib/plural'
import type { WorkspaceClient } from '@/services/clients'

const LAYOUT_STORAGE_KEY = 'workspace-clients-layout-v1'

function readLayout(): 'list' | 'grid' {
  try {
    return window.localStorage.getItem(LAYOUT_STORAGE_KEY) === 'grid' ? 'grid' : 'list'
  } catch {
    return 'list'
  }
}

export interface ClientDirectoryProps {
  workspaceId: string
  scope: 'tenant' | 'platform'
  userId: string
  baseHref: string
  clients: WorkspaceClient[]
  canManage: boolean
  canOpenPortals: boolean
  busyClientId: string | null
  /** The tab on screen; it lives in the address so a link or a reload lands on it. */
  view: ClientDirectoryView
  onView: (view: ClientDirectoryView) => void
  /** The client open in the details panel, and which of its tabs; also in the address. */
  panelClientId: string | null
  panelTab: ClientPanelTab
  onOpenPanel: (client: WorkspaceClient, tab: ClientPanelTab) => void
  onClosePanel: () => void
  onAdd: () => void
  onEdit: (client: WorkspaceClient) => void
  onRemove: (client: WorkspaceClient) => void
  onSetStatus: (client: WorkspaceClient, status: WorkspaceClient['status']) => void
  onOpenPortal: (client: WorkspaceClient) => void
  onBriefSaved: () => Promise<unknown>
}

/**
 * The client directory under the page heading: tabs, search, filters, the
 * list or grid, paging and the details panel. Search, filters, sort and the
 * page all stay put while a client is inspected in the panel.
 */
export const ClientDirectory = ({
  workspaceId, scope, userId, baseHref, clients, canManage, canOpenPortals, busyClientId,
  view, onView, panelClientId, panelTab, onOpenPanel, onClosePanel,
  onAdd, onEdit, onRemove, onSetStatus, onOpenPortal, onBriefSaved,
}: ClientDirectoryProps) => {
  const { workingClientId, setWorkingClient } = useWorkingClientSelection()
  const [search, setSearch] = useState('')
  const [stage, setStage] = useState<ClientBriefStage>('any')
  const [activeOnly, setActiveOnly] = useState(false)
  const [sort, setSort] = useState<ClientListSort>('status')
  const [page, setPage] = useState(1)
  const [layout, setLayout] = useState<'list' | 'grid'>(readLayout)

  const counts = useMemo(() => clientDirectoryCounts(clients), [clients])
  const matching = useMemo(
    () => clientListView(clients, { view, search, stage, activeOnly, sort }),
    [clients, view, search, stage, activeOnly, sort],
  )
  const pageCount = Math.max(1, Math.ceil(matching.length / CLIENT_DIRECTORY_PAGE_SIZE))
  // Clamped rather than reset: a client leaving the last page (archived,
  // brief finished) should not throw the reader back to page one.
  const currentPage = Math.min(page, pageCount)
  const start = (currentPage - 1) * CLIENT_DIRECTORY_PAGE_SIZE
  const visible = matching.slice(start, start + CLIENT_DIRECTORY_PAGE_SIZE)

  // A new question starts on its first page.
  useEffect(() => {
    setPage(1)
  }, [view, search, stage, activeOnly, sort])

  const chooseLayout = (next: 'list' | 'grid') => {
    setLayout(next)
    try {
      window.localStorage.setItem(LAYOUT_STORAGE_KEY, next)
    } catch {
      // The choice still holds for this visit when storage is unavailable.
    }
  }

  // Each tab is its own question, as in the approved design.
  const chooseView = (next: ClientDirectoryView) => {
    setSearch('')
    setStage('any')
    setActiveOnly(false)
    onView(next)
  }

  const showAll = () => {
    setSort('status')
    chooseView('all')
  }

  const actions: ClientDirectoryActions = {
    canManage,
    canOpenPortals,
    workingClientId,
    busyClientId,
    detailHref: (client) => `${baseHref}/clients/${encodeURIComponent(client.id)}`,
    open: onOpenPanel,
    openPortal: onOpenPortal,
    edit: onEdit,
    remove: onRemove,
    setStatus: onSetStatus,
    setWorking: (client) => {
      setWorkingClient(client.id)
      toast.success(`Working on ${client.name}.`)
    },
  }

  const panelClient = panelClientId
    ? clients.find((client) => client.id.toLowerCase() === panelClientId) ?? null
    : null
  // A link to a client that has since been removed opens nothing.
  useEffect(() => {
    if (!panelClientId || panelClient) return
    toast.error('That client is no longer in this workspace.')
    onClosePanel()
  }, [onClosePanel, panelClient, panelClientId])

  const narrowed = Boolean(search.trim()) || stage !== 'any' || activeOnly

  return (
    <>
      {clients.length === 0 ? (
        <div className="cdir-empty cdir-empty-first">
          <Users aria-hidden="true" size={25} />
          <h3>No clients yet</h3>
          <small>Add the first client to start a shortlist.</small>
          {canManage && (
            <button type="button" className="cdir-btn cdir-outline" onClick={onAdd}><Plus aria-hidden="true" size={17} />Add client</button>
          )}
        </div>
      ) : (
        <>
          <ClientDirectoryToolbar
            view={view}
            counts={counts}
            search={search}
            stage={stage}
            activeOnly={activeOnly}
            sort={sort}
            layout={layout}
            onView={chooseView}
            onSearch={setSearch}
            onStage={setStage}
            onActiveOnly={setActiveOnly}
            onSort={setSort}
            onLayout={chooseLayout}
          />
          <p className="sr-only" role="status">{plural(matching.length, 'client')} found</p>

          {matching.length === 0 ? (
            <div className="cdir-empty">
              <Search aria-hidden="true" size={25} />
              <h3>{view === 'needs-brief' && !narrowed ? 'All active briefs are ready' : 'No matching clients'}</h3>
              <small>{narrowed ? 'Try a different name or clear your filters.' : 'There are no clients in this view.'}</small>
              <button type="button" className="cdir-btn cdir-outline" onClick={showAll}>Show all clients</button>
            </div>
          ) : (
            <>
              <ClientDirectoryList
                clients={visible}
                actions={actions}
                layout={layout}
                onToggleNameSort={() => setSort((current) => (current === 'name' ? 'name-desc' : 'name'))}
              />
              <div className="cdir-foot">
                <span>Showing {start + 1}–{start + visible.length} of {plural(matching.length, 'client')}</span>
                {pageCount > 1 && (
                  <nav className="cdir-pages" aria-label="Client pages">
                    <button type="button" className="cdir-btn cdir-outline" aria-label="Previous page" disabled={currentPage === 1} onClick={() => setPage(currentPage - 1)}>
                      <ChevronLeft aria-hidden="true" size={17} />
                    </button>
                    {clientDirectoryPages(currentPage, pageCount).map((candidate, index) => (
                      candidate === 0
                        ? <span key={`gap-${index}`} aria-hidden="true">…</span>
                        : (
                          <button
                            key={candidate}
                            type="button"
                            className={candidate === currentPage ? 'cdir-btn cdir-active' : 'cdir-btn'}
                            aria-label={`Page ${candidate}`}
                            aria-current={candidate === currentPage ? 'page' : undefined}
                            onClick={() => setPage(candidate)}
                          >
                            {candidate}
                          </button>
                        )
                    ))}
                    <button type="button" className="cdir-btn cdir-outline" aria-label="Next page" disabled={currentPage === pageCount} onClick={() => setPage(currentPage + 1)}>
                      <ChevronRight aria-hidden="true" size={17} />
                    </button>
                  </nav>
                )}
              </div>
            </>
          )}
        </>
      )}

      <ClientDetailsPanel
        workspaceId={workspaceId}
        scope={scope}
        userId={userId}
        baseHref={baseHref}
        client={panelClient}
        tab={panelTab}
        actions={actions}
        onTabChange={(tab) => panelClient && onOpenPanel(panelClient, tab)}
        onClose={onClosePanel}
        onBriefSaved={onBriefSaved}
      />
    </>
  )
}
