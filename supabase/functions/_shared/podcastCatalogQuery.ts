/**
 * The Podcast Database's search and filters, as a request body carries them.
 *
 * One reading for every caller of workspace_podcast_catalog_page_v3: the list
 * (workspace-podcast-catalog) and the CSV export
 * (workspace-podcast-catalog-export). An export therefore holds exactly the
 * shows the page lists for the same filters, and a filter added here reaches
 * both.
 */
import { HttpError, optionalString } from './workspaceAuth.ts'

// verified: a verified direct contact, or an address MillionVerifier confirmed.
const CONTACT_FILTERS = new Set(['all', 'any', 'free', 'direct', 'verified', 'none'])
const ACTIVITY_FILTERS = new Set(['active', 'last_30_days', 'last_90_days', 'last_180_days', 'last_year', 'all'])
// 250k_plus predates the 250K to 1M / 1M+ split and is kept for old addresses.
const AUDIENCE_FILTERS = new Set(['all', 'under_10k', '10k_50k', '50k_250k', '250k_1m', '1m_plus', '250k_plus'])
// Podscan's guest detection: 'yes' = takes guests, 'no' = not flagged as taking guests.
const GUEST_FILTERS = new Set(['all', 'yes', 'no'])
// Research data saved: Podscan episodes (and usually a transcript) already
// fetched and stored on the show, so researching it reuses them.
const RESEARCH_FILTERS = new Set(['all', 'saved', 'not_saved'])
// Jev's tags (20261104000300): B2B fit floor, audiences, formats, and whether junk is listed.
const B2B_FIT_FILTERS = new Set(['all', 'some', 'good', 'strong'])
const JUNK_FILTERS = new Set(['hide', 'show'])
const AUDIENCE_KEYS = new Set(['founders', 'executives', 'marketers', 'sales', 'investors', 'technical', 'healthcare', 'consumers'])
const FORMAT_KEYS = new Set(['interview', 'panel', 'solo', 'cohosts', 'news', 'narrative', 'brand', 'other'])
const SORT_OPTIONS = new Set(['best_fit', 'relevance', 'audience', 'name', 'recent', 'community', 'rating', 'reach'])
// Language and region codes as the catalogue stores them ("en", "us").
const LOCALE_CODE = /^[a-z]{2,3}(?:-[a-z0-9]{2,8})?$/u

/** The body keys parseCatalogFilters reads, for each caller's requireOnlyKeys. */
export const CATALOG_FILTER_KEYS = [
  'search',
  'category',
  'contact',
  'activity',
  'audience',
  'guests',
  'research',
  'exclude_category',
  'exclude_terms',
  'b2b_fit',
  'audiences',
  'formats',
  'junk',
  'language',
  'region',
  'sort',
] as const

export interface CatalogFilters {
  search: string | null
  category: string | null
  excludeCategory: string | null
  excludeTerms: string | null
  contact: string
  activity: string
  audience: string
  guests: string
  research: string
  b2bFit: string
  audiences: string | null
  formats: string | null
  junk: string
  language: string | null
  region: string | null
  sort: string
}

/** A "|"-joined list of known keys, or null. */
function optionalKeyList(value: unknown, field: string, keys: Set<string>): string | null {
  const text = optionalString(value, field, 200)
  if (!text) return null
  const parts = text.split('|')
  if (parts.some((part) => !keys.has(part))) throw new HttpError(400, 'INVALID_FIELD', `${field} is invalid`)
  return [...new Set(parts)].join('|')
}

function optionalChoice(
  value: unknown,
  field: string,
  choices: Set<string>,
  fallback: string,
): string {
  if (value === undefined || value === null || value === '') return fallback
  if (typeof value !== 'string' || !choices.has(value)) {
    throw new HttpError(400, 'INVALID_FIELD', `${field} is invalid`)
  }
  return value
}

function optionalLocaleCode(value: unknown, field: string): string | null {
  const code = optionalString(value, field, 16)?.toLowerCase() ?? null
  if (code !== null && !LOCALE_CODE.test(code)) {
    throw new HttpError(400, 'INVALID_FIELD', `${field} is invalid`)
  }
  return code
}

export function optionalInteger(
  value: unknown,
  field: string,
  fallback: number,
  minimum: number,
  maximum: number,
): number {
  if (value === undefined || value === null) return fallback
  if (!Number.isSafeInteger(value) || Number(value) < minimum || Number(value) > maximum) {
    throw new HttpError(400, 'INVALID_FIELD', `${field} is invalid`)
  }
  return Number(value)
}

/** Every filter the body carries, checked; anything unknown is a 400. */
export function parseCatalogFilters(body: Record<string, unknown>): CatalogFilters {
  const search = optionalString(body.search, 'search', 120)
  // Category choices joined by "|"; a show tagged with any of them matches.
  const category = optionalString(body.category, 'category', 2_000)
  // Left out: shows tagged with any of these categories ("|"), and shows that
  // mention any of these comma-separated words or phrases.
  const excludeCategory = optionalString(body.exclude_category, 'exclude_category', 2_000)
  const excludeTerms = optionalString(body.exclude_terms, 'exclude_terms', 300)
  if (excludeTerms && excludeTerms.split(',').length > 20) {
    throw new HttpError(400, 'INVALID_FIELD', 'exclude_terms is invalid')
  }
  const contact = optionalChoice(body.contact, 'contact', CONTACT_FILTERS, 'all')
  const activity = optionalChoice(body.activity, 'activity', ACTIVITY_FILTERS, 'active')
  const audience = optionalChoice(body.audience, 'audience', AUDIENCE_FILTERS, 'all')
  const guests = optionalChoice(body.guests, 'guests', GUEST_FILTERS, 'all')
  const research = optionalChoice(body.research, 'research', RESEARCH_FILTERS, 'all')
  const b2bFit = optionalChoice(body.b2b_fit, 'b2b_fit', B2B_FIT_FILTERS, 'all')
  const audiences = optionalKeyList(body.audiences, 'audiences', AUDIENCE_KEYS)
  const formats = optionalKeyList(body.formats, 'formats', FORMAT_KEYS)
  const junk = optionalChoice(body.junk, 'junk', JUNK_FILTERS, 'hide')
  const language = optionalLocaleCode(body.language, 'language')
  const region = optionalLocaleCode(body.region, 'region')
  const sort = optionalChoice(body.sort, 'sort', SORT_OPTIONS, 'best_fit')
  return {
    search, category, excludeCategory, excludeTerms, contact, activity, audience, guests,
    research, b2bFit, audiences, formats, junk, language, region, sort,
  }
}

/**
 * The filters as workspace_podcast_catalog_page_v3 arguments. The caller adds
 * the embedding and the page.
 */
export function catalogFilterRpcArgs(filters: CatalogFilters): Record<string, unknown> {
  const {
    search, category, excludeCategory, excludeTerms, contact, activity, audience, guests,
    research, b2bFit, audiences, formats, junk, language, region, sort,
  } = filters
  return {
    p_search: search,
    p_category: category,
    p_contact: contact,
    p_activity: activity,
    p_audience: audience,
    p_guests: guests,
    // Sent only when set, so the default list never depends on the
    // migration that added the parameter (20261104000100).
    ...(research !== 'all' ? { p_research: research } : {}),
    // The same for the exclusions (20261104000200).
    ...(excludeCategory ? { p_exclude_category: excludeCategory } : {}),
    ...(excludeTerms ? { p_exclude_terms: excludeTerms } : {}),
    // And for Jev's tags (20261104000400); junk is hidden unless asked for.
    ...(b2bFit !== 'all' ? { p_b2b_fit: b2bFit } : {}),
    ...(audiences ? { p_audiences: audiences } : {}),
    ...(formats ? { p_formats: formats } : {}),
    ...(junk !== 'hide' ? { p_junk: junk } : {}),
    p_language: language,
    p_region: region,
    p_sort: sort,
  }
}
