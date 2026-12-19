import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { toast } from 'sonner'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { WorkspaceOwnDomainCard } from '@/components/workspace/WorkspaceOwnDomainCard'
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

function renderCard(client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })) {
  return render(<QueryClientProvider client={client}><WorkspaceOwnDomainCard workspaceId={workspaceId} /></QueryClientProvider>)
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(getWorkspaceOwnDomain).mockResolvedValue(view())
  // Every waiting address is checked once on arrival; by default it finds nothing to say.
  vi.mocked(checkWorkspaceOwnDomain).mockResolvedValue({ status: 'awaiting_dns', record: null })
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
    const field = await screen.findByLabelText('The address your clients should see')
    // Half an address is not a mistake yet: nothing is said while it is typed.
    fireEvent.change(field, { target: { value: 'podcasts.agency' } })
    expect(screen.queryByText(/pointing it here would replace your site/u)).not.toBeInTheDocument()
    expect(field).toHaveAttribute('aria-invalid', 'false')
    fireEvent.change(field, { target: { value: 'agency.com' } })
    fireEvent.blur(field)
    expect(screen.getByText(/pointing it here would replace your site/u)).toBeInTheDocument()
    expect(field).toHaveAttribute('aria-invalid', 'true')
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
    // The Name field wants the subdomain alone, here as everywhere.
    expect(screen.getByRole('button', { name: 'Copy the DNS name for podcasts.agency.com' })).toBeInTheDocument()
    expect(notice).not.toHaveTextContent('your record is not visible yet')
    expect(screen.getByRole('link', { name: 'contact support' })).toHaveAttribute('href', expect.stringContaining('mailto:'))

    // Pressed again too soon: the card says it looked, and when.
    fireEvent.click(screen.getByRole('button', { name: 'Add address' }))
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(/Checked at .+: your record is not visible yet/u))

    // A different refusal of the same address leaves the way through on screen.
    vi.mocked(addWorkspaceOwnDomain).mockRejectedValue(Object.assign(new Error('That address could not be checked just now. Try again in a minute'), { code: 'DOMAIN_UNVERIFIABLE' }))
    fireEvent.click(screen.getByRole('button', { name: 'Add address' }))
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('That address could not be checked just now. Try again in a minute'))
    expect(screen.getByRole('alert')).toHaveTextContent('If the domain is yours, you can take it back.')

    // The record is in place: the same address now goes through.
    vi.mocked(addWorkspaceOwnDomain).mockResolvedValue(undefined)
    fireEvent.click(screen.getByRole('button', { name: 'Add address' }))
    await waitFor(() => expect(addWorkspaceOwnDomain).toHaveBeenCalledTimes(4))
    // Nothing left to create: the record that proved it is the one it needs.
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Address added. Your DNS record is already in place, so it should go live within a few minutes.'))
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

  it('opens on what the record says today, not on the wording a scheduled check stored', async () => {
    vi.mocked(getWorkspaceOwnDomain).mockResolvedValue(view([domain({ last_error: 'custom hostname does not CNAME to this zone.' })]))
    vi.mocked(checkWorkspaceOwnDomain).mockResolvedValue({
      status: 'awaiting_dns',
      record: { finding: 'not_found', found: null, expected: 'ssl.getonapod.com' },
    })
    renderCard()
    // Nobody pressed anything.
    expect(await screen.findByTestId('own-domain-check')).toHaveTextContent('No record found for podcasts.agency.com yet.')
    expect(checkWorkspaceOwnDomain).toHaveBeenCalledTimes(1)
    expect(screen.queryByText(/custom hostname does not CNAME/u)).not.toBeInTheDocument()
    expect(toast.error).not.toHaveBeenCalled()
  })

  it('shows an address whose add went through although the answer was lost', async () => {
    vi.mocked(getWorkspaceOwnDomain)
      .mockResolvedValueOnce(view())
      .mockResolvedValue(view([domain()]))
    vi.mocked(addWorkspaceOwnDomain).mockRejectedValue(new Error('The address could not be added. Check your connection and try again.'))
    renderCard()
    fireEvent.change(await screen.findByLabelText('The address your clients should see'), { target: { value: 'podcasts.agency.com' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add address' }))
    // The failure is said, and the card reads the address again anyway.
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('The address could not be added. Check your connection and try again.'))
    expect(await screen.findByText('Waiting for your DNS record')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Add address' })).not.toBeInTheDocument()
  })

  it('brings itself into view when the setup checklist links to it', async () => {
    const scrollIntoView = vi.fn()
    Element.prototype.scrollIntoView = scrollIntoView
    window.location.hash = '#own-domain'
    try {
      renderCard()
      await screen.findByText(/Your clients open their portal/u)
      expect(scrollIntoView).toHaveBeenCalledWith({ block: 'start' })
      expect(scrollIntoView.mock.contexts[0]).toBe(screen.getByTestId('own-domain-card'))
    } finally {
      window.location.hash = ''
    }
  })

  it('tells the owner their record is right while the certificate is issued, and celebrates only when live', async () => {
    vi.mocked(getWorkspaceOwnDomain).mockResolvedValue(view([domain({ status: 'provisioning' })]))
    vi.mocked(checkWorkspaceOwnDomain).mockResolvedValue({
      status: 'provisioning',
      record: { finding: 'correct', found: 'ssl.getonapod.com', expected: 'ssl.getonapod.com' },
    })
    renderCard()
    fireEvent.click(await screen.findByRole('button', { name: 'Check now' }))
    expect(await screen.findByTestId('own-domain-check')).toHaveTextContent('Your DNS record is correct.')
    expect(toast.success).not.toHaveBeenCalled()
  })

  it('announces a live address and shows nothing left to fix', async () => {
    vi.mocked(getWorkspaceOwnDomain)
      .mockResolvedValueOnce(view([domain()]))
      .mockResolvedValue(view([domain({ status: 'active', is_primary: true })]))
    vi.mocked(checkWorkspaceOwnDomain).mockResolvedValue({ status: 'active', record: null })
    renderCard()
    // Found by the check made on arrival: nothing has to be pressed.
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Your address is live.'))
    expect(await screen.findByText('Live')).toBeInTheDocument()
    expect(screen.queryByTestId('own-domain-check')).not.toBeInTheDocument()
  })

  it('says links stay on the platform until the DNS record is live, and shows the record', async () => {
    vi.mocked(getWorkspaceOwnDomain).mockResolvedValue(view([domain()]))
    vi.mocked(checkWorkspaceOwnDomain).mockResolvedValue({
      status: 'awaiting_dns',
      record: { finding: 'doubled_name', found: 'podcasts.agency.com.agency.com', expected: 'ssl.getonapod.com' },
    })
    renderCard()

    expect(await screen.findByText(/Not live yet\. Until it is, the links in your client emails and your portal address stay on getonapod\.com\./u)).toBeInTheDocument()
    expect(screen.getByText('Waiting for your DNS record')).toBeInTheDocument()
    expect(screen.getByText('CNAME')).toBeInTheDocument()
    // The Name field wants the subdomain alone at most DNS hosts.
    expect(screen.getAllByText('podcasts').length).toBeGreaterThan(0)
    expect(screen.getByText(/Most DNS hosts want only/u)).toBeInTheDocument()
    expect(screen.getByText('ssl.getonapod.com')).toBeInTheDocument()
    expect(screen.getByText(/set Proxy status to DNS only/u)).toBeInTheDocument()
    // One address through this door: the form goes once there is one.
    expect(screen.queryByRole('button', { name: 'Add address' })).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Check now' }))
    await waitFor(() => expect(checkWorkspaceOwnDomain).toHaveBeenCalledWith(workspaceId, domain().id))
    // What the record actually says, on the card where it stays.
    const found = await screen.findByTestId('own-domain-check')
    expect(found).toHaveTextContent('The record was saved as podcasts.agency.com.agency.com.')
    expect(found).toHaveTextContent('put only "podcasts" in the Name field')
    expect(toast.message).not.toHaveBeenCalled()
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
    // The team app does not move, and the owner can see the new address working.
    expect(screen.getByText(/Your team still signs in at getonapod\.com/u)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /See your client sign-in page/u })).toHaveAttribute('href', 'https://podcasts.agency.com/portal/login')
  })

  it('asks again by itself every minute while an address is waiting, without a toast', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    try {
      vi.mocked(getWorkspaceOwnDomain).mockResolvedValue(view([domain()]))
      vi.mocked(checkWorkspaceOwnDomain).mockResolvedValue({
        status: 'awaiting_dns',
        record: { finding: 'not_found', found: null, expected: 'ssl.getonapod.com' },
      })
      renderCard()
      await screen.findByText('Waiting for your DNS record')
      // Once on arrival, then again each minute.
      await waitFor(() => expect(checkWorkspaceOwnDomain).toHaveBeenCalledTimes(1))
      await act(async () => { await vi.advanceTimersByTimeAsync(60_000) })
      await waitFor(() => expect(checkWorkspaceOwnDomain).toHaveBeenCalledTimes(2))
      const found = await screen.findByTestId('own-domain-check')
      expect(found).toHaveTextContent('No record found for podcasts.agency.com yet.')
      expect(found).toHaveTextContent(/Checked at .+\. This page checks again every minute while it is open\./u)

      // A check nobody asked for fails quietly.
      vi.mocked(checkWorkspaceOwnDomain).mockRejectedValue(new Error('The address could not be checked.'))
      await act(async () => { await vi.advanceTimersByTimeAsync(60_000) })
      await waitFor(() => expect(checkWorkspaceOwnDomain).toHaveBeenCalledTimes(3))
      expect(toast.error).not.toHaveBeenCalled()
    } finally {
      vi.useRealTimers()
    }
  })

  it('does not check a live address by itself', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    try {
      vi.mocked(getWorkspaceOwnDomain).mockResolvedValue(view([domain({ status: 'active', is_primary: true })]))
      renderCard()
      await screen.findByText('Live')
      await act(async () => { await vi.advanceTimersByTimeAsync(180_000) })
      expect(checkWorkspaceOwnDomain).not.toHaveBeenCalled()
    } finally {
      vi.useRealTimers()
    }
  })

  it('drops what a check found once the address has moved on', async () => {
    vi.mocked(getWorkspaceOwnDomain)
      .mockResolvedValueOnce(view([domain()]))
      .mockResolvedValueOnce(view([domain()]))
      .mockResolvedValue(view([domain({ status: 'provisioning' })]))
    vi.mocked(checkWorkspaceOwnDomain).mockResolvedValue({
      status: 'awaiting_dns',
      record: { finding: 'not_found', found: null, expected: 'ssl.getonapod.com' },
    })
    const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
    renderCard(client)
    expect(await screen.findByTestId('own-domain-check')).toHaveTextContent('No record found')

    // The owner fixes the record, and the next read finds the address moved on.
    await act(async () => { await client.invalidateQueries() })
    expect(await screen.findByText('Almost live')).toBeInTheDocument()
    expect(screen.queryByTestId('own-domain-check')).not.toBeInTheDocument()
    // The live region is still there for the next finding.
    expect(screen.getByRole('status')).toHaveTextContent('podcasts.agency.com: Almost live')
  })

  it('tells an owner whose record is right on a failed address that waiting will not mend it', async () => {
    vi.mocked(getWorkspaceOwnDomain).mockResolvedValue(view([domain({ status: 'failed', last_error: 'This address is no longer set up with the hosting provider. Remove it and add it again' })]))
    vi.mocked(checkWorkspaceOwnDomain)
      // The check on arrival could not be made, so the card says to press.
      .mockRejectedValueOnce(new Error('The address could not be checked.'))
      .mockResolvedValue({
        status: 'failed',
        record: { finding: 'correct', found: 'ssl.getonapod.com', expected: 'ssl.getonapod.com' },
      })
    renderCard()
    // One full stop, whatever the stored text ended with.
    expect(await screen.findByText(/Remove it and add it again\. Press Check now to see what your DNS record says\./u)).toBeInTheDocument()
    expect(screen.getByText('The record this address needs:')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Check now' }))
    const found = await screen.findByTestId('own-domain-check')
    expect(found).toHaveTextContent('Your DNS record is correct, but the address is not being served.')
    expect(found).not.toHaveTextContent('will switch to Live on its own')
  })

  it('keeps an address on screen when a later read of it fails', async () => {
    vi.mocked(getWorkspaceOwnDomain)
      .mockResolvedValueOnce(view([domain()]))
      .mockRejectedValue(new Error('Your web address could not be loaded.'))
    vi.mocked(checkWorkspaceOwnDomain).mockResolvedValue({
      status: 'awaiting_dns',
      record: { finding: 'not_found', found: null, expected: 'ssl.getonapod.com' },
    })
    renderCard()
    fireEvent.click(await screen.findByRole('button', { name: 'Check now' }))
    await waitFor(() => expect(getWorkspaceOwnDomain).toHaveBeenCalledTimes(2))
    expect(screen.getByText('Waiting for your DNS record')).toBeInTheDocument()
    expect(screen.queryByText('Your web address could not be loaded.')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument()
  })

  it('points an owner whose subscription has lapsed at billing', async () => {
    vi.mocked(addWorkspaceOwnDomain).mockRejectedValue(Object.assign(new Error('Your subscription is not active.'), { code: 'SUBSCRIPTION_REQUIRED' }))
    renderCard()
    fireEvent.change(await screen.findByLabelText('The address your clients should see'), { target: { value: 'podcasts.agency.com' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add address' }))
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(
      'Your subscription is not active.',
      expect.objectContaining({ action: expect.objectContaining({ label: 'Manage subscription' }) }),
    ))
  })

  it('copies the record written out for whoever looks after the website', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } })
    vi.mocked(getWorkspaceOwnDomain).mockResolvedValue(view([domain()]))
    renderCard()
    fireEvent.click(await screen.findByRole('button', { name: 'Copy instructions to send to someone' }))
    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1))
    const sent = writeText.mock.calls[0][0] as string
    expect(sent).toContain('Type: CNAME')
    expect(sent).toContain('Name: podcasts (if your DNS host wants the full name, use podcasts.agency.com)')
    expect(sent).toContain('Value: ssl.getonapod.com')
    expect(sent).toContain('It does not change the website or email.')
  })

  it('checks one address without making another look busy', async () => {
    const second = domain({ id: '33333333-3333-4333-8333-333333333333', hostname: 'shows.agency.com' })
    vi.mocked(getWorkspaceOwnDomain).mockResolvedValue(view([domain(), second]))
    vi.mocked(checkWorkspaceOwnDomain)
      .mockResolvedValueOnce({ status: 'awaiting_dns', record: null })
      .mockResolvedValueOnce({ status: 'awaiting_dns', record: null })
      .mockReturnValue(new Promise(() => undefined))
    renderCard()
    await waitFor(() => expect(screen.getAllByRole('button', { name: 'Check now' })).toHaveLength(2))
    const buttons = screen.getAllByRole('button', { name: 'Check now' })
    fireEvent.click(buttons[0])
    expect(await screen.findByRole('button', { name: 'Checking…' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Check now' })).toBeEnabled()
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
    expect(screen.getByText(/This address has been turned off, so client links are on getonapod\.com\./u)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Contact support' })).toHaveAttribute('href', expect.stringContaining('mailto:'))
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
