import { supabase } from '@/lib/supabase'
import { toFunctionError } from '@/lib/functionErrors'
import { decodeFeedText } from '@/lib/feedText'

export type WorkspacePodcastCatalogContactFilter = 'all' | 'any' | 'verified' | 'free' | 'direct' | 'none'
/** MillionVerifier's answer for the show's public address; null when not yet checked. */
export type WorkspacePodcastCatalogEmailVerification = 'ok' | 'catch_all' | 'unknown' | 'error'
export type WorkspacePodcastCatalogActivityFilter = 'active' | 'last_30_days' | 'last_90_days' | 'last_180_days' | 'last_year' | 'all'
export type WorkspacePodcastCatalogAudienceFilter = 'all' | 'under_10k' | '10k_50k' | '50k_250k' | '250k_1m' | '1m_plus' | '250k_plus'
export type WorkspacePodcastCatalogGuestsFilter = 'all' | 'yes' | 'no'
/** Whether Podscan research data (recent episodes, usually a transcript) is saved on the show. */
export type WorkspacePodcastCatalogResearchFilter = 'all' | 'saved' | 'not_saved'
// Jev's tags: the lowest B2B fit a show must have, and whether junk feeds are listed.
export type WorkspacePodcastCatalogB2bFitFilter = 'all' | 'some' | 'good' | 'strong'
export type WorkspacePodcastCatalogJunkFilter = 'hide' | 'show'
export type { WorkspacePodcastFormat, WorkspacePodcastListener } from '@/lib/podcastTags'
export type WorkspacePodcastCatalogSort = 'best_fit' | 'relevance' | 'audience' | 'name' | 'recent' | 'community' | 'rating' | 'reach'

export interface WorkspacePodcastCatalogCategory {
  category_id?: string
  category_name: string
}

export interface WorkspacePodcastCatalogItem {
  podcast_id: string
  podcast_name: string
  podcast_description: string | null
  podcast_image_url: string | null
  podcast_url: string | null
  publisher_name: string | null
  host_name: string | null
  podcast_categories: Array<WorkspacePodcastCatalogCategory | string> | null
  episode_count: number | null
  itunes_rating: number | null
  spotify_rating: number | null
  audience_size: number | null
  podcast_reach_score: number | null
  language: string | null
  region: string | null
  website: string | null
  rss_feed: string | null
  last_posted_at: string | null
  is_active: boolean
  catalog_updated_at: string | null
  free_podscan_email: string | null
  /** Absent from older responses, which read as unchecked. */
  email_verification?: WorkspacePodcastCatalogEmailVerification | null
  direct_linkedin_url?: string | null
  direct_email: string | null
  direct_verified_at: string | null
  shortlist_uses: number
  workspace_uses: number
  /** Absent from responses before the CSV export migration (20261216000100). */
  takes_guests?: boolean | null
  format?: string | null
  research_saved_at?: string | null
}

export interface WorkspacePodcastCatalogSummary {
  total_podcasts: number
  active_podcasts: number
  podcasts_with_free_email: number
  podcasts_with_direct_email: number
  podcasts_used_in_shortlists: number
  shortlist_uses: number
  contributing_workspaces: number
  /** The latest time any show was pulled from Podscan. One date for the whole catalogue. */
  catalog_refreshed_at?: string | null
}

export interface WorkspacePodcastCatalogPage {
  workspace: { id: string; name: string }
  search_mode?: 'browse' | 'keyword' | 'hybrid'
  items: WorkspacePodcastCatalogItem[]
  categories: string[]
  /** Language and region codes the catalogue holds ("en", "us"), most common first. */
  languages?: string[]
  regions?: string[]
  pagination: {
    page: number
    page_size: number
    total: number
    total_pages: number
  }
  summary: WorkspacePodcastCatalogSummary
}

export interface WorkspacePodcastCatalogParams {
  search?: string
  /** Category codes joined by "|"; a show tagged with any of them matches. */
  category?: string
  /** Category codes joined by "|" to leave out. */
  excludeCategory?: string
  /** Comma-separated words or phrases; a show that mentions any of them is left out. */
  excludeTerms?: string
  b2bFit?: WorkspacePodcastCatalogB2bFitFilter
  /** Listener types joined by "|"; a show Jev tagged with any of them matches. */
  listeners?: string
  /** Formats joined by "|". */
  formats?: string
  junk?: WorkspacePodcastCatalogJunkFilter
  contact?: WorkspacePodcastCatalogContactFilter
  activity?: WorkspacePodcastCatalogActivityFilter
  audience?: WorkspacePodcastCatalogAudienceFilter
  guests?: WorkspacePodcastCatalogGuestsFilter
  research?: WorkspacePodcastCatalogResearchFilter
  language?: string
  region?: string
  sort?: WorkspacePodcastCatalogSort
  page?: number
  pageSize?: number
}

/** Feed text on one line: tags and entities gone, whitespace runs collapsed. */
function cleanFeedLine(value: string | null): string | null {
  if (typeof value !== 'string') return value
  return decodeFeedText(value).replace(/\s+/gu, ' ').trim()
}

/*
 * The category filter list is left as the catalog spells it, because the
 * filter sends the value back and the catalog matches it exactly; only its
 * label is cleaned, where it is shown.
 *
 * Catalogue rows are Podscan feed text, so names and descriptions arrive with
 * <p> tags and &amp; entities. Cleaned here, once, so the list, the cards, the
 * details dialog and the shortlist rows an add creates all read the same.
 */
function cleanCatalogItem(item: WorkspacePodcastCatalogItem): WorkspacePodcastCatalogItem {
  return {
    ...item,
    podcast_name: cleanFeedLine(item.podcast_name) || item.podcast_name,
    podcast_description: cleanFeedLine(item.podcast_description) || null,
    host_name: cleanFeedLine(item.host_name) || null,
    publisher_name: cleanFeedLine(item.publisher_name) || null,
    podcast_categories: Array.isArray(item.podcast_categories)
      ? item.podcast_categories.map((category) => (
        typeof category === 'string'
          ? cleanFeedLine(category)
          : { ...category, category_name: cleanFeedLine(category?.category_name ?? '') }
      ))
      : item.podcast_categories,
  }
}

/** The search and filters as both catalogue functions read them. */
function catalogFilterBody(params: WorkspacePodcastCatalogParams) {
  return {
    search: params.search?.trim() || undefined,
    category: params.category || undefined,
    contact: params.contact || 'all',
    activity: params.activity || 'active',
    audience: params.audience || 'all',
    guests: params.guests || 'all',
    // Only when set: a function build from before the filter refuses the key.
    ...(params.research && params.research !== 'all' ? { research: params.research } : {}),
    ...(params.excludeCategory ? { exclude_category: params.excludeCategory } : {}),
    ...(params.excludeTerms ? { exclude_terms: params.excludeTerms } : {}),
    ...(params.b2bFit && params.b2bFit !== 'all' ? { b2b_fit: params.b2bFit } : {}),
    ...(params.listeners ? { audiences: params.listeners } : {}),
    ...(params.formats ? { formats: params.formats } : {}),
    ...(params.junk === 'show' ? { junk: 'show' } : {}),
    language: params.language || undefined,
    region: params.region || undefined,
    sort: params.sort || 'best_fit',
  }
}

/**
 * One page of the catalogue. Pass the query's AbortSignal so a search that has
 * been typed past is cancelled instead of finishing and spending a request.
 */
export async function getWorkspacePodcastCatalog(
  workspaceId: string,
  params: WorkspacePodcastCatalogParams = {},
  signal?: AbortSignal,
): Promise<WorkspacePodcastCatalogPage> {
  const canonicalWorkspaceId = workspaceId.toLowerCase()
  const { data, error } = await supabase.functions.invoke('workspace-podcast-catalog', {
    body: {
      action: 'list',
      workspace_id: canonicalWorkspaceId,
      ...catalogFilterBody(params),
      page: params.page || 1,
      page_size: params.pageSize || 24,
    },
    signal,
  })
  if (error) throw await toFunctionError(error, 'The shared podcast database could not be loaded.')

  const response = data as WorkspacePodcastCatalogPage | null
  if (
    !response?.workspace
    || response.workspace.id !== canonicalWorkspaceId
    || !Array.isArray(response.items)
    || !Array.isArray(response.categories)
    || !response.pagination
    || !response.summary
  ) {
    throw new Error('The podcast database response did not match the workspace address.')
  }
  return { ...response, items: response.items.map(cleanCatalogItem) }
}

/** The most shows one export holds; the server refuses more. */
export const PODCAST_EXPORT_MAX_ROWS = 10_000
/** The most selected shows one export takes. */
export const PODCAST_EXPORT_MAX_SELECTED = 500

export interface WorkspacePodcastCatalogExport {
  /** The CSV, starting with a UTF-8 BOM so Excel reads accents correctly. */
  blob: Blob
  filename: string
  rowCount: number | null
}

const CSV_BOM = '\uFEFF'

function exportFilename(response: Response | undefined, fallback: string): string {
  const header = response?.headers.get('Content-Disposition') || ''
  const match = header.match(/filename="([^"]+)"/u)
  return match && /^[a-z0-9._-]+$/u.test(match[1]) ? match[1] : fallback
}

/**
 * The catalogue as CSV: the selected shows when podcastIds is given (any
 * search or page they came from), otherwise every show the search and filters
 * match, in the chosen sort. Owners and admins only; the server checks.
 */
export async function exportWorkspacePodcastCatalog(
  workspaceId: string,
  params: Omit<WorkspacePodcastCatalogParams, 'page' | 'pageSize'> = {},
  podcastIds?: string[],
): Promise<WorkspacePodcastCatalogExport> {
  const selected = Array.isArray(podcastIds)
  const { data, error, response } = await supabase.functions.invoke('workspace-podcast-catalog-export', {
    body: {
      workspace_id: workspaceId.toLowerCase(),
      ...catalogFilterBody(params),
      ...(selected ? { podcast_ids: podcastIds } : {}),
    },
  })
  if (error) throw await toFunctionError(error, 'The podcast export could not be created.')
  if (typeof data !== 'string') throw new Error('The podcast export did not return a CSV file.')

  // Reading the body as text drops the BOM; put it back for Excel.
  const csv = data.startsWith(CSV_BOM) ? data : `${CSV_BOM}${data}`
  const rowCountHeader = Number(response?.headers.get('X-Export-Row-Count') ?? Number.NaN)
  const day = new Date().toISOString().slice(0, 10)
  return {
    blob: new Blob([csv], { type: 'text/csv;charset=utf-8' }),
    filename: exportFilename(response, `podcasts-${selected ? 'selected' : 'all'}-${day}.csv`),
    rowCount: Number.isFinite(rowCountHeader) ? rowCountHeader : null,
  }
}
