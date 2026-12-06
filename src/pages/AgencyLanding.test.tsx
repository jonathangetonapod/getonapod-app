import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen } from '@testing-library/react'
import { HelmetProvider } from 'react-helmet-async'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'

import AgencyLanding from './AgencyLanding'

function renderPage() {
  const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } })
  return render(
    <HelmetProvider>
      <QueryClientProvider client={client}>
        <MemoryRouter><AgencyLanding /></MemoryRouter>
      </QueryClientProvider>
    </HelmetProvider>,
  )
}

describe('AgencyLanding', () => {
  it('renders its content and points at the two doors', () => {
    renderPage()
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(/more podcasts, in less time/iu)
    expect(screen.getByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '/login')
    expect(screen.getByRole('main')).toBeInTheDocument()
    // #tour sits below the hero and below the primary call to action, so a
    // keyboard user who skipped was skipping past the thing they came for.
    expect(screen.getByRole('link', { name: /skip to content/iu })).toHaveAttribute('href', '#main')
  })

  /*
   * Every screenshot is a file dropped into public/shots. Until one is there the
   * frame must degrade to a placeholder rather than a broken-image icon, and the
   * page must still be readable.
   */
  it('falls back to a named placeholder when a screenshot is missing', () => {
    renderPage()
    const hero = screen.getByAltText(/the workspace/iu)
    fireEvent.error(hero)
    expect(screen.queryByAltText(/the workspace/iu)).toBeNull()
    expect(screen.getByText(/shots\/hero\.png/u)).toBeInTheDocument()
  })

  // The plan's unit is derived from the ledger prices, so the page cannot
  // drift from what a click actually costs.
  it('prices the plans in shortlists, from the credit table', () => {
    renderPage()
    expect(screen.getByRole('heading', { name: 'One workspace. $99 a month.' })).toBeInTheDocument()
    expect(screen.getByText('Unlimited clients and team members')).toBeInTheDocument()
    expect(screen.queryByText(/credits a month/)).not.toBeInTheDocument()
  })

  // Anyone can create a workspace now; every call to action goes to /signup,
  // and the page itself takes no payment.
  it('sends every call to action to sign-up, never to a checkout', () => {
    renderPage()
    const ctas = [
      ...screen.getAllByRole('link', { name: 'Create your workspace' }),
      screen.getByRole('link', { name: 'Get started' }),
    ]
    expect(ctas.length).toBeGreaterThanOrEqual(4)
    for (const cta of ctas) expect(cta).toHaveAttribute('href', '/signup')
    expect(screen.queryByRole('link', { name: /request to join/iu })).not.toBeInTheDocument()
    expect(document.querySelector('a[href*="checkout"]')).toBeNull()
  })

  it('still offers a call for anyone who wants to talk first', () => {
    renderPage()
    expect(screen.getByRole('link', { name: /book a 30-minute call/iu })).toHaveAttribute('href', expect.stringContaining('cal.com'))
  })
})
