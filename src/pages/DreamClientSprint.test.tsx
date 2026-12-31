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
  it('unlocks scrolling when the mobile navigation closes or the viewport widens', () => {
    renderPage()
    const toggle = screen.getByRole('button', { name: 'Open navigation' })
    fireEvent.click(toggle)
    expect(document.body).toHaveClass('goap-menu-open')
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(document.body).not.toHaveClass('goap-menu-open')
    expect(toggle).toHaveFocus()
    fireEvent.click(toggle)
    fireEvent.resize(window)
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(document.body).not.toHaveClass('goap-menu-open')
  })

  it('speaks to B2B companies and books a call from every call to action', () => {
    renderPage()
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Can’t reach your ideal prospects through cold email or paid ads?Invite them onto your podcast.')
    const links = screen.getAllByRole('link', { name: /book a/iu })
    // Header, hero, price card and the close (the phone bar is hidden at the top).
    expect(links).toHaveLength(4)
    for (const link of links) expect(link).toHaveAttribute('href', SPRINT_CAL_URL)
    for (const link of document.querySelectorAll(`a[href="${SPRINT_CAL_URL}"]`)) {
      expect(link).toHaveAttribute('target', '_blank')
      expect(link.getAttribute('rel')).toContain('noopener')
    }
  })

  it('shows the $10,000 price and two $5,000 payments', () => {
    renderPage()
    expect(document.querySelector('.price-amount')).toHaveTextContent('$10,000')
    expect(screen.getAllByText('$5,000')).toHaveLength(2)
    expect(screen.getByText('At signing')).toBeInTheDocument()
    expect(screen.getByText('When ready to launch')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Five ideal prospects booked. Or your money back.' })).toBeInTheDocument()
    expect(document.querySelector('.guarantee-card')).toHaveTextContent('within one year of launch, you get your full $10,000 back')
    expect(document.body.textContent).not.toMatch(/work for free|two more on us/u)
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

  it('carries a selected guest into the invitation walkthrough', () => {
    renderPage()
    const guest = SPRINT_PROFILES.buy[1]
    fireEvent.click(screen.getByRole('button', { name: 'Operations & data leaders' }))
    expect(screen.getByRole('heading', { name: guest.subject })).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: /Customer research/u })).toHaveAttribute('aria-selected', 'true')

    fireEvent.click(screen.getByRole('button', { name: /See what the guest sees/u }))
    expect(screen.getByRole('heading', { name: guest.show })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /Stay in touch/u }))
    fireEvent.click(screen.getByRole('button', { name: 'No response' }))
    expect(screen.getByText('Respect their time.')).toBeInTheDocument()
  })

  it('shows the buyer relationship and partnership examples', () => {
    renderPage()
    fireEvent.click(screen.getByRole('button', { name: 'CTOs & technical leaders' }))
    expect(screen.getByRole('heading', { name: SPRINT_PROFILES.sell[0].subject })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('tab', { name: /Partnerships/u }))
    expect(screen.getByRole('heading', { name: SPRINT_PROFILES.referral[0].subject })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Stay in touch/u }))
    fireEvent.click(screen.getByRole('button', { name: 'Open to talking business' }))
    expect(screen.getByText(/Let’s compare the types of clients/u)).toBeInTheDocument()
  })

  it('keeps the offer scope and launch milestones visible in the hero', () => {
    renderPage()
    const hero = document.querySelector('.new-hero')
    expect(hero).toHaveTextContent('Five ideal prospects booked within one year of launch, or your money back.')
    expect(hero).toHaveTextContent('No clips. Editing and publishing stay with you.')
    expect(hero).toHaveTextContent('hard to reach through cold email or paid ads')
    expect(screen.getByRole('link', { name: 'See terms ↗' })).toHaveAttribute('href', '#pricing')
  })
  it('lets visitors inspect responsibilities with the keyboard', () => {
    renderPage()
    const first = screen.getByRole('tab', { name: 'We handle' })
    fireEvent.keyDown(first, { key: 'ArrowRight' })
    expect(screen.getByRole('tab', { name: 'You handle' })).toHaveFocus()
    expect(screen.getByRole('tabpanel', { name: 'You handle' })).toHaveTextContent('Keep six recording slots open each week')
    fireEvent.keyDown(screen.getByRole('tab', { name: 'You handle' }), { key: 'End' })
    expect(screen.getByRole('tabpanel', { name: 'Not included' })).toHaveTextContent('Clips and social posting')
  })

  it('starts a newly selected profile at the invitation', () => {
    renderPage()
    fireEvent.click(screen.getByRole('button', { name: /Stay in touch/u }))
    fireEvent.change(screen.getByLabelText('Choose a guest profile'), { target: { value: '1' } })
    expect(screen.getByRole('heading', { name: SPRINT_PROFILES.sell[1].subject })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /01\s*Invitation/u })).toHaveAttribute('aria-pressed', 'true')
  })

  it('opens a shared example at the selected guest and stage', () => {
    const originalUrl = window.location.href
    try {
      window.history.replaceState(null, '', '/?audience=buy&guest=1&stage=follow')
      renderPage()
      expect(screen.getByLabelText('Choose a guest profile')).toHaveValue('1')
      expect(screen.getByRole('tab', { name: /Customer research/u })).toHaveAttribute('aria-selected', 'true')
      expect(screen.getByRole('heading', { name: 'Keep the relationship going.' })).toBeInTheDocument()
    } finally {
      window.history.replaceState(null, '', originalUrl)
    }
  })

  it.each(['audience=__proto__&guest=0', 'audience=sell&guest=-1', 'audience=sell&guest=1.5&stage=unknown'])('safely handles invalid shared parameters: %s', (query) => {
    const originalUrl = window.location.href
    try {
      window.history.replaceState(null, '', `/?${query}`)
      renderPage()
      expect(screen.getByRole('heading', { name: SPRINT_PROFILES.sell[0].subject })).toBeInTheDocument()
    } finally {
      window.history.replaceState(null, '', originalUrl)
    }
  })

})
