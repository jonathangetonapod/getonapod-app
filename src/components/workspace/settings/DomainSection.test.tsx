import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { DomainSection } from '@/components/workspace/settings/DomainSection'
import { domainProgress } from '@/lib/domainProgress'
import { getWorkspaceOwnDomain, type WorkspaceOwnDomain } from '@/services/workspaceOwnDomain'

// The card does the work and has its own tests.
vi.mock('@/components/workspace/WorkspaceOwnDomainCard', () => ({ WorkspaceOwnDomainCard: () => <div>Domain card</div> }))
vi.mock('@/services/workspaceOwnDomain', () => ({
  getWorkspaceOwnDomain: vi.fn(),
  workspaceOwnDomainQueryKey: (id: string) => ['workspace-own-domain', id],
}))

const workspaceId = '11111111-1111-4111-8111-111111111111'
const domain = (status: WorkspaceOwnDomain['status']) => ({
  id: 'd1', hostname: 'clients.agency.com', status, is_primary: true,
  dns_record_type: 'CNAME', dns_record_value: 'target.example', last_error: null,
} as WorkspaceOwnDomain)

const renderSection = () => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <DomainSection workspaceId={workspaceId} />
  </QueryClientProvider>,
)

describe('custom domain setup steps', () => {
  beforeEach(() => vi.clearAllMocks())

  it('reads how far an address has come from its status', () => {
    expect(domainProgress(undefined)).toEqual({ step: 0, failed: false })
    expect(domainProgress(domain('awaiting_dns'))).toEqual({ step: 1, failed: false })
    expect(domainProgress(domain('provisioning'))).toEqual({ step: 2, failed: false })
    expect(domainProgress(domain('failed'))).toEqual({ step: 2, failed: true })
    expect(domainProgress(domain('active'))).toEqual({ step: 4, failed: false })
  })

  it('starts on choosing an address when there is none', async () => {
    vi.mocked(getWorkspaceOwnDomain).mockResolvedValue({ can_manage: true, platform_host: 'getonapod.com', cname_target: null, domains: [] })
    renderSection()
    const steps = await screen.findByRole('list', { name: 'Setup progress' })
    expect(within(steps).getByText('Choose an address').closest('li')).toHaveAttribute('aria-current', 'step')
    expect(screen.getByText('Domain card')).toBeInTheDocument()
  })

  it('marks the DNS step while the record is awaited, and the check as stopped when it fails', async () => {
    vi.mocked(getWorkspaceOwnDomain).mockResolvedValue({ can_manage: true, platform_host: 'getonapod.com', cname_target: null, domains: [domain('failed')] })
    renderSection()
    const steps = await screen.findByRole('list', { name: 'Setup progress' })
    expect(within(steps).getByText('Choose an address').closest('li')).toHaveTextContent('(done)')
    const verify = within(steps).getByText('We verify it').closest('li') as HTMLElement
    expect(verify).toHaveAttribute('aria-current', 'step')
    expect(verify).toHaveTextContent('(needs attention)')
  })
})
