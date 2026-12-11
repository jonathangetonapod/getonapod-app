import { fireEvent, render, screen, within } from '@testing-library/react'
import { HelmetProvider } from 'react-helmet-async'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'

import DreamClientSprint from './DreamClientSprint'
import { SPRINT_CAL_URL, SPRINT_FAQ, SPRINT_PROFILES } from '@/lib/sprintContent'

const renderPage = () => render(
  <HelmetProvider>
    <MemoryRouter initialEntries={['/']}><DreamClientSprint /></MemoryRouter>
  </HelmetProvider>,
)

describe('DreamClientSprint', () => {
  it('speaks to M&A firms and books a call from every call to action', () => {
    renderPage()
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Meet owners.Before the deal.')
    const links = screen.getAllByRole('link', { name: /book a/iu })
    // Header, hero, price card and the close (the phone bar is hidden at the top).
    expect(links).toHaveLength(4)
    for (const link of links) expect(link).toHaveAttribute('href', SPRINT_CAL_URL)
    for (const link of document.querySelectorAll(`a[href="${SPRINT_CAL_URL}"]`)) {
      expect(link).toHaveAttribute('target', '_blank')
      expect(link.getAttribute('rel')).toContain('noopener')
    }
  })

  it('keeps the price, payment split and guarantee as they were', () => {
    renderPage()
    expect(document.querySelector('.price-amount')).toHaveTextContent('$5,000')
    expect(screen.getAllByText('$2,500')).toHaveLength(2)
    expect(screen.getByRole('heading', { name: 'Five booked in 14 days. Five recorded in 45.' })).toBeInTheDocument()
    expect(screen.getByText(/Your first month of ongoing guest booking is included/u)).toBeInTheDocument()
    expect(screen.getByText(/Ongoing booking afterward: \$2,000\/month/u)).toBeInTheDocument()
  })

  it('labels the case study as a non-M&A show', () => {
    renderPage()
    const proof = document.getElementById('results')
    expect(within(proof).getByText('40+')).toBeInTheDocument()
    expect(proof).toHaveTextContent(/non-M&A podcast/u)
  })

  it('never uses an em dash', () => {
    renderPage()
    expect(document.body.textContent).not.toMatch(/—/u)
    expect(SPRINT_FAQ.map((item) => item.a).join(' ')).not.toMatch(/—/u)
  })

  it('keeps the doors clients and agencies use', () => {
    renderPage()
    expect(screen.getByRole('link', { name: 'Client sign-in' })).toHaveAttribute('href', '/portal/login')
    expect(screen.getByRole('link', { name: 'Agency sign-in' })).toHaveAttribute('href', '/login')
  })

  it('shows the guest picked in the pipeline in the outreach studio', () => {
    renderPage()
    const guest = SPRINT_PROFILES.buy[1]
    fireEvent.click(screen.getByRole('button', { name: 'Buy-side' }))
    fireEvent.click(screen.getByRole('button', { name: `Explore ${guest.company}, ${guest.role}` }))
    expect(screen.getByRole('heading', { name: guest.subject })).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: /Buy-side investor/u })).toHaveAttribute('aria-selected', 'true')

    fireEvent.click(screen.getByRole('button', { name: /See what the guest sees/u }))
    expect(screen.getByRole('heading', { name: guest.show })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /Stay in touch/u }))
    fireEvent.click(screen.getByRole('button', { name: 'No response' }))
    expect(screen.getByText('Respect their time.')).toBeInTheDocument()
  })

  it('works out the illustrative fee arithmetic', () => {
    renderPage()
    expect(screen.getByText('10×')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '$100K' }))
    expect(screen.getByText('20×')).toBeInTheDocument()
  })
})
