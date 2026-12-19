import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { toast } from 'sonner'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ownDomainProblem, WorkspaceOwnDomainCard } from '@/components/workspace/WorkspaceOwnDomainCard'
import {
  addWorkspaceOwnDomain,
  checkWorkspaceOwnDomain,
  getWorkspaceOwnDomain,
  removeWorkspaceOwnDomain,
  type WorkspaceOwnDomain,
  type WorkspaceOwnDomainView,
} from '@/services/workspaceOwnDomain'

vi.mock('@/services/workspaceOwnDomain', () => ({
  addWorkspaceOwnDomain: vi.fn(),
  checkWorkspaceOwnDomain: vi.fn(),
  getWorkspaceOwnDomain: vi.fn(),
  removeWorkspaceOwnDomain: vi.fn(),
  workspaceOwnDomainQueryKey: (workspaceId: string) => ['workspace-own-domain', workspaceId],
}))
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), message: vi.fn() } }))

const workspaceId = '11111111-1111-4111-8111-111111111111'

const domain = (overrides: Partial<WorkspaceOwnDomain> = {}): WorkspaceOwnDomain => ({
  id: '22222222-2222-4222-8222-222222222222',
  hostname: 'podcasts.agency.com',
  status: 'awaiting_dns',
  is_primary: false,
  dns_record_type: 'CNAME',
  dns_record_name: 'podcasts',
  dns_record_value: 'ssl.getonapod.com',
  last_error: null,
  last_checked_at: null,
  activated_at: null,
  ...overrides,
})

const view = (domains: WorkspaceOwnDomain[] = [], overrides: Partial<WorkspaceOwnDomainView> = {}): WorkspaceOwnDomainView => ({
  can_manage: true,
  platform_host: 'getonapod.com',
  cname_target: 'w0123456789abcdef0123.customers.getonapod.com',
  domains,
  ...overrides,
})

function renderCard() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  return render(<QueryClientProvider client={client}><WorkspaceOwnDomainCard workspaceId={workspaceId} /></QueryClientProvider>)
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(getWorkspaceOwnDomain).mockResolvedValue(view())
})

describe('ownDomainProblem', () => {
  it('accepts a subdomain, however it was typed', () => {
    expect(ownDomainProblem('', 'getonapod.com')).toBeNull()
    expect(ownDomainProblem('podcasts.agency.com', 'getonapod.com')).toBeNull()
    expect(ownDomainProblem('https://Podcasts.Agency.com/portal', 'getonapod.com')).toBeNull()
  })

  it('refuses the address a website is already on, and suggests a subdomain', () => {
    expect(ownDomainProblem('agency.com', 'getonapod.com')).toMatch(/Use a subdomain such as podcasts\.agency\.com/u)
    expect(ownDomainProblem('www.agency.com', 'getonapod.com')).toMatch(/Use a subdomain such as podcasts\.agency\.com/u)
  })

  it('refuses our own address and anything that is not an address', () => {
    expect(ownDomainProblem('clients.getonapod.com', 'getonapod.com')).toMatch(/That is our address/u)
    expect(ownDomainProblem('podcasts', 'getonapod.com')).toMatch(/Enter an address like/u)
    expect(ownDomainProblem('pod casts.agency.com', 'getonapod.com')).toMatch(/Enter an address like/u)
  })
})

describe('WorkspaceOwnDomainCard', () => {
  it('tells an owner with no address that client links are on the platform, and takes one', async () => {
    vi.mocked(addWorkspaceOwnDomain).mockResolvedValue(undefined)
    renderCard()
    expect(await screen.findByText(/Your clients open their portal, dashboards and intake on getonapod\.com/u)).toBeInTheDocument()

    const add = screen.getByRole('button', { name: 'Add address' })
    expect(add).toBeDisabled()
    fireEvent.change(screen.getByLabelText('The address your clients should see'), { target: { value: 'https://Podcasts.Agency.com/' } })
    fireEvent.click(add)

    await waitFor(() => expect(addWorkspaceOwnDomain).toHaveBeenCalledWith(workspaceId, 'podcasts.agency.com'))
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Address added. Create the DNS record shown below to switch it on.'))
    expect(getWorkspaceOwnDomain).toHaveBeenCalledTimes(2)
  })

  it('will not send an address that would replace the agency website', async () => {
    renderCard()
    fireEvent.change(await screen.findByLabelText('The address your clients should see'), { target: { value: 'agency.com' } })
    expect(screen.getByText(/pointing it here would replace your site/u)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Add address' })).toBeDisabled()
    fireEvent.submit(screen.getByLabelText('The address your clients should see').closest('form') as HTMLFormElement)
    expect(addWorkspaceOwnDomain).not.toHaveBeenCalled()
  })

  it('says why the server refused an address', async () => {
    vi.mocked(addWorkspaceOwnDomain).mockRejectedValue(new Error('That address is already in use.'))
    renderCard()
    fireEvent.change(await screen.findByLabelText('The address your clients should see'), { target: { value: 'podcasts.agency.com' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add address' }))
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('That address is already in use.'))
    expect(screen.getByLabelText('The address your clients should see')).toHaveValue('podcasts.agency.com')
  })

  it('shows the owner of a claimed domain the record that takes it back', async () => {
    vi.mocked(addWorkspaceOwnDomain).mockRejectedValue(Object.assign(new Error('That address is already claimed.'), { code: 'HOSTNAME_TAKEN' }))
    renderCard()
    const field = await screen.findByLabelText('The address your clients should see')
    fireEvent.change(field, { target: { value: 'podcasts.agency.com' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add address' }))

    const notice = await screen.findByRole('alert')
    expect(notice).toHaveTextContent('podcasts.agency.com has already been claimed by another workspace.')
    expect(notice).toHaveTextContent('If the domain is yours, you can take it back.')
    expect(notice).toHaveTextContent('CNAME')
    expect(notice).toHaveTextContent('w0123456789abcdef0123.customers.getonapod.com')
    // Said in the card, where it stays, and not in a toast that goes.
    expect(toast.error).not.toHaveBeenCalled()
    expect(field).toHaveValue('podcasts.agency.com')

    // The record is in place: the same address now goes through.
    vi.mocked(addWorkspaceOwnDomain).mockResolvedValue(undefined)
    fireEvent.click(screen.getByRole('button', { name: 'Add address' }))
    await waitFor(() => expect(addWorkspaceOwnDomain).toHaveBeenCalledTimes(2))
    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument())
  })

  it('drops the take-back notice once a different address is typed', async () => {
    vi.mocked(addWorkspaceOwnDomain).mockRejectedValue(Object.assign(new Error('That address is already claimed.'), { code: 'HOSTNAME_TAKEN' }))
    renderCard()
    const field = await screen.findByLabelText('The address your clients should see')
    fireEvent.change(field, { target: { value: 'podcasts.agency.com' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add address' }))
    await screen.findByRole('alert')
    fireEvent.change(field, { target: { value: 'shows.agency.com' } })
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('only says an address is in use where there is no record that could prove otherwise', async () => {
    vi.mocked(getWorkspaceOwnDomain).mockResolvedValue(view([], { cname_target: null }))
    vi.mocked(addWorkspaceOwnDomain).mockRejectedValue(Object.assign(new Error('That address is already in use. If it is yours, contact support'), { code: 'HOSTNAME_TAKEN' }))
    renderCard()
    fireEvent.change(await screen.findByLabelText('The address your clients should see'), { target: { value: 'podcasts.agency.com' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add address' }))
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('That address is already in use. If it is yours, contact support'))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('says what the last check found when the record points at the wrong value', async () => {
    vi.mocked(getWorkspaceOwnDomain).mockResolvedValue(view([domain({
      dns_record_value: 'w0123456789abcdef0123.customers.getonapod.com',
      last_error: 'The DNS record for podcasts.agency.com does not point at w0123456789abcdef0123.customers.getonapod.com. Set its value to that',
    })]))
    renderCard()
    expect(await screen.findByText(/Last check: The DNS record for podcasts\.agency\.com does not point at w0123456789abcdef0123\.customers\.getonapod\.com\. Set its value to that\./u)).toBeInTheDocument()
  })

  it('says links stay on the platform until the DNS record is live, and shows the record', async () => {
    vi.mocked(getWorkspaceOwnDomain).mockResolvedValue(view([domain()]))
    vi.mocked(checkWorkspaceOwnDomain).mockResolvedValue('awaiting_dns')
    renderCard()

    expect(await screen.findByText(/Not live yet\. Until it is, the links in your client emails and your portal address stay on getonapod\.com\./u)).toBeInTheDocument()
    expect(screen.getByText('Waiting for your DNS record')).toBeInTheDocument()
    expect(screen.getByText('CNAME')).toBeInTheDocument()
    expect(screen.getByText('podcasts')).toBeInTheDocument()
    expect(screen.getByText('ssl.getonapod.com')).toBeInTheDocument()
    expect(screen.getByText(/set Proxy status to DNS only/u)).toBeInTheDocument()
    // One address through this door: the form goes once there is one.
    expect(screen.queryByRole('button', { name: 'Add address' })).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Check now' }))
    await waitFor(() => expect(checkWorkspaceOwnDomain).toHaveBeenCalledWith(workspaceId, domain().id))
    await waitFor(() => expect(toast.message).toHaveBeenCalledWith('The record is not visible yet. This is checked again every minute.'))
  })

  it('keeps the warning while the certificate is being issued', async () => {
    vi.mocked(getWorkspaceOwnDomain).mockResolvedValue(view([domain({ status: 'provisioning' })]))
    renderCard()
    expect(await screen.findByText('Almost live')).toBeInTheDocument()
    expect(screen.getByText(/stay on getonapod\.com\. Your record is in place and the secure certificate is being issued/u)).toBeInTheDocument()
    expect(screen.getByText('The record you created:')).toBeInTheDocument()
  })

  it('shows a live address as the one client links use', async () => {
    vi.mocked(getWorkspaceOwnDomain).mockResolvedValue(view([domain({ status: 'active', is_primary: true })]))
    renderCard()
    expect(await screen.findByText('Live')).toBeInTheDocument()
    expect(screen.getByText(/Your clients open their portal, dashboards and intake on podcasts\.agency\.com/u)).toBeInTheDocument()
    expect(screen.getByText(/New client links use this address/u)).toBeInTheDocument()
    expect(screen.queryByText(/Not live yet/u)).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Check now' })).not.toBeInTheDocument()
    expect(screen.queryByText('ssl.getonapod.com')).not.toBeInTheDocument()
  })

  it('says a failed address has put client links back on the platform', async () => {
    vi.mocked(getWorkspaceOwnDomain).mockResolvedValue(view([domain({ status: 'failed', last_error: 'The DNS record no longer points here' })]))
    renderCard()
    expect(await screen.findByText('Not working')).toBeInTheDocument()
    expect(screen.getByText(/This address is not working, so client links are on getonapod\.com\. The DNS record no longer points here\./u)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Check now' })).toBeInTheDocument()
  })

  it('does not let an owner remove an address that support turned off', async () => {
    vi.mocked(getWorkspaceOwnDomain).mockResolvedValue(view([domain({ status: 'disabled' })]))
    renderCard()
    expect(await screen.findByText('Turned off')).toBeInTheDocument()
    expect(screen.getByText(/This address has been turned off, so client links are on getonapod\.com\. Contact support/u)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Remove' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Check now' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Add address' })).not.toBeInTheDocument()
  })

  it('removes an address only after the owner confirms what that undoes', async () => {
    vi.mocked(getWorkspaceOwnDomain).mockResolvedValue(view([domain({ status: 'active', is_primary: true })]))
    vi.mocked(removeWorkspaceOwnDomain).mockResolvedValue(undefined)
    renderCard()
    fireEvent.click(await screen.findByRole('button', { name: 'Remove' }))
    expect(screen.getByText('Remove podcasts.agency.com?')).toBeInTheDocument()
    expect(screen.getByText(/Links you have already sent on podcasts\.agency\.com will stop working/u)).toBeInTheDocument()
    expect(removeWorkspaceOwnDomain).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: 'Remove address' }))
    await waitFor(() => expect(removeWorkspaceOwnDomain).toHaveBeenCalledWith(workspaceId, domain().id))
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Address removed.'))
  })

  it('shows an admin where the address has got to without a way to change it', async () => {
    vi.mocked(getWorkspaceOwnDomain).mockResolvedValue(view([domain()], { can_manage: false }))
    renderCard()
    expect(await screen.findByText(/Not live yet/u)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Check now' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Remove' })).not.toBeInTheDocument()
  })

  it('tells an admin with no address that the owner adds one', async () => {
    vi.mocked(getWorkspaceOwnDomain).mockResolvedValue(view([], { can_manage: false }))
    renderCard()
    expect(await screen.findByText('Only the workspace owner can add an address.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Add address' })).not.toBeInTheDocument()
  })

  it('offers another try when the address could not be read', async () => {
    vi.mocked(getWorkspaceOwnDomain).mockRejectedValue(new Error('Your web address could not be loaded.'))
    renderCard()
    expect(await screen.findByText('Your web address could not be loaded.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Add address' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    await waitFor(() => expect(getWorkspaceOwnDomain).toHaveBeenCalledTimes(2))
  })
})
