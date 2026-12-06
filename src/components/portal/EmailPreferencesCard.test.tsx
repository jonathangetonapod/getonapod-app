import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { EmailPreferencesCard } from '@/components/portal/EmailPreferencesCard'
import { setPortalEmailPreferences, setPortalNotifications } from '@/services/clientPortal'

vi.mock('@/services/clientPortal', () => ({ setPortalEmailPreferences: vi.fn(), setPortalNotifications: vi.fn() }))

const PREFS = { shortlist_ready: true, booking_confirmed: false, episode_published: true, weekly_digest: false }

const renderCard = (props: Partial<Parameters<typeof EmailPreferencesCard>[0]> = {}) => render(
  <QueryClientProvider client={new QueryClient()}>
    <EmailPreferencesCard clientId="c1" enabled preferences={PREFS} readOnly={false} ready {...props} />
  </QueryClientProvider>,
)

describe('EmailPreferencesCard', () => {
  beforeEach(() => vi.clearAllMocks())

  it('shows one switch per email, as saved', () => {
    renderCard()
    expect(screen.getByRole('switch', { name: /New shows to review/ })).toBeChecked()
    expect(screen.getByRole('switch', { name: /Recording booked/ })).not.toBeChecked()
    expect(screen.getByRole('switch', { name: /Episode live/ })).toBeChecked()
  })

  it('saves only the switch that changed', async () => {
    vi.mocked(setPortalEmailPreferences).mockResolvedValue({ ...PREFS, booking_confirmed: true })
    renderCard()
    fireEvent.click(screen.getByRole('switch', { name: /Recording booked/ }))
    await waitFor(() => expect(setPortalEmailPreferences).toHaveBeenCalledWith('c1', { booking_confirmed: true }))
  })

  it('hides the weekly summary until a digest is actually sent', () => {
    renderCard()
    expect(screen.queryByText('Weekly summary')).not.toBeInTheDocument()
    renderCard({ digestAvailable: true })
    expect(screen.getByRole('switch', { name: /Weekly summary/ })).not.toBeChecked()
  })

  it('with the master switch off, says all emails are off', () => {
    renderCard({ enabled: false })
    expect(screen.getByText(/All emails are off/)).toBeInTheDocument()
    expect(screen.queryByRole('switch', { name: /Episode live/ })).not.toBeInTheDocument()
  })

  it('in preview, every switch is disabled and nothing is saved', () => {
    renderCard({ readOnly: true })
    for (const toggle of screen.getAllByRole('switch')) expect(toggle).toBeDisabled()
    fireEvent.click(screen.getByRole('switch', { name: 'Email updates' }))
    expect(setPortalNotifications).not.toHaveBeenCalled()
  })
})
