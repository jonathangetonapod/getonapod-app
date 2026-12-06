import { describe, expect, it } from 'vitest'

import { audienceSummary, prepGuides, prepTalkingPoints, recordingDayLabel } from '@/lib/portalPrepKit'
import type { PortalGuestResource } from '@/services/guestResources'

const guide = (id: string, category: PortalGuestResource['category'], extra: Partial<PortalGuestResource> = {}): PortalGuestResource => ({
  id,
  title: `Guide ${id}`,
  description: '',
  content: null,
  category,
  type: 'article',
  url: null,
  file_url: null,
  featured: false,
  display_order: 0,
  published_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
  ...extra,
})

describe('prepGuides', () => {
  it('picks up to three prep guides, preparation first, featured before the rest', () => {
    const picked = prepGuides([
      guide('promo', 'promotion'),
      guide('tech', 'technical_setup'),
      guide('prep-b', 'preparation', { display_order: 2 }),
      guide('prep-a', 'preparation', { display_order: 1 }),
      guide('prep-featured', 'preparation', { featured: true, display_order: 9 }),
      guide('best', 'best_practices'),
    ])
    expect(picked.map((item) => item.id)).toEqual(['prep-featured', 'prep-a', 'prep-b'])
  })

  it('never offers promotion or templates as prep, and copes with no list', () => {
    expect(prepGuides([guide('promo', 'promotion'), guide('tpl', 'templates')])).toEqual([])
    expect(prepGuides(undefined)).toEqual([])
  })
})

describe('audienceSummary', () => {
  it('reads reach and the audience estimate as plain sentences', () => {
    expect(audienceSummary({
      audience_size: 12400,
      audience_profile: { age: '25-34', gender_skew: 'mostly_male', top_industries: ['Technology', 'Finance'], episodes_analyzed: 12 },
    })).toBe('About 12.4K listeners. Mostly 25 to 34, mostly male. Top fields: Technology, Finance.')
  })

  it('says nothing rather than guess when there is no data', () => {
    expect(audienceSummary({ audience_size: null, audience_profile: null })).toBeNull()
  })
})

describe('prepTalkingPoints', () => {
  it('uses the angles written for the show first', () => {
    expect(prepTalkingPoints({ pitch_angles: [{ title: 'Scaling a team', description: 'From 3 to 40' }] }, ['General point']))
      .toEqual([{ title: 'Scaling a team', detail: 'From 3 to 40' }])
  })

  it("falls back to the client's own talking points", () => {
    expect(prepTalkingPoints({ pitch_angles: [] }, ['One', 'Two'])).toEqual([
      { title: 'One', detail: null },
      { title: 'Two', detail: null },
    ])
    expect(prepTalkingPoints({}, null)).toEqual([])
  })
})

describe('recordingDayLabel', () => {
  it('shows the day only, never a time', () => {
    const label = recordingDayLabel('2026-12-15')
    expect(label).toContain('2026')
    expect(label).not.toMatch(/\d{1,2}:\d{2}/u)
  })

  it('returns null for a missing or malformed day', () => {
    expect(recordingDayLabel(null)).toBeNull()
    expect(recordingDayLabel('soon')).toBeNull()
  })
})
