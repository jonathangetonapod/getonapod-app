import { assertEquals, assertThrows } from 'jsr:@std/assert@1'
import { HttpError } from './httpError.ts'
import { catalogFilterRpcArgs, parseCatalogFilters } from './podcastCatalogQuery.ts'

Deno.test('defaults match the page: active shows, best fit, junk hidden', () => {
  assertEquals(catalogFilterRpcArgs(parseCatalogFilters({})), {
    p_search: null,
    p_category: null,
    p_contact: 'all',
    p_activity: 'active',
    p_audience: 'all',
    p_guests: 'all',
    p_language: null,
    p_region: null,
    p_sort: 'best_fit',
  })
})

Deno.test('every filter reaches the catalogue function', () => {
  const args = catalogFilterRpcArgs(parseCatalogFilters({
    search: 'sustainability',
    category: 'business|marketing',
    exclude_category: 'comedy',
    exclude_terms: 'crypto,nft',
    contact: 'verified',
    activity: 'last_year',
    audience: '10k_50k',
    guests: 'yes',
    research: 'saved',
    b2b_fit: 'good',
    audiences: 'founders|founders|investors',
    formats: 'interview',
    junk: 'show',
    language: 'EN',
    region: 'gb',
    sort: 'audience',
  }))
  assertEquals(args, {
    p_search: 'sustainability',
    p_category: 'business|marketing',
    p_contact: 'verified',
    p_activity: 'last_year',
    p_audience: '10k_50k',
    p_guests: 'yes',
    p_research: 'saved',
    p_exclude_category: 'comedy',
    p_exclude_terms: 'crypto,nft',
    p_b2b_fit: 'good',
    p_audiences: 'founders|investors',
    p_formats: 'interview',
    p_junk: 'show',
    p_language: 'en',
    p_region: 'gb',
    p_sort: 'audience',
  })
})

Deno.test('unknown choices are refused', () => {
  assertThrows(() => parseCatalogFilters({ sort: 'random()' }), HttpError, 'sort is invalid')
  assertThrows(() => parseCatalogFilters({ contact: 'everyone' }), HttpError, 'contact is invalid')
  assertThrows(() => parseCatalogFilters({ formats: 'interview|drop' }), HttpError, 'formats is invalid')
  assertThrows(() => parseCatalogFilters({ language: 'english!' }), HttpError, 'language is invalid')
  assertThrows(() => parseCatalogFilters({ exclude_terms: Array(21).fill('x').join(',') }), HttpError, 'exclude_terms is invalid')
})
