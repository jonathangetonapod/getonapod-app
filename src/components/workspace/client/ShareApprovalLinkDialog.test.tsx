import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { ShareApprovalLinkDialog } from '@/components/workspace/client/ShareApprovalLinkDialog'

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))

const url = 'https://agency.example/client/jane-smith-a1b2c3d4e5'

const renderDialog = (overrides = {}) => render(
  <MemoryRouter>
    <ShareApprovalLinkDialog
      open
      onOpenChange={() => {}}
      url={url}
      clientName="Jane Smith"
      contactPerson="Jane Smith"
      clientEmail="jane@example.com"
      agencyName="Acme Media"
      podcastCount={5}
      reviewedCount={0}
      previewHref="/client/jane-smith-a1b2c3d4e5?preview=1"
      {...overrides}
    />
  </MemoryRouter>,
)

describe('ShareApprovalLinkDialog', () => {
  it('shows the link and a ready message, and copies each', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.assign(navigator, { clipboard: { writeText } })
    renderDialog()

    expect(screen.getByLabelText('Link')).toHaveValue(url)
    const message = screen.getByLabelText('Message') as HTMLTextAreaElement
    expect(message.value).toContain('5 shows picked for you')

    fireEvent.click(screen.getByRole('button', { name: 'Copy' }))
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(url))

    fireEvent.change(message, { target: { value: 'Edited note ' + url } })
    fireEvent.click(screen.getByRole('button', { name: 'Copy message' }))
    await waitFor(() => expect(writeText).toHaveBeenLastCalledWith('Edited note ' + url))
  })

  it('offers email to the client and a preview that records nothing', () => {
    renderDialog()
    const email = screen.getByRole('link', { name: /Open in email/ })
    expect(email.getAttribute('href')).toMatch(/^mailto:jane%40example\.com\?subject=Your%20podcast%20shortlist&body=/)
    expect(screen.getByRole('link', { name: /Preview/ }).getAttribute('href')).toBe('/client/jane-smith-a1b2c3d4e5?preview=1')
  })

  it('warns when the shortlist is empty and hides email without an address', () => {
    renderDialog({ podcastCount: 0, clientEmail: null })
    expect(screen.getByText(/no shows yet/)).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /Open in email/ })).not.toBeInTheDocument()
  })

  it('names the shows, and asks about those shows, when the link is for particular ones', () => {
    renderDialog({ url: `${url}?shows=a%2Cb`, showNames: ['The Clear Leader', 'Founder Signal'], podcastCount: 0 })
    expect(screen.getByRole('heading', { name: 'Share 2 shows with Jane Smith' })).toBeInTheDocument()
    const message = screen.getByLabelText('Message') as HTMLTextAreaElement
    expect(message.value).toContain('- The Clear Leader\n- Founder Signal')
    expect(message.value.trim().endsWith(`${url}?shows=a%2Cb`)).toBe(true)
    expect(screen.queryByText(/no shows yet/)).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Open in email/ }).getAttribute('href')).toContain('subject=2%20podcasts%20for%20you%20to%20review')
  })

  it('titles a single-show share with the show', () => {
    renderDialog({ showNames: ['The Clear Leader'] })
    expect(screen.getByRole('heading', { name: 'Share The Clear Leader with Jane Smith' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Open in email/ }).getAttribute('href')).toContain('subject=A%20podcast%20for%20you%3A%20The%20Clear%20Leader')
  })
})
