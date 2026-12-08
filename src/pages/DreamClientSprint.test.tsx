import { fireEvent, render, screen } from '@testing-library/react'
import { HelmetProvider } from 'react-helmet-async'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'

import DreamClientSprint from './DreamClientSprint'
import { SPRINT_CAL_URL, SPRINT_SAMPLES } from '@/lib/sprintContent'

const renderPage = () => render(
  <HelmetProvider>
    <MemoryRouter initialEntries={['/']}><DreamClientSprint /></MemoryRouter>
  </HelmetProvider>,
)

describe('DreamClientSprint', () => {
  it('books a call from every call to action', () => {
    renderPage()
    const links = screen.getAllByRole('link', { name: /^book a/iu })
    expect(links).toHaveLength(4)
    for (const link of links) expect(link).toHaveAttribute('href', SPRINT_CAL_URL)
  })

  it('keeps the doors clients and agencies use', () => {
    renderPage()
    expect(screen.getByRole('link', { name: 'Client sign-in' })).toHaveAttribute('href', '/portal/login')
    expect(screen.getByRole('link', { name: 'Agency sign-in' })).toHaveAttribute('href', '/login')
    expect(screen.getByRole('link', { name: 'Podcast guesting' })).toHaveAttribute('href', '/podcast-guesting')
  })

  it('shows the samples for the chosen industry and tab', () => {
    renderPage()
    const hotel = SPRINT_SAMPLES.find((item) => item.id === 'hotel')
    expect(screen.getByRole('heading', { name: SPRINT_SAMPLES[0].invite.subject })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('radio', { name: hotel.label }))
    expect(screen.getByRole('heading', { name: hotel.invite.subject })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('radio', { name: 'The show page' }))
    expect(screen.getByRole('heading', { name: hotel.show.name })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('radio', { name: 'The follow-up' }))
    expect(screen.getByRole('heading', { name: hotel.followUp.subject })).toBeInTheDocument()
  })
})
