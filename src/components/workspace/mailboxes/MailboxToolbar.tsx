import { useEffect, useRef } from 'react'
import { ArrowUpDown, Check, ChevronDown, Group, Search, SlidersHorizontal, X } from 'lucide-react'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import type { MailboxListState } from '@/hooks/useMailboxList'
import {
  MAILBOX_HOST_LABEL,
  MAILBOX_SORT_LABEL,
  type MailboxFilter,
  type MailboxGroupBy,
  type MailboxSortKey,
} from '@/lib/mailboxView'

const VIEWS: Array<{ key: MailboxFilter; label: string; short?: string }> = [
  { key: 'all', label: 'All mailboxes', short: 'All' },
  { key: 'attention', label: 'Needs attention', short: 'Issues' },
  { key: 'sending', label: 'Sending' },
  { key: 'unassigned', label: 'No client' },
]

const GROUP_LABELS: Record<Exclude<MailboxGroupBy, 'none'>, string> = {
  error: 'Error type',
  client: 'Client',
  batch: 'Batch tag',
}

const WARMUP_LABELS = { all: 'Any activity', on: 'Warming', off: 'Not warming' } as const

interface OptionProps {
  label: string
  current: boolean
  onSelect: () => void
}

const Option = ({ label, current, onSelect }: OptionProps) => (
  <DropdownMenuItem data-current={current} onSelect={onSelect}>
    <span className="mbx-crop">{label}</span>
    {current && <Check className="mbx-end" aria-hidden="true" />}
    {current && <span className="sr-only">, selected</span>}
  </DropdownMenuItem>
)

function isTyping(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  return target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)
}

/** The four views with their counts, then search, filters, grouping and sort. */
export const MailboxToolbar = ({ list }: { list: MailboxListState }) => {
  const searchRef = useRef<HTMLInputElement>(null)

  // "/" jumps to search from anywhere on the page that is not a field or an open dialog.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== '/' || event.ctrlKey || event.metaKey || event.altKey) return
      if (isTyping(event.target) || document.querySelector('[role="dialog"], [role="menu"]')) return
      event.preventDefault()
      searchRef.current?.focus()
      searchRef.current?.select()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [])

  const sortTitle = `Sort by ${MAILBOX_SORT_LABEL[list.sort.key]}, ${list.sort.direction === 'asc' ? 'ascending' : 'descending'}`
  return (
    <>
      <div className="mbx-tabs" role="group" aria-label="Mailbox views">
        {VIEWS.map((view) => (
          <button key={view.key} type="button" data-view={view.key} aria-pressed={list.filter === view.key} onClick={() => list.setFilter(view.key)}>
            {view.short
              ? <><span className="mbx-long">{view.label}</span><span className="mbx-short" aria-hidden="true">{view.short}</span></>
              : view.label}
            <span className="mbx-pill" data-alert={view.key === 'attention' && list.counts.attention > 0}>{list.counts[view.key].toLocaleString()}</span>
          </button>
        ))}
      </div>

      <div className="mbx-toolbar">
        <div className="mbx-search" role="search">
          <Search size={17} strokeWidth={1.75} aria-hidden="true" />
          <input
            ref={searchRef}
            value={list.search}
            onChange={(event) => list.setSearch(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Escape' && list.search) {
                event.stopPropagation()
                list.setSearch('')
              }
            }}
            placeholder="Search email, client, or batch"
            aria-label="Search email, client, or batch"
            aria-keyshortcuts="/"
            autoComplete="off"
            spellCheck={false}
          />
          {list.search
            ? <button type="button" aria-label="Clear search" onClick={() => { list.setSearch(''); searchRef.current?.focus() }}><X size={16} strokeWidth={1.75} aria-hidden="true" /></button>
            : <kbd aria-hidden="true">/</kbd>}
        </div>
        <div className="mbx-controls">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button type="button" className="mbx-btn mbx-outline" data-active={list.activeFilterCount > 0}>
                <SlidersHorizontal size={17} strokeWidth={1.75} aria-hidden="true" />Filters
                {list.activeFilterCount > 0 && <span className="mbx-pill">{list.activeFilterCount}</span>}
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" sideOffset={6} className="mbx-menu">
              {list.hosts.length > 0 && (
                <>
                  <DropdownMenuLabel className="mbx-menu-legend">Provider</DropdownMenuLabel>
                  <Option label="All providers" current={list.hostFilter === 'all'} onSelect={() => list.setHostFilter('all')} />
                  {list.hosts.map((host) => (
                    <Option key={host} label={MAILBOX_HOST_LABEL[host]} current={list.hostFilter === host} onSelect={() => list.setHostFilter(host)} />
                  ))}
                  <hr />
                </>
              )}
              <DropdownMenuLabel className="mbx-menu-legend">Warmup</DropdownMenuLabel>
              {(['all', 'on', 'off'] as const).map((value) => (
                <Option key={value} label={WARMUP_LABELS[value]} current={list.warmupFilter === value} onSelect={() => list.setWarmupFilter(value)} />
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button type="button" className="mbx-btn mbx-outline" data-active={list.groupBy !== 'none'} aria-label={list.groupBy === 'none' ? 'Group by' : `Grouped by ${GROUP_LABELS[list.groupBy]}`}>
                <Group size={17} strokeWidth={1.75} aria-hidden="true" />
                {list.groupBy === 'none' ? 'Group by' : GROUP_LABELS[list.groupBy]}
                <ChevronDown size={14} strokeWidth={1.75} aria-hidden="true" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" sideOffset={6} className="mbx-menu">
              <DropdownMenuLabel className="mbx-menu-legend">Group by</DropdownMenuLabel>
              <Option label="None" current={list.groupBy === 'none'} onSelect={() => list.setGroupBy('none')} />
              {(Object.keys(GROUP_LABELS) as Array<keyof typeof GROUP_LABELS>).map((key) => (
                <Option key={key} label={GROUP_LABELS[key]} current={list.groupBy === key} onSelect={() => list.setGroupBy(key)} />
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button type="button" className="mbx-btn mbx-outline mbx-icon" data-active={!list.isDefaultSort} aria-label={sortTitle} title={sortTitle}>
                <ArrowUpDown size={17} strokeWidth={1.75} aria-hidden="true" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" sideOffset={6} className="mbx-menu">
              <DropdownMenuLabel className="mbx-menu-legend">Sort by</DropdownMenuLabel>
              {(Object.keys(MAILBOX_SORT_LABEL) as MailboxSortKey[]).map((key) => (
                <Option key={key} label={MAILBOX_SORT_LABEL[key]} current={list.sort.key === key} onSelect={() => list.setSort({ key, direction: list.sort.direction })} />
              ))}
              <hr />
              <Option label="Ascending" current={list.sort.direction === 'asc'} onSelect={() => list.setSort({ key: list.sort.key, direction: 'asc' })} />
              <Option label="Descending" current={list.sort.direction === 'desc'} onSelect={() => list.setSort({ key: list.sort.key, direction: 'desc' })} />
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      {list.activeFilterCount > 0 && (
        <div className="mbx-applied">
          {list.hostFilter !== 'all' && (
            <button type="button" onClick={() => list.setHostFilter('all')} aria-label={`Remove filter: ${MAILBOX_HOST_LABEL[list.hostFilter]}`}>
              {MAILBOX_HOST_LABEL[list.hostFilter]}<X size={14} strokeWidth={1.75} aria-hidden="true" />
            </button>
          )}
          {list.warmupFilter !== 'all' && (
            <button type="button" onClick={() => list.setWarmupFilter('all')} aria-label={`Remove filter: ${WARMUP_LABELS[list.warmupFilter]}`}>
              {WARMUP_LABELS[list.warmupFilter]}<X size={14} strokeWidth={1.75} aria-hidden="true" />
            </button>
          )}
          <button type="button" onClick={list.clearSecondaryFilters}>Clear filters</button>
        </div>
      )}
    </>
  )
}
