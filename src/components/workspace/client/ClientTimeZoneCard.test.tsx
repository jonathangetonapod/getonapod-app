import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { toast } from 'sonner'

import { ClientTimeZoneCard } from '@/components/workspace/client/ClientTimeZoneCard'
import { setWorkspaceClientTimeZone } from '@/services/clients'

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))
vi.mock('@/services/clients', () => ({ setWorkspaceClientTimeZone: vi.fn() }))

const onSaved = vi.fn()
const renderCard = (timeZone: string | null, canManage = true) => render(
  <QueryClientProvider client={new QueryClient()}>
    <ClientTimeZoneCard workspaceId="w" clientId="c" timeZone={timeZone} canManage={canManage} onSaved={onSaved} />
  </QueryClientProvider>,
)
const choose = (value: string) => fireEvent.change(screen.getByLabelText('Preferred time zone'), { target: { value } })

describe('ClientTimeZoneCard', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(setWorkspaceClientTimeZone).mockResolvedValue(undefined)
  })

  it('saves the chosen zone, then reloads', async () => {
    renderCard(null)
    choose('America/Los_Angeles')
    await waitFor(() => expect(onSaved).toHaveBeenCalled())
    expect(setWorkspaceClientTimeZone).toHaveBeenCalledWith('w', 'c', 'America/Los_Angeles')
  })

  it('clears a zone', async () => {
    renderCard('America/New_York')
    choose('')
    await waitFor(() => expect(setWorkspaceClientTimeZone).toHaveBeenCalledWith('w', 'c', null))
  })

  it('goes back to the saved zone when a save fails', async () => {
    vi.mocked(setWorkspaceClientTimeZone).mockRejectedValue(new Error('Not saved.'))
    renderCard('America/New_York')
    choose('Europe/London')
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Not saved.'))
    expect(screen.getByLabelText('Preferred time zone')).toHaveValue('America/New_York')
  })

  it('is read-only for someone who cannot manage the client', () => {
    renderCard('America/New_York', false)
    expect(screen.getByText('Eastern (New York, Toronto)')).toBeInTheDocument()
    expect(screen.queryByLabelText('Preferred time zone')).not.toBeInTheDocument()
  })
})
