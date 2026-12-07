import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { ClientPictures } from '@/components/workspace/client/ClientPictures'
import { getWorkspaceOnboardingDetail } from '@/services/workspaceOnboarding'

vi.mock('@/services/clients', () => ({ setWorkspaceClientImage: vi.fn() }))
vi.mock('@/services/workspaceOnboarding', () => ({ getWorkspaceOnboardingDetail: vi.fn() }))

const photoUrl = 'https://db.example.com/storage/v1/object/public/client-assets/client-images/c/photo-1.jpg'
const signedUrl = 'https://db.example.com/storage/v1/object/sign/workspace-onboarding-assets/a.png?token=abc'
const renderPictures = (props: { photo?: string | null; canManage?: boolean; onboardingId?: string | null } = {}) => render(
  <QueryClientProvider client={new QueryClient()}>
    <ClientPictures
      workspaceId="w"
      client={{ id: 'c', name: 'Jane Doe', photo_url: props.photo ?? null, company_logo_url: null }}
      initials="JD"
      canManage={props.canManage ?? false}
      onboardingId={props.onboardingId ?? null}
      onChanged={vi.fn()}
    />
  </QueryClientProvider>,
)

describe('ClientPictures', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(getWorkspaceOnboardingDetail).mockResolvedValue({
      definition: { sections: [{ questions: [{ id: 'q', label: 'Headshot' }] }] },
      assets: [
        { id: 'a', question_id: 'q', original_name: 'me.png', mime_type: 'image/png', signed_url: signedUrl },
        { id: 'b', question_id: 'q', original_name: 'kit.pdf', mime_type: 'application/pdf', signed_url: signedUrl },
      ],
    } as never)
  })

  it('lets anyone view and download the photo, but only managers change it', () => {
    renderPictures({ photo: photoUrl })
    expect(screen.getByRole('link', { name: 'Download Jane Doe headshot' }))
      .toHaveAttribute('href', `${photoUrl}?download=jane-doe-headshot.jpg`)
    fireEvent.click(screen.getByRole('button', { name: 'View photo and logo' }))
    expect(screen.getByAltText('Jane Doe: Profile picture')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Replace profile picture' })).not.toBeInTheDocument()
    expect(getWorkspaceOnboardingDetail).not.toHaveBeenCalled()
  })

  it('falls back to the headshot sent with onboarding', async () => {
    renderPictures({ onboardingId: 'o', canManage: true })
    expect(await screen.findByRole('link', { name: 'Download Jane Doe headshot' }))
      .toHaveAttribute('href', `${signedUrl}&download=me.png`)
    fireEvent.click(screen.getByRole('button', { name: 'View photo and logo' }))
    expect(screen.getAllByText('From onboarding')).toHaveLength(1)
    expect(screen.getByRole('button', { name: 'Upload profile picture' })).toBeInTheDocument()
  })

  it('offers no download when there is no picture', () => {
    renderPictures()
    expect(screen.queryByRole('link')).not.toBeInTheDocument()
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  it('gives a manager a visible way to upload when there is no picture', () => {
    renderPictures({ canManage: true })
    fireEvent.click(screen.getByRole('button', { name: 'Upload headshot' }))
    expect(screen.getByRole('button', { name: 'Upload profile picture' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Upload company logo' })).toBeInTheDocument()
  })

  it('still offers the original from onboarding beside a set photo', async () => {
    renderPictures({ photo: photoUrl, onboardingId: 'o' })
    fireEvent.click(screen.getByRole('button', { name: 'View photo and logo' }))
    expect(await screen.findByRole('link', { name: 'Download headshot file me.png' })).toBeInTheDocument()
  })
})
