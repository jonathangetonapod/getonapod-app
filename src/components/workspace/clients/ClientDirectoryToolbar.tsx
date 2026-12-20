import { useEffect, useRef } from 'react'
import { ArrowDownWideNarrow, Check, LayoutGrid, List, Search, SlidersHorizontal, X } from 'lucide-react'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import {
  CLIENT_BRIEF_STAGE_LABELS,
  CLIENT_DIRECTORY_VIEW_LABELS,
  CLIENT_DIRECTORY_VIEWS,
  CLIENT_SORT_LABELS,
  type ClientBriefStage,
  type ClientDirectoryView,
  type ClientListSort,
} from '@/lib/clientListView'

interface ClientDirectoryToolbarProps {
  view: ClientDirectoryView
  counts: Record<ClientDirectoryView, number>
  search: string
  stage: ClientBriefStage
  activeOnly: boolean
  sort: ClientListSort
  layout: 'list' | 'grid'
  onView: (view: ClientDirectoryView) => void
  onSearch: (search: string) => void
  onStage: (stage: ClientBriefStage) => void
  onActiveOnly: (activeOnly: boolean) => void
  onSort: (sort: ClientListSort) => void
  onLayout: (layout: 'list' | 'grid') => void
}

interface OptionProps {
  label: string
  selected: boolean
  onSelect: () => void
}

const Option = ({ label, selected, onSelect }: OptionProps) => (
  <DropdownMenuItem className="cdir-option" data-current={selected} onSelect={onSelect}>
    {label}
    {selected && <Check aria-hidden="true" className="cdir-tick" />}
    {selected && <span className="sr-only">, selected</span>}
  </DropdownMenuItem>
)

const typingInto = (target: EventTarget | null) => target instanceof HTMLElement
  && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))

/** The directory's tabs, search, filters, sort and list/grid toggle, with chips for what is applied. */
export const ClientDirectoryToolbar = ({
  view, counts, search, stage, activeOnly, sort, layout,
  onView, onSearch, onStage, onActiveOnly, onSort, onLayout,
}: ClientDirectoryToolbarProps) => {
  const searchRef = useRef<HTMLInputElement>(null)
  const filterCount = Number(stage !== 'any') + Number(activeOnly)

  // "/" jumps to search from anywhere that is not a text field or a dialog.
  useEffect(() => {
    const focusSearch = (event: KeyboardEvent) => {
      if (event.key !== '/' || event.ctrlKey || event.metaKey || event.altKey) return
      if (typingInto(event.target) || document.querySelector('[role="dialog"], [role="menu"]')) return
      event.preventDefault()
      searchRef.current?.focus()
    }
    document.addEventListener('keydown', focusSearch)
    return () => document.removeEventListener('keydown', focusSearch)
  }, [])

  const stages = (Object.keys(CLIENT_BRIEF_STAGE_LABELS) as ClientBriefStage[])
    // Nothing in Needs brief is ready.
    .filter((candidate) => !(view === 'needs-brief' && candidate === 'ready'))

  return (
    <>
      <div className="cdir-tabs" role="group" aria-label="Client views">
        {CLIENT_DIRECTORY_VIEWS.map((candidate) => (
          <button
            key={candidate}
            type="button"
            className={candidate === view ? 'cdir-selected' : undefined}
            aria-pressed={candidate === view}
            onClick={() => onView(candidate)}
          >
            {CLIENT_DIRECTORY_VIEW_LABELS[candidate]}
            <span className="cdir-pill">{counts[candidate]}</span>
          </button>
        ))}
      </div>

      <div className="cdir-toolbar">
        <label className="cdir-search">
          <Search aria-hidden="true" size={18} />
          <input
            ref={searchRef}
            type="text"
            value={search}
            aria-label="Search clients"
            placeholder="Search clients, contacts, or emails"
            autoComplete="off"
            onChange={(event) => onSearch(event.target.value)}
            onKeyDown={(event) => {
              if (event.key !== 'Escape') return
              onSearch('')
              event.currentTarget.blur()
            }}
          />
          {search
            ? (
              <button type="button" aria-label="Clear search" onClick={() => { onSearch(''); searchRef.current?.focus() }}>
                <X aria-hidden="true" size={16} />
              </button>
            )
            : <kbd aria-hidden="true">/</kbd>}
        </label>

        <div className="cdir-controls">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button type="button" className={filterCount ? 'cdir-btn cdir-outline cdir-active' : 'cdir-btn cdir-outline'}>
                <SlidersHorizontal aria-hidden="true" size={17} />
                Filters{filterCount ? ` · ${filterCount}` : ''}
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" sideOffset={6} collisionPadding={8} className="cdir-menu">
              {view === 'all' && (
                <>
                  <DropdownMenuLabel className="cdir-menu-legend">Status</DropdownMenuLabel>
                  <Option label="All statuses" selected={!activeOnly} onSelect={() => onActiveOnly(false)} />
                  <Option label="Active only" selected={activeOnly} onSelect={() => onActiveOnly(true)} />
                  <DropdownMenuSeparator />
                </>
              )}
              <DropdownMenuLabel className="cdir-menu-legend">Host brief</DropdownMenuLabel>
              {stages.map((candidate) => (
                <Option key={candidate} label={CLIENT_BRIEF_STAGE_LABELS[candidate]} selected={candidate === stage} onSelect={() => onStage(candidate)} />
              ))}
            </DropdownMenuContent>
          </DropdownMenu>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                className={sort !== 'status' ? 'cdir-btn cdir-outline cdir-active' : 'cdir-btn cdir-outline'}
                title={CLIENT_SORT_LABELS[sort]}
                aria-label={`Sort, ${CLIENT_SORT_LABELS[sort]}`}
              >
                <ArrowDownWideNarrow aria-hidden="true" size={17} />Sort
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" sideOffset={6} collisionPadding={8} className="cdir-menu">
              <DropdownMenuLabel className="cdir-menu-legend">Sort by</DropdownMenuLabel>
              {(Object.keys(CLIENT_SORT_LABELS) as ClientListSort[]).map((candidate) => (
                <Option key={candidate} label={CLIENT_SORT_LABELS[candidate]} selected={candidate === sort} onSelect={() => onSort(candidate)} />
              ))}
            </DropdownMenuContent>
          </DropdownMenu>

          <div className="cdir-segment" role="group" aria-label="Layout">
            <button type="button" className={layout === 'list' ? 'cdir-active' : undefined} aria-label="List view" title="List view" aria-pressed={layout === 'list'} onClick={() => onLayout('list')}>
              <List aria-hidden="true" size={17} />
            </button>
            <button type="button" className={layout === 'grid' ? 'cdir-active' : undefined} aria-label="Grid view" title="Grid view" aria-pressed={layout === 'grid'} onClick={() => onLayout('grid')}>
              <LayoutGrid aria-hidden="true" size={17} />
            </button>
          </div>
        </div>
      </div>

      {(stage !== 'any' || activeOnly || sort !== 'status') && (
        <div className="cdir-chips">
          {stage !== 'any' && (
            <button type="button" aria-label={`Remove filter: ${CLIENT_BRIEF_STAGE_LABELS[stage]}`} onClick={() => onStage('any')}>
              {CLIENT_BRIEF_STAGE_LABELS[stage]}<X aria-hidden="true" size={14} />
            </button>
          )}
          {activeOnly && (
            <button type="button" aria-label="Remove filter: Active only" onClick={() => onActiveOnly(false)}>
              Active only<X aria-hidden="true" size={14} />
            </button>
          )}
          {sort !== 'status' && (
            <button type="button" aria-label={`Remove sort: ${CLIENT_SORT_LABELS[sort]}`} onClick={() => onSort('status')}>
              {CLIENT_SORT_LABELS[sort]}<X aria-hidden="true" size={14} />
            </button>
          )}
          <button type="button" className="cdir-chip-reset" onClick={() => { onStage('any'); onActiveOnly(false); onSort('status') }}>Reset</button>
        </div>
      )}
    </>
  )
}
