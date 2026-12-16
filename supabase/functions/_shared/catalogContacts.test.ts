import { assertEquals } from 'jsr:@std/assert@1'
import { CONTACT_LOOKUP_CHUNK, withCurrentCatalogContacts, withLoadedCatalogContacts } from './catalogContacts.ts'

const contact = {
  email: 'new@example.com', last_verified_at: '2026-10-28',
  provider_reference: 'https://www.linkedin.com/in/new-host', podcast: { podscan_id: 'show' },
}
Deno.test('replaces cached host email, timestamp and profile together, preserving the public inbox', () => {
  const [row] = withCurrentCatalogContacts([{ podcast_id: 'show', free_podscan_email: 'public@example.com', direct_email: 'old@example.com', direct_verified_at: '2026-01-01' }], [contact])
  assertEquals(row.direct_email, contact.email)
  assertEquals(row.direct_verified_at, contact.last_verified_at)
  assertEquals(row.direct_linkedin_url, contact.provider_reference)
  assertEquals(row.free_podscan_email, 'public@example.com')
})
Deno.test('new discoveries replace empty cached contacts', () => {
  const [row] = withCurrentCatalogContacts([{ podcast_id: 'show', direct_email: null }], [contact])
  assertEquals(row.direct_email, contact.email)
  assertEquals(row.direct_linkedin_url, contact.provider_reference)
})
Deno.test('invalidated contacts clear all cached direct fields', () => {
  const [row] = withCurrentCatalogContacts([{ podcast_id: 'show', direct_email: 'old@example.com', direct_linkedin_url: contact.provider_reference, direct_verified_at: '2026-01-01' }], [])
  assertEquals(row.direct_email, null)
  assertEquals(row.direct_linkedin_url, null)
  assertEquals(row.direct_verified_at, null)
})

/** A stand-in for the admin client that records each contacts query. */
function recordingAdmin(calls: string[][], fail = false) {
  const query = {
    select: () => query,
    eq: () => query,
    in: (_column: string, ids: string[]) => {
      calls.push(ids)
      return Promise.resolve(fail
        ? { data: null, error: { message: 'URI too long' } }
        : { data: ids.filter((id) => id.endsWith('7')).map((id) => ({ ...contact, email: `${id}@host.fm`, podcast: { podscan_id: id } })), error: null })
    },
  }
  return { from: () => query } as never
}

Deno.test('a large export batch is looked up in URL-sized chunks and every contact is kept', async () => {
  const items = Array.from({ length: 1000 }, (_, index) => ({ podcast_id: `pd_${String(index).padStart(16, '0')}` }))
  const calls: string[][] = []
  const rows = await withLoadedCatalogContacts(recordingAdmin(calls), items)
  assertEquals(calls.length, Math.ceil(1000 / CONTACT_LOOKUP_CHUNK))
  assertEquals(calls.every((ids) => ids.length <= CONTACT_LOOKUP_CHUNK), true)
  assertEquals(calls.flat().length, 1000)
  assertEquals(rows.filter((row) => row.direct_email).length, 100)
  assertEquals(rows[7].direct_email, `${items[7].podcast_id}@host.fm`)
})

Deno.test('a page of shows is still one query, and none for an empty page', async () => {
  const calls: string[][] = []
  await withLoadedCatalogContacts(recordingAdmin(calls), Array.from({ length: 48 }, (_, index) => ({ podcast_id: `pd_${index}` })))
  assertEquals(calls.length, 1)
  await withLoadedCatalogContacts(recordingAdmin(calls), [])
  assertEquals(calls.length, 1)
})

Deno.test('a failed chunk fails the whole lookup', async () => {
  const calls: string[][] = []
  let message = ''
  try {
    await withLoadedCatalogContacts(recordingAdmin(calls, true), [{ podcast_id: 'pd_1' }])
  } catch (error) {
    message = (error as Error).message
  }
  assertEquals(message, 'The shared podcast contacts could not be loaded')
})
