import { beforeEach, describe, expect, it, vi } from 'vitest'
import { supabase } from '@/lib/supabase'
import { exportWorkspacePodcastCatalog, getWorkspacePodcastCatalog } from '@/services/workspacePodcastCatalog'

vi.mock('@/lib/supabase', () => ({
  supabase: { functions: { invoke: vi.fn() } },
}))

const invoke = vi.mocked(supabase.functions.invoke)
const workspaceId = '11111111-1111-4111-8111-111111111111'

const response = {
  workspace: { id: workspaceId, name: 'Acme Workspace' },
  items: [],
  categories: ['Business'],
  pagination: { page: 2, page_size: 24, total: 30, total_pages: 2 },
  summary: {
    total_podcasts: 11807,
    active_podcasts: 9566,
    podcasts_with_free_email: 6610,
    podcasts_with_direct_email: 0,
    podcasts_used_in_shortlists: 100,
    shortlist_uses: 200,
    contributing_workspaces: 3,
  },
}

describe('workspacePodcastCatalog service', () => {
  beforeEach(() => vi.clearAllMocks())

  it('loads the global catalog through the workspace-scoped function', async () => {
    invoke.mockResolvedValueOnce({ data: response, error: null } as never)

    await expect(getWorkspacePodcastCatalog(workspaceId.toUpperCase(), {
      search: ' founder ',
      category: 'Business',
      contact: 'free',
      activity: 'last_90_days',
      audience: '10k_50k',
      guests: 'yes',
      sort: 'community',
      page: 2,
    })).resolves.toEqual(response)

    expect(invoke).toHaveBeenCalledWith('workspace-podcast-catalog', {
      body: {
        action: 'list',
        workspace_id: workspaceId,
        search: 'founder',
        category: 'Business',
        contact: 'free',
        activity: 'last_90_days',
        audience: '10k_50k',
        guests: 'yes',
        sort: 'community',
        page: 2,
        page_size: 24,
      },
      signal: undefined,
    })
  })

  it('sends the research filter only when one is chosen', async () => {
    invoke.mockResolvedValue({ data: response, error: null } as never)

    await getWorkspacePodcastCatalog(workspaceId, { research: 'saved' })
    expect(invoke.mock.calls.at(-1)?.[1]).toMatchObject({ body: { research: 'saved' } })

    await getWorkspacePodcastCatalog(workspaceId, { research: 'all' })
    expect(invoke.mock.calls.at(-1)?.[1]?.body).not.toHaveProperty('research')
  })

  // Exclusions go only when set, so the default list never depends on the newer function.
  it('sends exclusions only when some are set', async () => {
    invoke.mockResolvedValue({ data: response, error: null } as never)

    await getWorkspacePodcastCatalog(workspaceId, { category: 'business|marketing', excludeCategory: 'religion|spirituality', excludeTerms: 'crypto,true crime' })
    expect(invoke.mock.calls.at(-1)?.[1]).toMatchObject({
      body: { category: 'business|marketing', exclude_category: 'religion|spirituality', exclude_terms: 'crypto,true crime' },
    })

    await getWorkspacePodcastCatalog(workspaceId, {})
    expect(invoke.mock.calls.at(-1)?.[1]?.body).not.toHaveProperty('exclude_category')
    expect(invoke.mock.calls.at(-1)?.[1]?.body).not.toHaveProperty('exclude_terms')
  })

  // Jev's tag filters go only when set; junk is hidden unless asked for.
  it('sends tag filters only when set', async () => {
    invoke.mockResolvedValue({ data: response, error: null } as never)

    await getWorkspacePodcastCatalog(workspaceId, { b2bFit: 'good', listeners: 'founders|marketers', formats: 'interview', junk: 'show' })
    expect(invoke.mock.calls.at(-1)?.[1]).toMatchObject({
      body: { b2b_fit: 'good', audiences: 'founders|marketers', formats: 'interview', junk: 'show' },
    })

    await getWorkspacePodcastCatalog(workspaceId, { b2bFit: 'all', junk: 'hide' })
    const body = invoke.mock.calls.at(-1)?.[1]?.body
    for (const key of ['b2b_fit', 'audiences', 'formats', 'junk']) expect(body).not.toHaveProperty(key)
  })

  // A search typed past is cancelled, not left to finish.
  it('passes the abort signal through to the function call', async () => {
    invoke.mockResolvedValueOnce({ data: response, error: null } as never)
    const controller = new AbortController()

    await getWorkspacePodcastCatalog(workspaceId, { search: 'founders', sort: 'relevance' }, controller.signal)

    expect(invoke).toHaveBeenCalledWith('workspace-podcast-catalog', expect.objectContaining({
      body: expect.objectContaining({ search: 'founders', sort: 'relevance' }),
      signal: controller.signal,
    }))
  })

  // You're Wrong About and Armchair Expert arrive wrapped in <p>; SmartLess and
  // the MrBallen title carry &amp;. Cleaned once here, never per component.
  it('strips feed markup and entities from names and descriptions', async () => {
    invoke.mockResolvedValueOnce({
      data: {
        ...response,
        items: [{
          podcast_id: 'p1',
          podcast_name: 'MrBallen Podcast: Strange, Dark &amp; Mysterious Stories',
          podcast_description: '<p>Smart &amp;  less.</p>\n<p>Two&#39;s   company.</p>',
          host_name: 'Jason  Bateman &amp; Co',
          publisher_name: null,
          podcast_categories: [{ category_id: 'sc', category_name: 'Society &amp; Culture' }, 'Kids &amp; Family'],
        }],
      },
      error: null,
    } as never)

    const page = await getWorkspacePodcastCatalog(workspaceId)
    expect(page.items[0]).toMatchObject({
      podcast_name: 'MrBallen Podcast: Strange, Dark & Mysterious Stories',
      podcast_description: "Smart & less. Two's company.",
      host_name: 'Jason Bateman & Co',
      publisher_name: null,
      podcast_categories: [{ category_id: 'sc', category_name: 'Society & Culture' }, 'Kids & Family'],
    })
  })

  it('rejects a response for a different workspace', async () => {
    invoke.mockResolvedValueOnce({
      data: { ...response, workspace: { ...response.workspace, id: '22222222-2222-4222-8222-222222222222' } },
      error: null,
    } as never)

    await expect(getWorkspacePodcastCatalog(workspaceId)).rejects.toThrow(
      'did not match the workspace address',
    )
  })

  describe('CSV export', () => {
    const csvResponse = (body: string, rows: number) => new Response(body, {
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': 'attachment; filename="podcasts-sustainability-2026-12-16.csv"',
        'X-Export-Row-Count': String(rows),
      },
    })

    it('exports every match with the same filters the list sends, and no page', async () => {
      invoke.mockResolvedValueOnce({ data: 'Show name\r\n', error: null, response: csvResponse('', 763) } as never)

      const result = await exportWorkspacePodcastCatalog(workspaceId.toUpperCase(), {
        search: ' sustainability ',
        category: 'business|marketing',
        excludeTerms: 'crypto',
        b2bFit: 'good',
        listeners: 'founders',
        contact: 'verified',
        activity: 'last_year',
        guests: 'yes',
        research: 'saved',
        language: 'en',
        region: 'us',
        sort: 'audience',
      })

      expect(invoke).toHaveBeenCalledWith('workspace-podcast-catalog-export', {
        body: {
          workspace_id: workspaceId,
          search: 'sustainability',
          category: 'business|marketing',
          contact: 'verified',
          activity: 'last_year',
          audience: 'all',
          guests: 'yes',
          research: 'saved',
          exclude_terms: 'crypto',
          b2b_fit: 'good',
          audiences: 'founders',
          language: 'en',
          region: 'us',
          sort: 'audience',
        },
      })
      expect(result.filename).toBe('podcasts-sustainability-2026-12-16.csv')
      expect(result.rowCount).toBe(763)
      expect(result.blob.type).toBe('text/csv;charset=utf-8')
    })

    it('exports exactly the selected shows', async () => {
      invoke.mockResolvedValueOnce({ data: '\uFEFFShow name\r\n', error: null, response: csvResponse('', 3) } as never)

      await exportWorkspacePodcastCatalog(workspaceId, { sort: 'name' }, ['pd_a', 'pd_b', 'pd_c'])

      expect(invoke).toHaveBeenCalledWith('workspace-podcast-catalog-export', {
        body: expect.objectContaining({ workspace_id: workspaceId, podcast_ids: ['pd_a', 'pd_b', 'pd_c'], sort: 'name' }),
      })
    })

    // jsdom's Blob has no arrayBuffer(); FileReader reads the bytes the browser saves.
    const blobBytes = (blob: Blob) => new Promise<Uint8Array>((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer))
      reader.onerror = () => reject(reader.error)
      reader.readAsArrayBuffer(blob)
    })

    it('keeps exactly one BOM at the start of the file', async () => {
      invoke.mockResolvedValueOnce({ data: 'Show name\r\nCaf\u00e9,1\r\n', error: null, response: csvResponse('', 1) } as never)
      const withoutBom = await blobBytes((await exportWorkspacePodcastCatalog(workspaceId)).blob)
      expect(Array.from(withoutBom.slice(0, 3))).toEqual([0xef, 0xbb, 0xbf])
      expect(Array.from(withoutBom.slice(3, 6))).not.toEqual([0xef, 0xbb, 0xbf])

      invoke.mockResolvedValueOnce({ data: '\uFEFFShow name\r\n', error: null, response: csvResponse('', 0) } as never)
      const withBom = await blobBytes((await exportWorkspacePodcastCatalog(workspaceId)).blob)
      expect(Array.from(withBom.slice(0, 3))).toEqual([0xef, 0xbb, 0xbf])
      expect(Array.from(withBom.slice(3, 6))).not.toEqual([0xef, 0xbb, 0xbf])
    })

    it('falls back to its own filename when the header is missing or odd', async () => {
      invoke.mockResolvedValueOnce({
        data: 'x',
        error: null,
        response: new Response('', { headers: { 'Content-Disposition': 'attachment; filename="../evil.sh"' } }),
      } as never)
      const result = await exportWorkspacePodcastCatalog(workspaceId)
      expect(result.filename).toMatch(/^podcasts-all-\d{4}-\d{2}-\d{2}\.csv$/u)
      expect(result.rowCount).toBeNull()
    })

    it('surfaces the server refusal', async () => {
      const refusal = new Response(JSON.stringify({ error: '12,000 shows match. Narrow the search.', code: 'EXPORT_TOO_LARGE' }), {
        status: 422,
        headers: { 'Content-Type': 'application/json' },
      })
      invoke.mockResolvedValueOnce({ data: null, error: Object.assign(new Error('Edge Function returned a non-2xx status code'), { context: refusal }) } as never)

      await expect(exportWorkspacePodcastCatalog(workspaceId)).rejects.toMatchObject({
        message: '12,000 shows match. Narrow the search.',
        code: 'EXPORT_TOO_LARGE',
        status: 422,
      })
    })
  })
})
