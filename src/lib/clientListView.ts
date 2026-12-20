import type { WorkspaceClient } from '@/services/clients'

/** The four tabs over the directory. Counts overlap: a paused client is in All and in Paused. */
export type ClientDirectoryView = 'all' | 'needs-brief' | 'paused' | 'archived'
export type ClientBriefStage = 'any' | 'not-started' | 'in-progress' | 'ready'
export type ClientListSort = 'status' | 'name' | 'name-desc' | 'brief' | 'updated'
export type ClientNextStep = 'start-brief' | 'finish-brief' | 'pipeline' | 'resume' | 'restore'

export const CLIENT_DIRECTORY_VIEWS: ClientDirectoryView[] = ['all', 'needs-brief', 'paused', 'archived']

export const CLIENT_DIRECTORY_VIEW_LABELS: Record<ClientDirectoryView, string> = {
  all: 'All clients',
  'needs-brief': 'Needs brief',
  paused: 'Paused',
  archived: 'Archived',
}

export const CLIENT_BRIEF_STAGE_LABELS: Record<ClientBriefStage, string> = {
  any: 'All briefs',
  'not-started': 'Not started',
  'in-progress': 'In progress',
  ready: 'Ready',
}

export const CLIENT_SORT_LABELS: Record<ClientListSort, string> = {
  status: 'Active first',
  name: 'Name A–Z',
  'name-desc': 'Name Z–A',
  brief: 'Least complete',
  updated: 'Recently updated',
}

/** The stored lifecycle state as the directory words it: "churned" reads as Archived. */
export const CLIENT_STATUS_LABELS: Record<WorkspaceClient['status'], string> = {
  active: 'Active',
  paused: 'Paused',
  churned: 'Archived',
}

// Active work first; archived clients sit at the bottom, never between active ones.
const STATUS_RANK: Record<WorkspaceClient['status'], number> = { active: 0, paused: 1, churned: 2 }

type ListClient = Pick<WorkspaceClient, 'name' | 'status' | 'email' | 'contact_person' | 'website' | 'updated_at'> & {
  ai_sdr_profile_ready?: boolean
  ai_sdr_profile_completed_fields?: number | null
  ai_sdr_profile_total_fields?: number | null
  host_brief?: { approved_required: number; total_required: number; ready: boolean } | null
}

export interface ClientBriefProgress {
  done: number
  total: number
  ready: boolean
}

/**
 * Where a client's host brief stands, as the client record counts it: required
 * sections approved. An older function build sends no such summary, so the
 * filled-field count stands in.
 */
export function clientBriefProgress(client: ListClient): ClientBriefProgress {
  if (client.host_brief) {
    return { done: client.host_brief.approved_required, total: client.host_brief.total_required, ready: client.host_brief.ready }
  }
  const total = client.ai_sdr_profile_total_fields || 6
  const ready = Boolean(client.ai_sdr_profile_ready)
  return { done: ready ? total : Math.min(total, client.ai_sdr_profile_completed_fields || 0), total, ready }
}

/** An active client whose brief is not ready. Paused and archived clients never count. */
export function clientNeedsBrief(client: ListClient): boolean {
  return client.status === 'active' && !clientBriefProgress(client).ready
}

export function clientInDirectoryView(client: ListClient, view: ClientDirectoryView): boolean {
  if (view === 'needs-brief') return clientNeedsBrief(client)
  if (view === 'paused') return client.status === 'paused'
  if (view === 'archived') return client.status === 'churned'
  return client.status !== 'churned'
}

export function clientDirectoryCounts(clients: ListClient[]): Record<ClientDirectoryView, number> {
  return CLIENT_DIRECTORY_VIEWS.reduce((counts, view) => {
    counts[view] = clients.filter((client) => clientInDirectoryView(client, view)).length
    return counts
  }, {} as Record<ClientDirectoryView, number>)
}

/** The one action a row offers. */
export function clientNextStep(client: ListClient): ClientNextStep {
  if (client.status === 'churned') return 'restore'
  if (client.status === 'paused') return 'resume'
  const brief = clientBriefProgress(client)
  if (brief.ready) return 'pipeline'
  return brief.done > 0 ? 'finish-brief' : 'start-brief'
}

function matchesStage(client: ListClient, stage: ClientBriefStage): boolean {
  if (stage === 'any') return true
  const brief = clientBriefProgress(client)
  if (stage === 'ready') return brief.ready
  if (stage === 'not-started') return !brief.ready && brief.done === 0
  return !brief.ready && brief.done > 0
}

const byName = (left: ListClient, right: ListClient) => left.name.localeCompare(right.name, undefined, { sensitivity: 'base' })

const briefFraction = (client: ListClient) => {
  const brief = clientBriefProgress(client)
  return brief.ready ? 1 : brief.done / brief.total
}

export interface ClientDirectoryQuery {
  view: ClientDirectoryView
  search: string
  stage: ClientBriefStage
  activeOnly: boolean
  sort: ClientListSort
}

/** The directory: one tab, searched by every word typed, filtered, then sorted. */
export function clientListView<T extends ListClient>(clients: T[], query: ClientDirectoryQuery): T[] {
  const words = query.search.trim().toLowerCase().split(/\s+/u).filter(Boolean)
  return clients
    .filter((client) => clientInDirectoryView(client, query.view))
    .filter((client) => !query.activeOnly || client.status === 'active')
    .filter((client) => matchesStage(client, query.stage))
    .filter((client) => {
      if (!words.length) return true
      const haystack = [client.name, client.website, client.contact_person, client.email].filter(Boolean).join(' ').toLowerCase()
      return words.every((word) => haystack.includes(word))
    })
    .sort((left, right) => {
      if (query.sort === 'name') return byName(left, right)
      if (query.sort === 'name-desc') return byName(right, left)
      if (query.sort === 'updated') return (right.updated_at || '').localeCompare(left.updated_at || '') || byName(left, right)
      if (query.sort === 'brief') return briefFraction(left) - briefFraction(right) || STATUS_RANK[left.status] - STATUS_RANK[right.status] || byName(left, right)
      return STATUS_RANK[left.status] - STATUS_RANK[right.status] || byName(left, right)
    })
}

export const CLIENT_DIRECTORY_PAGE_SIZE = 8

/** Page numbers to offer: the first, the last and the ones beside the current page; 0 marks a gap. */
export function clientDirectoryPages(page: number, pageCount: number): number[] {
  const kept = Array.from({ length: pageCount }, (_, index) => index + 1)
    .filter((candidate) => Math.abs(candidate - page) < 2 || candidate === 1 || candidate === pageCount)
  return kept.flatMap((candidate, index) => (index > 0 && candidate - kept[index - 1] > 1 ? [0, candidate] : [candidate]))
}

/** Two letters for a client with no picture. */
export function clientInitials(name: string): string {
  return name.trim().split(/\s+/u).slice(0, 2).map((part) => part[0] || '').join('').toUpperCase() || '?'
}

const MARK_TINTS: Array<[string, string]> = [
  ['#ede8ff', '#5435bc'], ['#fce5d9', '#b4491f'], ['#dcebff', '#2a5cc0'], ['#d6f4ee', '#0b7c69'],
  ['#ffe99f', '#5c4a12'], ['#f5dfeb', '#9b2f5f'], ['#e1e8bf', '#566220'], ['#dbe0ff', '#3d4cc4'],
]

/** A steady background and text colour for a client's initials, from its name. */
export function clientMarkTint(name: string): { background: string; color: string } {
  let hash = 0
  for (const char of name) hash = (hash * 31 + char.codePointAt(0)!) % 9973
  const [background, color] = MARK_TINTS[hash % MARK_TINTS.length]
  return { background, color }
}
