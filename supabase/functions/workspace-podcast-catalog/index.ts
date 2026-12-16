import { withLoadedCatalogContacts } from '../_shared/catalogContacts.ts'
import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'

import {
  errorResponse,
  HttpError,
  jsonResponse,
  optionsResponse,
  parseJsonObject,
  requireAuthenticatedUser,
  requireOnlyKeys,
  requireUuid,
  requireWorkspaceFeatureAccess,
} from '../_shared/workspaceAuth.ts'
import {
  generatePodcastSearchEmbedding,
  isAddressSearch,
  isSemanticSearchEnabled,
  normalizedSearchText,
  rememberedSearchEmbedding,
  rememberSearchEmbedding,
} from '../_shared/podcastSearch.ts'
import { logOperationCost } from '../_shared/billing.ts'
import { resolveAiKey } from '../_shared/workspaceAiKeys.ts'
import { reservePublicRate } from '../_shared/publicRateLimit.ts'
import {
  CATALOG_FILTER_KEYS,
  catalogFilterRpcArgs,
  optionalInteger,
  parseCatalogFilters,
} from '../_shared/podcastCatalogQuery.ts'

const METHODS = ['POST'] as const
// Semantic search embeds every search box change on the platform OpenAI key.
// Charging credits per keystroke would punish ordinary typing, so instead
// each workspace (and each member) gets a generous embedding allowance; past
// it the search quietly runs as keyword-only until the window rolls over.
// Workspaces on their own OpenAI key pay for their own embeddings and are not
// limited.
const CATALOG_EMBEDDING_LIMITS = {
  perWorkspace: { limit: 300, windowSeconds: 60 * 60 },
  perUser: { limit: 60, windowSeconds: 10 * 60 },
} as const

serve(async (req) => {
  if (req.method === 'OPTIONS') return optionsResponse(req, METHODS)

  try {
    if (req.method !== 'POST') throw new HttpError(405, 'METHOD_NOT_ALLOWED', 'Only POST is allowed')

    // Room for a long category list and its exclusions (up to 2,000 characters each).
    const body = await parseJsonObject(req, 8_192)
    requireOnlyKeys(body, ['action', 'workspace_id', ...CATALOG_FILTER_KEYS, 'page', 'page_size'])
    if (body.action !== 'list') {
      throw new HttpError(400, 'INVALID_ACTION', 'Unknown podcast catalog action')
    }

    const workspaceId = requireUuid(body.workspace_id, 'workspace_id')
    // The filters as the export reads them too (_shared/podcastCatalogQuery.ts).
    const filters = parseCatalogFilters(body)
    const { search } = filters
    const page = optionalInteger(body.page, 'page', 1, 1, 10_000)
    const pageSize = optionalInteger(body.page_size, 'page_size', 24, 12, 48)

    const context = await requireAuthenticatedUser(req)
    // Browsing needs no embedding, so the remembered embeddings are only read
    // for a search. That read holds nothing belonging to a workspace (one
    // embedding per search text), so it runs alongside the workspace check.
    // An address or domain is looked up among the shows' emails; shows that
    // merely sound like it would bury the one it belongs to.
    const wantsEmbedding = Boolean(
      search && search.length >= 3 && !isAddressSearch(search) && isSemanticSearchEnabled(),
    )
    const [access, rememberedEmbedding] = await Promise.all([
      requireWorkspaceFeatureAccess(context, workspaceId),
      wantsEmbedding ? rememberedSearchEmbedding(context.admin, search as string) : Promise.resolve(null),
    ])
    // A search seen before reuses its embedding: no OpenAI call, no cost, no
    // rate-limit slot, and the workspace's own AI key is never read.
    let queryEmbedding: number[] | null = rememberedEmbedding
    if (wantsEmbedding && !queryEmbedding) {
      // Only after the workspace check has passed: a workspace's stored key is
      // decrypted for its own members, never for a caller still being checked.
      const openaiKey = await resolveAiKey(context.admin, workspaceId, 'openai')
      let embeddingAllowed = true
      if (openaiKey && openaiKey.source !== 'workspace') {
        try {
          embeddingAllowed = await reservePublicRate(context.admin, [
            {
              bucket: `catalog-embed:${workspaceId}`,
              limit: CATALOG_EMBEDDING_LIMITS.perWorkspace.limit,
              windowSeconds: CATALOG_EMBEDDING_LIMITS.perWorkspace.windowSeconds,
            },
            {
              bucket: `catalog-embed-user:${context.user.id}`,
              limit: CATALOG_EMBEDDING_LIMITS.perUser.limit,
              windowSeconds: CATALOG_EMBEDDING_LIMITS.perUser.windowSeconds,
            },
          ])
        } catch {
          // Keyword search still answers, so a broken limiter costs relevance,
          // never platform spend.
          console.error('[Podcast Catalog] Embedding rate limit unavailable; using keyword search')
          embeddingAllowed = false
        }
      }
      // Embedded as normalised text, the same text it is remembered under.
      const searchEmbedding = embeddingAllowed
        ? await generatePodcastSearchEmbedding(normalizedSearchText(search as string), openaiKey)
        : null
      if (searchEmbedding) {
        queryEmbedding = searchEmbedding.embedding
        await Promise.all([
          logOperationCost(context.admin, {
            workspaceId,
            operationType: 'semantic_search',
            usage: { openaiTokens: searchEmbedding.tokens },
            usedByoKey: searchEmbedding.usedByoKey,
            referenceKind: 'catalog_list',
          }),
          rememberSearchEmbedding(context.admin, search as string, searchEmbedding.embedding),
        ])
      }
    }
    const { data, error } = await context.admin.rpc('workspace_podcast_catalog_page_v3', {
      ...catalogFilterRpcArgs(filters),
      p_query_embedding: queryEmbedding,
      p_page: page,
      p_page_size: pageSize,
    })
    if (error || !data || typeof data !== 'object' || Array.isArray(data)) {
      throw new HttpError(500, 'PODCAST_CATALOG_UNAVAILABLE', 'The shared podcast catalog could not be loaded')
    }

    // Keep both email sources in the existing catalog payload. Enrich only
    // this page with the saved personal profile, after workspace access checks.
    const catalogPage = data as Record<string, unknown>
    const items = Array.isArray(catalogPage.items) ? catalogPage.items as Array<Record<string, unknown>> : []
    return jsonResponse(req, METHODS, 200, {
      workspace: {
        id: access.workspace.id,
        name: access.workspace.name,
      },
      search_mode: search ? (queryEmbedding ? 'hybrid' : 'keyword') : 'browse',
      ...catalogPage,
      items: await withLoadedCatalogContacts(context.admin, items),
    })
  } catch (error) {
    return errorResponse(req, METHODS, error)
  }
})
