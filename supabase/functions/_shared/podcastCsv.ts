/**
 * Podcast Database rows as CSV, for workspace-podcast-catalog-export.
 *
 * Raw values, not the page's formatting: 1100 rather than "1.1K", an ISO date
 * rather than "2 mo ago", and an empty cell, never "—" or "N/A", where the
 * catalogue has nothing. Text is cleaned of feed markup the same way the app
 * cleans it (decodeFeedText), so a name reads as it does on screen.
 */
import { decodeFeedText } from './promptVariables.ts'

/** Excel reads a file as UTF-8 only when it starts with this. */
export const CSV_BOM = '\uFEFF'
const LINE_END = '\r\n'

type Cell = string | number | boolean | null | undefined
type Row = Record<string, unknown>

interface Column {
  header: string
  value: (row: Row) => Cell
}

function text(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const cleaned = decodeFeedText(value).replace(/\s+/gu, ' ').trim()
  return cleaned || null
}

/** A URL or address as stored: only trimmed, never decoded. */
function plain(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null
}

function finiteNumber(value: unknown): number | null {
  const number = typeof value === 'string' && value.trim() ? Number(value) : value
  return typeof number === 'number' && Number.isFinite(number) ? number : null
}

function rating(value: unknown): number | null {
  const number = finiteNumber(value)
  return number !== null && number > 0 && number <= 5 ? number : null
}

/** The day, as YYYY-MM-DD, of a stored timestamp. */
function isoDate(value: unknown): string | null {
  if (typeof value !== 'string' || !value.trim()) return null
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? null : date.toISOString().slice(0, 10)
}

/** The rating the page shows: Apple's when it has one, otherwise Spotify's. */
function shownRating(row: Row): { value: number; source: 'Apple' | 'Spotify' } | null {
  const apple = rating(row.itunes_rating)
  if (apple !== null) return { value: apple, source: 'Apple' }
  const spotify = rating(row.spotify_rating)
  return spotify !== null ? { value: spotify, source: 'Spotify' } : null
}

/**
 * The show's own inbox as the page labels it (podcastInboxStatus): confirmed
 * deliverable, catch-all, published but unconfirmed, or none.
 */
function inboxStatus(row: Row): string {
  if (!plain(row.free_podscan_email)) return 'not available'
  if (row.email_verification === 'ok') return 'deliverable'
  if (row.email_verification === 'catch_all') return 'catch-all'
  return 'public unverified'
}

function categories(row: Row): string | null {
  if (!Array.isArray(row.podcast_categories)) return null
  const names = row.podcast_categories
    .map((category) => text(typeof category === 'string' ? category : (category as Row | null)?.category_name))
    .filter((name): name is string => Boolean(name))
  return names.length ? [...new Set(names)].join('; ') : null
}

function yesNo(value: unknown): boolean | null {
  return typeof value === 'boolean' ? value : null
}

export const PODCAST_CSV_COLUMNS: readonly Column[] = [
  { header: 'Show name', value: (row) => text(row.podcast_name) },
  { header: 'Host name', value: (row) => text(row.host_name) },
  { header: 'Publisher', value: (row) => text(row.publisher_name) },
  { header: 'Audience (listeners)', value: (row) => finiteNumber(row.audience_size) },
  { header: 'Rating', value: (row) => shownRating(row)?.value },
  { header: 'Rating source', value: (row) => shownRating(row)?.source },
  { header: 'Reach score', value: (row) => finiteNumber(row.podcast_reach_score) },
  { header: 'Last episode date', value: (row) => isoDate(row.last_posted_at) },
  { header: 'Podcast inbox email', value: (row) => plain(row.free_podscan_email) },
  { header: 'Podcast inbox email status', value: inboxStatus },
  { header: 'Host email', value: (row) => plain(row.direct_email) },
  // Only verified host contacts are ever listed, so a host email is a verified one.
  { header: 'Host email verified', value: (row) => (plain(row.direct_email) ? Boolean(row.direct_verified_at) : null) },
  { header: 'Host LinkedIn URL', value: (row) => plain(row.direct_linkedin_url) },
  { header: 'Category', value: categories },
  { header: 'Language', value: (row) => plain(row.language) },
  { header: 'Region', value: (row) => plain(row.region) },
  { header: 'Show URL', value: (row) => plain(row.podcast_url) },
  { header: 'RSS feed URL', value: (row) => plain(row.rss_feed) },
  { header: 'Website', value: (row) => plain(row.website) },
  { header: 'Internal podcast ID', value: (row) => plain(row.podcast_id) },
  { header: 'Episode count', value: (row) => finiteNumber(row.episode_count) },
  { header: 'Takes guests', value: (row) => yesNo(row.takes_guests) },
  { header: 'Format', value: (row) => plain(row.format) },
  { header: 'Research data saved', value: (row) => Boolean(row.research_saved_at) },
  { header: 'Research saved date', value: (row) => isoDate(row.research_saved_at) },
]

/**
 * One cell, escaped. A text cell a spreadsheet would run as a formula (one
 * starting with =, +, -, @, a tab or a carriage return) gets a leading single
 * quote. Numbers and booleans are written by this module, never by a feed, so
 * they are left as they are.
 */
export function csvCell(value: Cell): string {
  if (value === null || value === undefined) return ''
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : ''
  if (typeof value === 'boolean') return value ? 'true' : 'false'
  let cell = value
  if (/^[=+\-@\t\r]/u.test(cell)) cell = `'${cell}`
  return /[",\r\n]/u.test(cell) ? `"${cell.replaceAll('"', '""')}"` : cell
}

export function csvLine(cells: Cell[]): string {
  return cells.map(csvCell).join(',') + LINE_END
}

/** The header line, with the BOM in front: the start of every export. */
export function podcastCsvHeader(): string {
  return CSV_BOM + csvLine(PODCAST_CSV_COLUMNS.map((column) => column.header))
}

export function podcastCsvRows(rows: Row[]): string {
  return rows.map((row) => csvLine(PODCAST_CSV_COLUMNS.map((column) => column.value(row)))).join('')
}

/**
 * podcasts-<search or "all" or "selected">-<YYYY-MM-DD>.csv, with the search
 * reduced to lower-case letters, digits and hyphens.
 */
export function podcastCsvFilename(search: string | null, selected: boolean, now = new Date()): string {
  const slug = (search ?? '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/gu, '')
    .replace(/[^a-z0-9]+/gu, '-')
    .replace(/^-+|-+$/gu, '')
    .slice(0, 40)
    .replace(/-+$/u, '')
  const label = selected ? 'selected' : slug || 'all'
  return `podcasts-${label}-${now.toISOString().slice(0, 10)}.csv`
}
