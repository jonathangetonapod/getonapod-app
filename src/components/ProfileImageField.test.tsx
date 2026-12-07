import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { toast } from 'sonner'

import { ProfileImageField } from '@/components/ProfileImageField'
import { prepareProfileImage } from '@/lib/profileImage'

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))
vi.mock('@/lib/profileImage', () => ({ PROFILE_IMAGE_ACCEPT: 'image/*', prepareProfileImage: vi.fn() }))

const save = vi.fn()
const onSaved = vi.fn()
const renderField = (props: Partial<Parameters<typeof ProfileImageField>[0]> = {}) => render(
  <QueryClientProvider client={new QueryClient()}>
    <ProfileImageField kind="logo" label="Company logo" detail="Any image." url={null} save={save} onSaved={onSaved} {...props} />
  </QueryClientProvider>,
)
const choose = () => fireEvent.change(screen.getByLabelText('Company logo file'), {
  target: { files: [new File(['x'], 'logo.png', { type: 'image/png' })] },
})

describe('ProfileImageField', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    save.mockResolvedValue(undefined)
  })

  it('uploads the prepared picture, then reloads', async () => {
    const prepared = { kind: 'logo' as const, mime_type: 'image/png', image_base64: 'AAAA' }
    vi.mocked(prepareProfileImage).mockResolvedValue(prepared)
    renderField()
    expect(screen.queryByRole('button', { name: 'Remove company logo' })).not.toBeInTheDocument()
    choose()
    await waitFor(() => expect(onSaved).toHaveBeenCalled())
    expect(save).toHaveBeenCalledWith(prepared)
  })

  it('removes a picture that is set', async () => {
    renderField({ url: 'https://example.com/logo.png' })
    fireEvent.click(screen.getByRole('button', { name: 'Remove company logo' }))
    await waitFor(() => expect(save).toHaveBeenCalledWith({ kind: 'logo', remove: true }))
  })

  it('says why a picture could not be used, and saves nothing', async () => {
    vi.mocked(prepareProfileImage).mockRejectedValue(new Error('That image could not be read.'))
    renderField()
    choose()
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('That image could not be read.'))
    expect(save).not.toHaveBeenCalled()
  })

  it('is switched off in a preview', () => {
    renderField({ disabled: true })
    expect(screen.getByRole('button', { name: 'Upload company logo' })).toBeDisabled()
  })
})
