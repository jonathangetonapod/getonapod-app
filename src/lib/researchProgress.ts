import { PROMPT_VARIABLES } from '@/lib/promptVariables'

/**
 * Whether a research run is still running, or only says it is.
 *
 * The run writes its progress as it advances and writes a terminal status when
 * it finishes or fails. A run that dies without reaching either — an edge
 * function timeout, or a redeploy killing an invocation mid-flight — leaves the
 * record saying "running" forever, and the modal spun on it for two days with
 * nothing on the other end. The backend already knew better: it treats a lock
 * this stale as reclaimable and lets a fresh run take it. Only the screen
 * believed the record.
 */

/**
 * Mirrors RESEARCH_STALE_LOCK_MS in workspace-client-shortlist/index.ts, which
 * is the point at which the backend lets a new run take the lock. The campaign
 * edge contract asserts the two still agree.
 */
export const RESEARCH_LOCK_STALE_AFTER_MS = 3 * 60 * 1000

/**
 * Deliberately later than the lock expiry, and derived from it so the two move
 * together.
 *
 * These two thresholds answer different questions. The backend's decides
 * whether a second run may start, judged on server time against a server
 * timestamp. This one decides whether to keep showing a spinner, judged on the
 * BROWSER's clock against that same server timestamp — so a viewer whose clock
 * runs minutes fast would declare a genuinely live run dead at parity, and the
 * cost of that is telling someone their working run has stopped. The cost in
 * the other direction is a spinner that takes a few more minutes to give up.
 */
export const RESEARCH_UI_STALE_AFTER_MS = RESEARCH_LOCK_STALE_AFTER_MS * 3

export interface ResearchProgressRecord {
  status?: string | null
  updated_at?: string | null
}

/** The statuses that claim work is still happening. */
const ACTIVE_STATUSES = new Set(['queued', 'running'])

/**
 * True when the record claims to be working but has not been written to for
 * longer than a live run ever goes quiet.
 *
 * A record with no timestamp is NOT called stale: it cannot be aged, and
 * guessing would turn an unparseable field into a false "your run stopped".
 */
export function isResearchRunStale(
  progress: ResearchProgressRecord | null | undefined,
  nowMs: number = Date.now(),
): boolean {
  if (!progress || !ACTIVE_STATUSES.has(String(progress.status))) return false
  if (typeof progress.updated_at !== 'string' || progress.updated_at.trim() === '') return false
  const writtenAt = Date.parse(progress.updated_at)
  if (Number.isNaN(writtenAt)) return false
  return nowMs - writtenAt > RESEARCH_UI_STALE_AFTER_MS
}

/** Client columns a research stage can be blocked on, and that the operator can fill in place. */
export type ClientResearchField = 'bio' | 'linkedin_url' | 'website'

/** Prompt-variable ids (from the server's field registry) mapped to the client column behind each. */
const CLIENT_RESEARCH_FIELDS: Record<string, ClientResearchField> = {
  client_bio: 'bio',
  client_linkedin_url: 'linkedin_url',
  client_website: 'website',
}

export const CLIENT_RESEARCH_FIELD_LABELS: Record<ClientResearchField, string> = {
  bio: 'Client bio and positioning',
  linkedin_url: 'Client LinkedIn',
  website: 'Client website',
}

export interface BlockedResearchRecord {
  status?: string | null
  missing_fields?: unknown
}

/**
 * The client fields a blocked run is waiting on. Empty when the run is not
 * blocked, or is blocked only on fields that are not client profile columns.
 */
export function blockedClientFields(progress: BlockedResearchRecord | null | undefined): ClientResearchField[] {
  if (progress?.status !== 'blocked' || !Array.isArray(progress.missing_fields)) return []
  const fields = progress.missing_fields
    .map((id) => (typeof id === 'string' ? CLIENT_RESEARCH_FIELDS[id] : undefined))
    .filter((field): field is ClientResearchField => Boolean(field))
  return (['bio', 'linkedin_url', 'website'] as const).filter((field) => fields.includes(field))
}

/**
 * Every other field a blocked run is waiting on: what the show itself lacks.
 * These can be run without, because not every show has them.
 */
export function blockedPodcastFields(progress: BlockedResearchRecord | null | undefined): string[] {
  if (progress?.status !== 'blocked' || !Array.isArray(progress.missing_fields)) return []
  return progress.missing_fields
    .filter((id): id is string => typeof id === 'string' && PROMPT_VARIABLES.find((variable) => variable.id === id)?.group !== 'client')
}

/** "Podcast URL", "Podcast URL and Show website" — by the names the prompt editor shows. */
export function describePodcastFields(ids: readonly string[]): string {
  const names = ids.map((id) => PROMPT_VARIABLES.find((variable) => variable.id === id)?.label ?? id)
  return names.length <= 1 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
}

const CLIENT_RESEARCH_FIELD_NAMES: Record<ClientResearchField, string> = {
  bio: 'bio',
  linkedin_url: 'LinkedIn URL',
  website: 'website',
}

/** "bio", "bio and website", "bio, LinkedIn URL and website" — for use mid-sentence. */
export function describeClientFields(fields: readonly ClientResearchField[]): string {
  const names = fields.map((field) => CLIENT_RESEARCH_FIELD_NAMES[field])
  return names.length <= 1 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
}

/** Shared by the batch panel's pre-start check and the client info form, so a save refreshes both. */
export const clientResearchInfoQueryKey = (workspaceId: string, clientId: string) =>
  ['client-research-info', workspaceId, clientId] as const
