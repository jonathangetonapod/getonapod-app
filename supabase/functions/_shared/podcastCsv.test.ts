import { assertEquals } from 'jsr:@std/assert@1'
import {
  CSV_BOM,
  csvCell,
  PODCAST_CSV_COLUMNS,
  podcastCsvFilename,
  podcastCsvHeader,
  podcastCsvRows,
} from './podcastCsv.ts'

/** Splits one CSV line the way a spreadsheet does (quoted fields, doubled quotes). */
function parseLine(line: string): string[] {
  const cells: string[] = []
  let cell = ''
  let quoted = false
  for (let index = 0; index < line.length; index += 1) {
    const char = line[index]
    if (quoted) {
      if (char === '"' && line[index + 1] === '"') { cell += '"'; index += 1 } else if (char === '"') quoted = false
      else cell += char
    } else if (char === '"') quoted = true
    else if (char === ',') { cells.push(cell); cell = '' } else cell += char
  }
  cells.push(cell)
  return cells
}

function column(row: string[], header: string): string {
  return row[PODCAST_CSV_COLUMNS.findIndex((candidate) => candidate.header === header)]
}

const fullRow = {
  podcast_id: 'pd_abc123',
  podcast_name: 'Growth, &amp; "Grit"',
  host_name: 'Jane Host',
  publisher_name: 'Acme Media',
  audience_size: 1100,
  itunes_rating: 0,
  spotify_rating: 4.8,
  podcast_reach_score: 72,
  last_posted_at: '2026-11-02T15:30:00+00:00',
  free_podscan_email: 'inbox@show.fm',
  email_verification: 'catch_all',
  direct_email: 'jane@acme.com',
  direct_verified_at: '2026-10-01T00:00:00Z',
  direct_linkedin_url: 'https://www.linkedin.com/in/jane',
  podcast_categories: [{ category_name: 'Business' }, 'Marketing'],
  language: 'en',
  region: 'us',
  podcast_url: 'https://podscan.fm/podcasts/pd_abc123',
  rss_feed: 'https://feeds.example.com/growth.xml',
  website: 'https://growth.example.com',
  episode_count: 210,
  takes_guests: true,
  format: 'interview',
  research_saved_at: '2026-12-01T09:00:00Z',
}

Deno.test('the header starts with a UTF-8 BOM and lists the columns in order', () => {
  const header = podcastCsvHeader()
  assertEquals(header.startsWith(CSV_BOM), true)
  assertEquals(parseLine(header.slice(1).trimEnd()).slice(0, 4), ['Show name', 'Host name', 'Publisher', 'Audience (listeners)'])
})

Deno.test('a row holds raw values, cleaned text and the page labels', () => {
  const [line] = podcastCsvRows([fullRow]).split('\r\n')
  const row = parseLine(line)
  assertEquals(row.length, PODCAST_CSV_COLUMNS.length)
  assertEquals(column(row, 'Show name'), 'Growth, & "Grit"')
  assertEquals(column(row, 'Audience (listeners)'), '1100')
  assertEquals(column(row, 'Rating'), '4.8')
  assertEquals(column(row, 'Rating source'), 'Spotify')
  assertEquals(column(row, 'Last episode date'), '2026-11-02')
  assertEquals(column(row, 'Podcast inbox email status'), 'catch-all')
  assertEquals(column(row, 'Host email verified'), 'true')
  assertEquals(column(row, 'Category'), 'Business; Marketing')
  assertEquals(column(row, 'Internal podcast ID'), 'pd_abc123')
  assertEquals(column(row, 'Takes guests'), 'true')
  assertEquals(column(row, 'Research data saved'), 'true')
})

Deno.test('missing data is an empty cell, never a placeholder', () => {
  const [line] = podcastCsvRows([{ podcast_id: 'pd_empty', podcast_name: 'Bare' }]).split('\r\n')
  const row = parseLine(line)
  assertEquals(column(row, 'Audience (listeners)'), '')
  assertEquals(column(row, 'Rating'), '')
  assertEquals(column(row, 'Rating source'), '')
  assertEquals(column(row, 'Host email'), '')
  assertEquals(column(row, 'Host email verified'), '')
  assertEquals(column(row, 'Takes guests'), '')
  assertEquals(column(row, 'Podcast inbox email status'), 'not available')
  assertEquals(column(row, 'Research data saved'), 'false')
  assertEquals(line.includes('N/A') || line.includes('—'), false)
})

Deno.test('inbox status follows the mailbox check', () => {
  const status = (email_verification: string | null) => column(parseLine(podcastCsvRows([
    { podcast_id: 'x', free_podscan_email: 'a@b.co', email_verification },
  ]).trimEnd()), 'Podcast inbox email status')
  assertEquals(status('ok'), 'deliverable')
  assertEquals(status('catch_all'), 'catch-all')
  assertEquals(status('unknown'), 'public unverified')
  assertEquals(status(null), 'public unverified')
})

Deno.test('Apple rating wins when it has one', () => {
  const row = parseLine(podcastCsvRows([{ podcast_id: 'x', itunes_rating: 4.5, spotify_rating: 4.9 }]).trimEnd())
  assertEquals([column(row, 'Rating'), column(row, 'Rating source')], ['4.5', 'Apple'])
})

Deno.test('commas, quotes and line breaks are escaped', () => {
  assertEquals(csvCell('a,b'), '"a,b"')
  assertEquals(csvCell('say "hi"'), '"say ""hi"""')
  assertEquals(csvCell('one\ntwo'), '"one\ntwo"')
  assertEquals(csvCell('plain'), 'plain')
})

Deno.test('text a spreadsheet would run as a formula is neutralised', () => {
  assertEquals(csvCell('=HYPERLINK("x")'), `"'=HYPERLINK(""x"")"`)
  assertEquals(csvCell('+1'), "'+1")
  assertEquals(csvCell('-2'), "'-2")
  assertEquals(csvCell('@SUM(A1)'), "'@SUM(A1)")
  assertEquals(csvCell('\tcmd'), "'\tcmd")
  assertEquals(csvCell(-2), '-2')
  const [line] = podcastCsvRows([{ podcast_id: 'x', podcast_name: '=cmd|calc' }]).split('\r\n')
  assertEquals(column(parseLine(line), 'Show name'), "'=cmd|calc")
})

Deno.test('the filename names the search, all, or the selection, and the day', () => {
  const day = new Date('2026-12-16T12:00:00Z')
  assertEquals(podcastCsvFilename('Sustainability & Climate', false, day), 'podcasts-sustainability-climate-2026-12-16.csv')
  assertEquals(podcastCsvFilename(null, false, day), 'podcasts-all-2026-12-16.csv')
  assertEquals(podcastCsvFilename('"; rm', false, day), 'podcasts-rm-2026-12-16.csv')
  assertEquals(podcastCsvFilename('###', false, day), 'podcasts-all-2026-12-16.csv')
  assertEquals(podcastCsvFilename('anything', true, day), 'podcasts-selected-2026-12-16.csv')
})
