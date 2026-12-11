import { fireEvent, render, screen, within } from '@testing-library/react'
import { HelmetProvider } from 'react-helmet-async'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'

import DreamClientSprint from './DreamClientSprint'
import { SPRINT_CAL_URL, SPRINT_FAQ, SPRINT_SAMPLES } from '@/lib/sprintContent'

const renderPage = () => render(
  <HelmetProvider>
    <MemoryRouter initialEntries={['/']}><DreamClientSprint /></MemoryRouter>
  </HelmetProvider>,
)

describe('DreamClientSprint', () => {
  it('speaks to M&A firms and books a call from every call to action', () => {
    renderPage()
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Meet hard-to-reach owners years before they sell.')
    const links = screen.getAllByRole('link', { name: /^book a/iu })
    // Header, hero, after sections 4, 9 and 12, the price card and the close.
    expect(links).toHaveLength(7)
    for (const link of links) expect(link).toHaveAttribute('href', SPRINT_CAL_URL)
  })

  it('keeps the price, payment split and guarantee as they were', () => {
    renderPage()
    expect(document.querySelector('.price')).toHaveTextContent('$5,000')
    expect(screen.getAllByText('$2,500')).toHaveLength(2)
    expect(screen.getByRole('heading', { name: 'Five booked in 14 days. Five recorded in 45.' })).toBeInTheDocument()
    expect(screen.getByText(/Your first month of ongoing guest booking is included/u)).toBeInTheDocument()
  })

  it('labels the case study as a non-M&A show', () => {
    renderPage()
    const proof = screen.getByRole('heading', { name: '40+ guests booked in under 10 days.' }).closest('section')
    expect(within(proof).getByText(/This was not an M&A show/u)).toBeInTheDocument()
  })

  it('never uses an em dash or mentions clips', () => {
    renderPage()
    const text = document.body.textContent
    expect(text).not.toMatch(/\u2014/u)
    expect(text).not.toMatch(/\bclips?\b|retargeting/iu)
    expect(SPRINT_FAQ.map((item) => item.q)).toEqual(expect.arrayContaining([
      'How long until this pays off?',
      'Do I need an audience?',
      'How much of my time?',
      'What about compliance review?',
      'Will owners think I’m pitching them?',
    ]))
  })

  it('keeps the doors clients and agencies use', () => {
    renderPage()
    expect(screen.getByRole('link', { name: 'Client sign-in' })).toHaveAttribute('href', '/portal/login')
    expect(screen.getByRole('link', { name: 'Agency sign-in' })).toHaveAttribute('href', '/login')
  })

  it('shows the samples for the chosen firm and tab', () => {
    renderPage()
    const broker = SPRINT_SAMPLES.find((item) => item.id === 'broker')
    expect(screen.getByRole('heading', { name: SPRINT_SAMPLES[0].invite.subject })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('radio', { name: broker.label }))
    expect(screen.getByRole('heading', { name: broker.invite.subject })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('radio', { name: 'The show page' }))
    expect(screen.getByRole('heading', { name: broker.show.name })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('radio', { name: 'The follow-up' }))
    expect(screen.getByRole('heading', { name: broker.followUp.subject })).toBeInTheDocument()
  })
})
