import { describe, expect, it } from 'vitest'

import { recommendedResources, resourceReadTime, resourceSummary, stripDescriptionLabel } from '@/lib/portalResources'
import type { PortalExperienceBooking } from '@/services/clientPortal'
import type { PortalGuestResource } from '@/services/guestResources'

const guide = (id: string, category: PortalGuestResource['category'], extra: Partial<PortalGuestResource> = {}): PortalGuestResource => ({
  id, title: id, description: '', content: null, category, type: 'article', url: null, file_url: null,
  featured: false, display_order: 0, published_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z', ...extra,
})

const booking = (extra: Partial<PortalExperienceBooking>): PortalExperienceBooking => ({
  id: 'b', podcast_name: 'Founder Stories', podcast_url: null, host_name: null, scheduled_date: null, recording_date: null,
  publish_date: null, status: 'booked', episode_url: null, podcast_image_url: null, podcast_description: null,
  audience_size: null, itunes_rating: null, episode_count: null, ...extra,
})

const NOW = new Date(2026, 11, 6, 12)
const LIBRARY = [
  guide('prep', 'preparation'), guide('tech', 'technical_setup'), guide('best', 'best_practices'),
  guide('promo', 'promotion'), guide('tpl', 'templates'), guide('ex', 'examples'),
]

describe('resourceSummary', () => {
  it('drops a leftover "Description:" label and keeps the first sentence', () => {
    expect(resourceSummary('Description: Get ready early. Then rest.')).toBe('Get ready early.')
    expect(resourceSummary('summary - A short guide')).toBe('A short guide')
    expect(stripDescriptionLabel('Description:   Full text here. More.')).toBe('Full text here. More.')
  })

  it('keeps a description that only mentions the word', () => {
    expect(resourceSummary('Descriptions that sell: a guide.')).toBe('Descriptions that sell: a guide.')
  })

  it('shortens a very long sentence', () => {
    const summary = resourceSummary(`${'a'.repeat(300)}.`)
    expect(summary.length).toBeLessThanOrEqual(160)
    expect(summary.endsWith('...')).toBe(true)
  })
})

describe('resourceReadTime', () => {
  it('estimates minutes from the article text, ignoring markup', () => {
    expect(resourceReadTime({ type: 'article', content: `<p>${'word '.repeat(440)}</p>` })).toBe('2 min read')
    expect(resourceReadTime({ type: 'article', content: '<p>short</p>' })).toBe('1 min read')
  })

  it('gives no read time for videos, links or empty articles', () => {
    expect(resourceReadTime({ type: 'video', content: 'word '.repeat(500) })).toBeNull()
    expect(resourceReadTime({ type: 'article', content: null })).toBeNull()
  })
})

describe('recommendedResources', () => {
  it('suggests prep guides for a recording in the next 30 days', () => {
    const result = recommendedResources(LIBRARY, { bookings: [booking({ scheduled_date: '2026-12-20' })] }, NOW)
    expect(result?.reason).toBe('To prepare for Founder Stories')
    expect(result?.resources.map((item) => item.id)).toEqual(['prep', 'tech', 'best'])
  })

  it('suggests promotion guides after an episode goes live', () => {
    const result = recommendedResources(LIBRARY, {
      bookings: [booking({ status: 'published', publish_date: '2026-12-01' })],
    }, NOW)
    expect(result?.reason).toBe('To share your episode on Founder Stories')
    expect(result?.resources.map((item) => item.id)).toEqual(['promo', 'tpl'])
  })

  it('falls back to guides for the outreach wait', () => {
    const result = recommendedResources(LIBRARY, { bookings: [] }, NOW)
    expect(result?.reason).toBe('To get ready while your team reaches out to hosts')
    expect(result?.resources.map((item) => item.id)).toEqual(['best', 'prep', 'ex'])
  })

  it('ignores a recording that has passed or is far off', () => {
    const result = recommendedResources(LIBRARY, {
      bookings: [booking({ scheduled_date: '2026-11-01' }), booking({ scheduled_date: '2027-06-01' })],
    }, NOW)
    expect(result?.reason).toBe('To get ready while your team reaches out to hosts')
  })

  it('recommends nothing before the overview loads or from a tiny library', () => {
    expect(recommendedResources(LIBRARY, null, NOW)).toBeNull()
    expect(recommendedResources(LIBRARY.slice(0, 3), { bookings: [] }, NOW)).toBeNull()
  })
})
