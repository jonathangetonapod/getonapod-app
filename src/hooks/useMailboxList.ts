import { useEffect, useMemo, useState } from 'react'
import {
  DEFAULT_MAILBOX_SORT,
  groupMailboxes,
  inClientScope,
  mailboxHost,
  mailboxId,
  mailboxOverview,
  matchesFilter,
  matchesHost,
  matchesSearch,
  matchesWarmup,
  pageGroups,
  paginate,
  sortMailboxes,
  type MailboxFilter,
  type MailboxGroupBy,
  type MailboxHost,
  type MailboxHostFilter,
  type MailboxSort,
  type MailboxSortKey,
  type MailboxWarmupFilter,
} from '@/lib/mailboxView'
import type { WorkspaceMailboxAccount } from '@/services/workspaceCampaigns'

export const DEFAULT_MAILBOX_PAGE_SIZE = 50
export const MAILBOX_PAGE_SIZES = [25, 50, 100, 200] as const

const PAGE_SIZE_STORAGE_KEY = 'goap:mailboxes:page-size'
/** Columns whose first click shows the largest value first. */
const DESCENDING_FIRST = new Set<MailboxSortKey>(['health', 'sent', 'warmup'])

function readPageSize(): number {
  try {
    const saved = Number(window.localStorage.getItem(PAGE_SIZE_STORAGE_KEY))
    return (MAILBOX_PAGE_SIZES as readonly number[]).includes(saved) ? saved : DEFAULT_MAILBOX_PAGE_SIZE
  } catch {
    return DEFAULT_MAILBOX_PAGE_SIZE
  }
}

function writePageSize(value: number): void {
  try {
    window.localStorage.setItem(PAGE_SIZE_STORAGE_KEY, String(value))
  } catch {
    // The choice still applies for this visit when storage is unavailable.
  }
}

/**
 * The view state of the mailbox list: which client it is scoped to, what is
 * searched, filtered, sorted, grouped and paged, and the rows that follow.
 *
 * The overview and the four view counts come from every mailbox in the client
 * scope; search, the view and the filters only narrow the list below them.
 *
 * The selection is only ever rows on screen. Anything that changes which rows
 * those are (search, view, filter, sort, grouping, a folded group, the page,
 * the client scope) clears it, so a bulk action can never reach a mailbox the
 * operator cannot see.
 */
export const useMailboxList = (accounts: WorkspaceMailboxAccount[], scopeClientId: string | null = null) => {
  const [search, setSearchValue] = useState('')
  const [filter, setFilterValue] = useState<MailboxFilter>('all')
  const [hostFilter, setHostFilterValue] = useState<MailboxHostFilter>('all')
  const [warmupFilter, setWarmupFilterValue] = useState<MailboxWarmupFilter>('all')
  const [groupBy, setGroupByValue] = useState<MailboxGroupBy>('none')
  const [sort, setSortValue] = useState<MailboxSort>(DEFAULT_MAILBOX_SORT)
  const [page, setPageValue] = useState(1)
  const [pageSize, setPageSizeValue] = useState(readPageSize)
  const [selected, setSelected] = useState<Set<string>>(() => new Set())
  const [folded, setFolded] = useState<Set<string>>(() => new Set())

  const resetView = () => {
    setPageValue(1)
    setSelected(new Set())
    setFolded(new Set())
  }

  // A different client is a different list: nothing chosen in the old one carries over.
  useEffect(() => {
    setPageValue(1)
    setSelected(new Set())
    setFolded(new Set())
  }, [scopeClientId])

  const scoped = useMemo(
    () => accounts.filter((account) => inClientScope(account, scopeClientId)),
    [accounts, scopeClientId],
  )
  const overview = useMemo(() => mailboxOverview(scoped), [scoped])
  const counts = useMemo<Record<MailboxFilter, number>>(() => ({
    all: scoped.length,
    attention: overview.blockedIds.length,
    sending: overview.sending,
    unassigned: overview.unassigned,
  }), [overview, scoped.length])
  // Only hosts the platform actually reported; with none, there is no host filter to offer.
  const hosts = useMemo(
    () => (['google', 'microsoft', 'other'] as MailboxHost[])
      .filter((host) => scoped.some((account) => mailboxHost(account) === host)),
    [scoped],
  )

  const filtered = useMemo(() => sortMailboxes(
    scoped.filter((account) => matchesFilter(account, filter)
      && matchesSearch(account, search)
      && matchesHost(account, hostFilter)
      && matchesWarmup(account, warmupFilter)),
    sort,
  ), [scoped, filter, search, hostFilter, warmupFilter, sort])
  const groups = useMemo(() => groupMailboxes(filtered, groupBy), [filtered, groupBy])
  // Clamped, so a page that empties when rows leave the view falls back to the last one.
  const pageInfo = paginate(filtered, page, pageSize)
  const slices = useMemo(
    () => pageGroups(groups, pageInfo.page, pageSize),
    [groups, pageInfo.page, pageSize],
  )
  const visibleRows = slices.flatMap((slice) => (folded.has(slice.key) ? [] : slice.accounts))

  const setMany = (ids: string[], on: boolean) => setSelected((current) => {
    const next = new Set(current)
    for (const id of ids) {
      if (on) next.add(id)
      else next.delete(id)
    }
    return next
  })
  // Only rows still on screen: a refresh or a save can move a selected mailbox out of the view.
  const selectedAccounts = visibleRows.filter((account) => selected.has(mailboxId(account)))
  const allVisibleSelected = visibleRows.length > 0 && selectedAccounts.length === visibleRows.length
  const someVisibleSelected = selectedAccounts.length > 0

  const activeFilterCount = Number(hostFilter !== 'all') + Number(warmupFilter !== 'all')

  return {
    scoped,
    overview,
    counts,
    hosts,
    search,
    setSearch: (value: string) => { setSearchValue(value); resetView() },
    filter,
    setFilter: (value: MailboxFilter) => { setFilterValue(value); resetView() },
    hostFilter,
    setHostFilter: (value: MailboxHostFilter) => { setHostFilterValue(value); resetView() },
    warmupFilter,
    setWarmupFilter: (value: MailboxWarmupFilter) => { setWarmupFilterValue(value); resetView() },
    activeFilterCount,
    clearSecondaryFilters: () => { setHostFilterValue('all'); setWarmupFilterValue('all'); resetView() },
    groupBy,
    setGroupBy: (value: MailboxGroupBy) => { setGroupByValue(value); resetView() },
    /** Back to every mailbox in the scope, default order. */
    clearFilters: () => {
      setSearchValue('')
      setFilterValue('all')
      setHostFilterValue('all')
      setWarmupFilterValue('all')
      resetView()
    },
    sort,
    isDefaultSort: sort.key === DEFAULT_MAILBOX_SORT.key && sort.direction === DEFAULT_MAILBOX_SORT.direction,
    toggleSort: (key: MailboxSortKey) => {
      setSortValue((current) => (current.key === key
        ? { key, direction: current.direction === 'asc' ? 'desc' : 'asc' }
        : { key, direction: DESCENDING_FIRST.has(key) ? 'desc' : 'asc' }))
      resetView()
    },
    setSort: (value: MailboxSort) => { setSortValue(value); resetView() },
    page: pageInfo.page,
    pageCount: pageInfo.pageCount,
    setPage: (value: number) => { setPageValue(value); setSelected(new Set()); setFolded(new Set()) },
    pageSize,
    setPageSize: (value: number) => { setPageSizeValue(value); writePageSize(value); resetView() },
    filtered,
    slices,
    visibleRows,
    isFolded: (key: string) => folded.has(key),
    toggleFold: (key: string) => {
      setFolded((current) => {
        const next = new Set(current)
        if (next.has(key)) next.delete(key)
        else next.add(key)
        return next
      })
      setSelected(new Set())
    },
    isSelected: (id: string) => selected.has(id),
    setSelectedOne: (id: string, on: boolean) => setMany([id], on),
    setMany,
    selectAllVisible: (on: boolean) => setSelected(on ? new Set(visibleRows.map(mailboxId)) : new Set()),
    clearSelection: () => setSelected(new Set()),
    selectedAccounts,
    allVisibleSelected,
    someVisibleSelected,
  }
}

export type MailboxListState = ReturnType<typeof useMailboxList>
