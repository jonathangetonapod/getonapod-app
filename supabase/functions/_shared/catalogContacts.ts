import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.39.3'

import { HttpError } from './httpError.ts'
import { linkedinProfileUrl } from './hostContactDiscovery.ts'

export interface CatalogDirectContact {
  email: string
  last_verified_at: string
  provider_reference: unknown
  podcast: { podscan_id: string }
}

/** Replace the entire cached contact together, including removing invalidated contacts. */
export function withCurrentCatalogContacts(
  items: Array<Record<string, unknown>>,
  contacts: CatalogDirectContact[],
): Array<Record<string, unknown>> {
  const current = new Map(contacts.map(contact => [contact.podcast.podscan_id, contact]))
  return items.map(item => {
    const contact = current.get(String(item.podcast_id))
    return {
      ...item,
      direct_email: contact?.email ?? null,
      direct_verified_at: contact?.last_verified_at ?? null,
      direct_linkedin_url: linkedinProfileUrl(contact?.provider_reference),
    }
  })
}

/*
 * Ids per contacts query. The ids travel in the request URL
 * (podcast.podscan_id=in.(...)), about 28 bytes each once encoded, and the
 * gateway refuses a URL somewhere past 16 KB: a 1,000-row export batch
 * (about 28 KB) failed while 313 rows (about 9 KB) went through. 200 keeps
 * each URL near 6 KB.
 */
export const CONTACT_LOOKUP_CHUNK = 200

/**
 * Catalogue rows with their current verified host contact, read for these
 * rows only. Call it after the workspace check: contacts are the paid part of
 * the shared catalogue.
 */
export async function withLoadedCatalogContacts(
  admin: SupabaseClient,
  items: Array<Record<string, unknown>>,
): Promise<Array<Record<string, unknown>>> {
  const ids = [...new Set(items.map(item => item.podcast_id).filter((id): id is string => typeof id === 'string'))]
  const currentContacts: CatalogDirectContact[] = []
  for (let start = 0; start < ids.length; start += CONTACT_LOOKUP_CHUNK) {
    const { data: contacts, error: contactsError } = await admin
      .from('podcast_direct_contacts')
      .select('email,last_verified_at,provider_reference,podcast:podcasts!inner(podscan_id)')
      .eq('verification_status', 'verified')
      .in('podcast.podscan_id', ids.slice(start, start + CONTACT_LOOKUP_CHUNK))
    if (contactsError) throw new HttpError(500, 'PODCAST_CATALOG_UNAVAILABLE', 'The shared podcast contacts could not be loaded')
    currentContacts.push(...((contacts ?? []) as unknown as CatalogDirectContact[]))
  }
  return withCurrentCatalogContacts(items, currentContacts)
}
