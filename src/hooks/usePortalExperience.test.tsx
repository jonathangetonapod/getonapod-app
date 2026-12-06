import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { useClientPortal } from '@/contexts/ClientPortalContext'
import { usePortalExperience } from '@/hooks/usePortalExperience'
import { readOverviewSnapshot, writeOverviewSnapshot } from '@/lib/portalOverviewSnapshot'
import { getPortalExperience, type PortalExperienceOverview } from '@/services/clientPortal'

vi.mock('@/contexts/ClientPortalContext', () => ({ useClientPortal: vi.fn() }))
vi.mock('@/services/clientPortal', () => ({ getPortalExperience: vi.fn() }))

const cached = { profile: { name: 'Cached' }, bookings: [] } as unknown as PortalExperienceOverview
const fresh = { profile: { name: 'Fresh' }, bookings: [] } as unknown as PortalExperienceOverview

const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{children}</QueryClientProvider>
)

describe('usePortalExperience', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    window.sessionStorage.clear()
    vi.mocked(useClientPortal).mockReturnValue({ client: { id: 'c1' }, logout: vi.fn() } as never)
  })

  it('draws the last overview at once, then replaces it with fresh data', async () => {
    writeOverviewSnapshot('c1', cached, Date.now() - 5 * 60_000)
    let resolve: (value: PortalExperienceOverview) => void = () => {}
    vi.mocked(getPortalExperience).mockReturnValue(new Promise((done) => { resolve = done }))

    const { result } = renderHook(() => usePortalExperience(), { wrapper })
    expect(result.current.data).toEqual(cached)
    expect(result.current.isLoading).toBe(false)
    // The snapshot is stale on arrival, so the real request goes out.
    expect(getPortalExperience).toHaveBeenCalledWith('c1')

    resolve(fresh)
    await waitFor(() => expect(result.current.data).toEqual(fresh))
    expect(readOverviewSnapshot('c1')?.data).toEqual(fresh)
  })

  it('loads normally with no snapshot, and saves what it loads', async () => {
    vi.mocked(getPortalExperience).mockResolvedValue(fresh)
    const { result } = renderHook(() => usePortalExperience(), { wrapper })
    expect(result.current.isLoading).toBe(true)
    await waitFor(() => expect(result.current.data).toEqual(fresh))
    expect(readOverviewSnapshot('c1')?.data).toEqual(fresh)
  })
})
