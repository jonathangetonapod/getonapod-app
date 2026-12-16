// Contract for the Podcast Database CSV export
// (workspace-podcast-catalog-export): who may run it, that it reads the same
// query and filters as the list, the 10,000-row cap, and the file it returns.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const edge = readFileSync('supabase/functions/workspace-podcast-catalog-export/index.ts', 'utf8')
const listEdge = readFileSync('supabase/functions/workspace-podcast-catalog/index.ts', 'utf8')
const catalogQuery = readFileSync('supabase/functions/_shared/podcastCatalogQuery.ts', 'utf8')
const csv = readFileSync('supabase/functions/_shared/podcastCsv.ts', 'utf8')
const migration = readFileSync('supabase/migrations/20261216000100_podcast_catalog_export.sql', 'utf8')
const config = readFileSync('supabase/config.toml', 'utf8')
const service = readFileSync('src/services/workspacePodcastCatalog.ts', 'utf8')
const page = readFileSync('src/pages/app/WorkspacePodcastDatabase.tsx', 'utf8')

// Signed-in members of this workspace only, and of those only the roles that
// may select and add shows.
assert.match(config, /\[functions\.workspace-podcast-catalog-export\]\s+verify_jwt = true/u)
assert.match(edge, /requireAuthenticatedUser\(req\)/u)
assert.match(edge, /requireWorkspaceFeatureAccess\(context, workspaceId\)/u)
assert.match(edge, /const EXPORT_ROLES = new Set\(\['owner', 'admin', 'platform_admin'\]\)/u)
assert.doesNotMatch(edge, /EXPORT_ROLES = new Set\([^)]*'member'/u)
assert.match(edge, /throw new HttpError\(403, 'EXPORT_NOT_ALLOWED'/u)
const roleCheck = edge.indexOf("'EXPORT_NOT_ALLOWED'")
assert.ok(roleCheck > 0 && roleCheck < edge.indexOf('await readBatch('), 'the role is checked before any catalogue read')
assert.ok(edge.indexOf('requireWorkspaceFeatureAccess(') < roleCheck)
assert.match(edge, /writeAudit\(context\.admin, \{[\s\S]*?action: 'podcast_catalog\.exported'/u)
assert.match(edge, /from '\.\.\/_shared\/workspaceAuth\.ts'/u)
assert.doesNotMatch(edge, /Access-Control-Allow-Origin': '\*'/u)

// One query and one reading of the filters for the list and the export.
assert.match(edge, /parseCatalogFilters\(body\)/u)
assert.match(listEdge, /parseCatalogFilters\(body\)/u)
assert.match(edge, /catalogFilterRpcArgs\(/u)
assert.match(listEdge, /catalogFilterRpcArgs\(filters\)/u)
assert.match(edge, /rpc\('workspace_podcast_catalog_page_v3'/u)
assert.match(edge, /p_export: true/u)
assert.doesNotMatch(edge, /new Set\(\['all', 'any'/u, 'the export must not keep its own copy of the filters')
assert.doesNotMatch(edge, /from\('podcasts'\)/u)
assert.match(catalogQuery, /export const CATALOG_FILTER_KEYS/u)
// The list never asks for export pages or a fixed set of shows.
assert.doesNotMatch(listEdge, /p_export|p_podcast_ids/u)
// A semantic search reuses the page's stored embedding and never makes one.
assert.match(edge, /rememberedSearchEmbedding\(context\.admin, filters\.search\)/u)
assert.doesNotMatch(edge, /generatePodcastSearchEmbedding|resolveAiKey/u)

// Batches, a hard cap refused before the file starts, and the selected mode.
assert.match(edge, /const MAX_EXPORT_ROWS = 10_000/u)
assert.match(edge, /const BATCH_SIZE = 1_000/u)
assert.match(edge, /const MAX_SELECTED = 500/u)
assert.match(edge, /throw new HttpError\(\s+422,\s+'EXPORT_TOO_LARGE'/u)
assert.ok(edge.indexOf("'EXPORT_TOO_LARGE'") < edge.indexOf('new ReadableStream'), 'the cap is checked before streaming')
assert.match(edge, /p_podcast_ids: podcastIds/u)

// The file.
assert.match(edge, /'Content-Type': 'text\/csv; charset=utf-8'/u)
assert.match(edge, /'Content-Disposition': `attachment; filename="\$\{filename\}"`/u)
assert.match(csv, /export const CSV_BOM = '\\uFEFF'/u)
assert.match(csv, /\/\^\[=\+\\-@\\t\\r\]\/u/u)

// The catalogue function: export pages and a fixed set of shows, behind the
// same grants, with the page cache left alone.
assert.match(migration, /DROP FUNCTION IF EXISTS public\.workspace_podcast_catalog_page_v3\(/u)
assert.match(migration, /p_podcast_ids TEXT\[\] DEFAULT NULL,\s+p_export BOOLEAN DEFAULT FALSE\s+\)/u)
assert.match(migration, /normalized_page_size > \(CASE WHEN p_export IS TRUE THEN 1000 ELSE 48 END\) THEN/u)
assert.match(migration, /IF p_podcast_ids IS NOT NULL AND \(p_export IS NOT TRUE OR cardinality\(p_podcast_ids\) > 1000\)/u)
assert.match(migration, /IF p_export IS NOT TRUE THEN\s+page_cache_key := md5/u)
assert.match(migration, /\(p_podcast_ids IS NOT NULL AND podscan_id = ANY \(p_podcast_ids\)\)\s+OR \(p_podcast_ids IS NULL AND/u)
assert.match(migration, /WHERE podcast\.hidden_reason IS NULL/u)
assert.match(
  migration,
  /REVOKE ALL ON FUNCTION public\.workspace_podcast_catalog_page_v3\([^)]*TEXT\[\], BOOLEAN\s*\) FROM PUBLIC, anon, authenticated, service_role;/u,
)
assert.match(
  migration,
  /GRANT EXECUTE ON FUNCTION public\.workspace_podcast_catalog_page_v3\([^)]*TEXT\[\], BOOLEAN\s*\) TO service_role;/u,
)

// The app: the same filter body for both functions, and the buttons only for
// the people the server lets export.
assert.match(service, /invoke\('workspace-podcast-catalog-export'/u)
assert.match(service, /\.\.\.catalogFilterBody\(params\),\s+\.\.\.\(selected \? \{ podcast_ids: podcastIds \} : \{\}\)/u)
assert.match(page, /exportAll=\{canAddToClient \?/u)

process.stdout.write('workspace podcast catalog export Edge contract passed\n')
