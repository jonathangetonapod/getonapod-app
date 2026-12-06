import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { ShareKit } from '@/components/portal/ShareKit'
import type { PortalExperienceBooking } from '@/services/clientPortal'

const booking = { id: 'b1', podcast_name: 'Founder Stories', host_name: 'Jamie Rivera', status: 'published' } as PortalExperienceBooking
const URL_ = 'https://example.com/episode/1'

describe('ShareKit', () => {
  it('drafts a post from what is known and links each network to the episode', () => {
    render(<ShareKit booking={booking} episodeUrl={URL_} />)
    expect(screen.getByLabelText('Suggested post')).toHaveValue(`I joined Jamie Rivera on Founder Stories. Have a listen: ${URL_}`)
    expect(screen.getByRole('link', { name: 'LinkedIn' })).toHaveAttribute('href', `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(URL_)}`)
    expect(screen.getByRole('link', { name: 'X' }).getAttribute('href')).toContain(encodeURIComponent(URL_))
    expect(screen.getByRole('link', { name: 'Facebook' }).getAttribute('href')).toContain(encodeURIComponent(URL_))
  })

  it('names no host it does not know', () => {
    render(<ShareKit booking={{ ...booking, host_name: null }} episodeUrl={URL_} />)
    expect(screen.getByLabelText('Suggested post')).toHaveValue(`I was a guest on Founder Stories. Have a listen: ${URL_}`)
  })

  it('copies the edited post', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.assign(navigator, { clipboard: { writeText } })
    render(<ShareKit booking={booking} episodeUrl={URL_} />)
    fireEvent.change(screen.getByLabelText('Suggested post'), { target: { value: 'My own words' } })
    fireEvent.click(screen.getByRole('button', { name: 'Copy post' }))
    expect(writeText).toHaveBeenCalledWith('My own words')
  })

  it('offers no add-on: the portal does not sell to the agency client', () => {
    render(<ShareKit booking={booking} episodeUrl={URL_} />)
    expect(screen.queryByText(/clips/i)).not.toBeInTheDocument()
  })
})
