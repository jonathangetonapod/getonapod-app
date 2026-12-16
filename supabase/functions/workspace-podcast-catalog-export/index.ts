/**
 * Podcast Database CSV export.
 *
 * Two modes, one query: the selected shows (podcast_ids), or every show the
 * current search and filters match, across all pages, in the page's sort
 * order. Both read workspace_podcast_catalog_page_v3, the function the list
 * reads, with the filters parsed by the same shared code, so the file holds
 * exactly what the page lists.
 *
 * The catalogue is shared across workspaces, so the workspace check decides
 * who may read it, not which rows exist. Exporting is limited to owners and
 * admins (and platform admins in a tenant), the people the page lets select
 * and add shows, because a file of thousands of contacts is a different thing
 * from a page of 48. Every export is written to the workspace audit log.
 *
 * Rows are read 1,000 at a time and streamed out as they arrive, so memory
 * holds one batch. A match over 10,000 shows is refused before anything is
 * sent, while a clear error can still be returned.
 */
import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.39.3'

import { withLoadedCatalogContacts } from '../_shared/catalogContacts.ts'
import {
  CATALOG_FILTER_KEYS,
  catalogFilterRpcArgs,
  parseCatalogFilters,
} from '../_shared/podcastCatalogQuery.ts'
import { podcastCsvFilename, podcastCsvHeader, podcastCsvRows } from '../_shared/podcastCsv.ts'
import { isAddressSearch, isSemanticSearchEnabled, rememberedSearchEmbedding } from '../_shared/podcastSearch.ts'
import {
  errorResponse,
  HttpError,
  optionsResponse,
  parseJsonObject,
  requireAuthenticatedUser,
  requireOnlyKeys,
  requireUuid,
  requireWorkspaceFeatureAccess,
  responseHeaders,
  writeAudit,
} from '../_shared/workspaceAuth.ts'

const METHODS = ['POST'] as const
const MAX_EXPORT_ROWS = 10_000
const BATCH_SIZE = 1_000
const MAX_SELECTED = 500
// Podscan ids are short; anything else is not one.
const PODCAST_ID = /^[A-Za-z0-9_-]{1,64}$/u
const EXPORT_ROLES = new Set(['owner', 'admin', 'platform_admin'])

interface CatalogBatch {
  items: Array<Record<string, unknown>>
  total: number
}

function optionalPodcastIds(value: unknown): string[] | null {
  if (value === undefined || value === null) return null
  if (!Array.isArray(value) || value.length === 0 || value.length > MAX_SELECTED) {
    throw new HttpError(400, 'INVALID_FIELD', `podcast_ids must list 1 to ${MAX_SELECTED} shows`)
  }
  if (value.some((id) => typeof id !== 'string' || !PODCAST_ID.test(id))) {
    throw new HttpError(400, 'INVALID_FIELD', 'podcast_ids is invalid')
  }
  return [...new Set(value as string[])]
}

async function readBatch(
  admin: SupabaseClient,
  args: Record<string, unknown>,
  page: number,
): Promise<CatalogBatch> {
  const { data, error } = await admin.rpc('workspace_podcast_catalog_page_v3', {
    ...args,
    p_export: true,
    p_page: page,
    p_page_size: BATCH_SIZE,
  })
  if (error || !data || typeof data !== 'object' || Array.isArray(data)) {
    console.error('[workspace-podcast-catalog-export] Catalog read failed', error?.message ?? 'no data')
    throw new HttpError(500, 'PODCAST_CATALOG_UNAVAILABLE', 'The shared podcast catalog could not be loaded')
  }
  const result = data as Record<string, unknown>
  const items = Array.isArray(result.items) ? result.items as Array<Record<string, unknown>> : []
  const total = Number((result.pagination as Record<string, unknown> | undefined)?.total ?? 0)
  return { items: await withLoadedCatalogContacts(admin, items), total: Number.isFinite(total) ? total : 0 }
}

serve(async (req) => {
  if (req.method === 'OPTIONS') return optionsResponse(req, METHODS)

  try {
    if (req.method !== 'POST') throw new HttpError(405, 'METHOD_NOT_ALLOWED', 'Only POST is allowed')

    // The filters (up to 2,000 characters a list) plus up to 500 show ids.
    const body = await parseJsonObject(req, 49_152)
    requireOnlyKeys(body, ['workspace_id', ...CATALOG_FILTER_KEYS, 'podcast_ids'])
    const workspaceId = requireUuid(body.workspace_id, 'workspace_id')
    const filters = parseCatalogFilters(body)
    const podcastIds = optionalPodcastIds(body.podcast_ids)
    const selected = podcastIds !== null

    const context = await requireAuthenticatedUser(req)
    const access = await requireWorkspaceFeatureAccess(context, workspaceId)
    if (!EXPORT_ROLES.has(access.role)) {
      throw new HttpError(403, 'EXPORT_NOT_ALLOWED', 'Only workspace owners and admins can export podcasts')
    }

    /*
     * A semantic search matches the shows nearest its embedding, so the
     * export only lists what the page listed if it uses the same one. The
     * page stored it when it searched; reuse it and never make a new one
     * (no cost, and no different answer). Without it the search runs on
     * keywords, as the page did when it had none.
     */
    const queryEmbedding = !selected && filters.search && filters.search.length >= 3
      && !isAddressSearch(filters.search) && isSemanticSearchEnabled()
      ? await rememberedSearchEmbedding(context.admin, filters.search)
      : null

    // Selected shows are exactly those shows: the filters and the search
    // only order them.
    const args = selected
      ? { ...catalogFilterRpcArgs({ ...filters, search: null }), p_podcast_ids: podcastIds }
      : { ...catalogFilterRpcArgs(filters), p_query_embedding: queryEmbedding }

    const first = await readBatch(context.admin, args, 1)
    if (first.total > MAX_EXPORT_ROWS) {
      throw new HttpError(
        422,
        'EXPORT_TOO_LARGE',
        `${first.total.toLocaleString('en-US')} shows match. Narrow the search or filters to ${MAX_EXPORT_ROWS.toLocaleString('en-US')} or fewer to export.`,
      )
    }
    const batches = Math.max(1, Math.ceil(first.total / BATCH_SIZE))

    await writeAudit(context.admin, {
      workspaceId,
      actorUserId: context.user.id,
      action: 'podcast_catalog.exported',
      entityType: 'podcast_catalog',
      metadata: {
        mode: selected ? 'selected' : 'all',
        rows: first.total,
        sort: filters.sort,
        searched: Boolean(filters.search),
      },
    })

    const encoder = new TextEncoder()
    const stream = new ReadableStream<Uint8Array>({
      async start(controller) {
        try {
          controller.enqueue(encoder.encode(podcastCsvHeader() + podcastCsvRows(first.items)))
          for (let page = 2; page <= batches; page += 1) {
            const batch = await readBatch(context.admin, args, page)
            controller.enqueue(encoder.encode(podcastCsvRows(batch.items)))
          }
          controller.close()
        } catch (error) {
          // The status is already sent; failing the stream makes the download
          // fail rather than end early looking complete.
          console.error('[workspace-podcast-catalog-export] Export stream failed', error instanceof Error ? error.message : 'unknown')
          controller.error(error)
        }
      },
    })

    const filename = podcastCsvFilename(filters.search, selected)
    return new Response(stream, {
      status: 200,
      headers: {
        ...responseHeaders(req, METHODS),
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="${filename}"`,
        'Access-Control-Expose-Headers': 'Content-Disposition, X-Export-Row-Count',
        'X-Export-Row-Count': String(first.total),
      },
    })
  } catch (error) {
    return errorResponse(req, METHODS, error)
  }
})
