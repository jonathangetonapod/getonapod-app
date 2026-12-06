import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'

import { PrepKit } from '@/components/portal/PrepKit'
import type { PortalExperienceBooking } from '@/services/clientPortal'

vi.mock('@/hooks/usePortalGuestResources', () => ({
  usePortalGuestResources: () => ({
    data: [
      { id: 'g1', title: 'How to prepare for your first interview', category: 'preparation', featured: true, display_order: 0 },
      { id: 'g2', title: 'Sharing your episode', category: 'promotion', featured: false, display_order: 0 },
    ],
  }),
}))

const booking = (extra: Partial<PortalExperienceBooking> = {}): PortalExperienceBooking => ({
  id: 'b1',
  podcast_name: 'Founder Stories',
  podcast_url: null,
  host_name: 'Jamie Rivera',
  scheduled_date: null,
  recording_date: '2026-12-15',
  publish_date: null,
  status: 'booked',
  episode_url: null,
  podcast_image_url: null,
  podcast_description: 'Weekly interviews.',
  audience_size: 12400,
  itunes_rating: null,
  episode_count: null,
  ...extra,
})

const renderKit = (props: Partial<Parameters<typeof PrepKit>[0]> = {}) => render(
  <MemoryRouter>
    <PrepKit booking={booking()} stage="booked" checklist={['Wear headphones']} {...props} />
  </MemoryRouter>,
)

describe('PrepKit', () => {
  it('gathers the recording day, show, audience, fit, talking points, checklist and guides', () => {
    renderKit({
      booking: booking({
        show_summary: 'A show about building companies.',
        publisher_name: 'Rivera Media',
        fit_reasons: ['You built two service firms'],
        pitch_angles: [{ title: 'Hiring your first ten', description: 'What worked' }],
        audience_profile: { age: '25-34', gender_skew: null, top_industries: [], episodes_analyzed: 5 },
      }),
    })
    expect(screen.getByText('Your prep kit')).toBeInTheDocument()
    expect(screen.getByText('Confirmed by the host. Dates show in your own timezone.')).toBeInTheDocument()
    expect(screen.getByText('A show about building companies.')).toBeInTheDocument()
    expect(screen.getByText('From Rivera Media')).toBeInTheDocument()
    expect(screen.getByText('About 12.4K listeners. Mostly 25 to 34.')).toBeInTheDocument()
    expect(screen.getByText('You built two service firms')).toBeInTheDocument()
    expect(screen.getByText('Hiring your first ten')).toBeInTheDocument()
    expect(screen.getByText('Wear headphones')).toBeInTheDocument()
    const link = screen.getByRole('link', { name: 'How to prepare for your first interview' })
    expect(link).toHaveAttribute('href', '/portal/resources?resource=g1')
    // A promotion guide is not prep.
    expect(screen.queryByText('Sharing your episode')).not.toBeInTheDocument()
  })

  it('says the time is still to be confirmed for a planned recording', () => {
    renderKit({ stage: 'planned', booking: booking({ status: 'in_progress' }) })
    expect(screen.getByText('The date is agreed. The time is still to be confirmed.')).toBeInTheDocument()
  })

  it("falls back to the client's talking points and leaves out sections with no data", () => {
    renderKit({
      booking: booking({ podcast_description: null, audience_size: null }),
      fallbackTalkingPoints: ['Your story in one minute'],
      checklist: [],
    })
    expect(screen.getByText('Your story in one minute')).toBeInTheDocument()
    expect(screen.queryByText('About the show')).not.toBeInTheDocument()
    expect(screen.queryByText('Who listens')).not.toBeInTheDocument()
    expect(screen.queryByText('Why you are a fit')).not.toBeInTheDocument()
    expect(screen.queryByText('Tech checklist')).not.toBeInTheDocument()
  })
})
