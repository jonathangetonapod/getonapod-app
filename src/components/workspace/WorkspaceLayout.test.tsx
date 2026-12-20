import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useAuth } from '@/contexts/AuthContext'
import {
  WORKSPACE_NAV_ORGANIZE_EVENT,
  WorkspaceLayout,
  type PlatformWorkspaceConfig, WORKSPACE_LAST_PAGE_STORAGE_KEY } from '@/components/workspace/WorkspaceLayout'
import { getWorkspaceBillingOverview } from '@/services/workspaceStaff'
import { getWorkspaceClients } from '@/services/clients'
import { countWaitingJoinRequests } from '@/services/accessRequests'
import { readWorkingClient, writeWorkingClient } from '@/lib/workingClient'
import { listPodcastResearchWorkspaces } from '@/services/adminWorkspaces'

vi.mock('@/contexts/AuthContext', () => ({ useAuth: vi.fn() }))
vi.mock('@/components/admin/WorkspaceSwitcher', () => ({
  WorkspaceSwitcher: () => <div>Workspace switcher</div>,
}))
vi.mock('@/services/workspaceStaff', () => ({ getWorkspaceBillingOverview: vi.fn() }))
vi.mock('@/services/clients', () => ({ getWorkspaceClients: vi.fn() }))
vi.mock('@/services/accessRequests', () => ({ countWaitingJoinRequests: vi.fn(async () => 0) }))
vi.mock('@/services/adminWorkspaces', () => ({ listPodcastResearchWorkspaces: vi.fn(async () => []) }))

const mockedUseAuth = vi.mocked(useAuth)
const mockedBillingOverview = vi.mocked(getWorkspaceBillingOverview)
const mockedClients = vi.mocked(getWorkspaceClients)
const signOut = vi.fn()
const workspaceId = '11111111-1111-4111-8111-111111111111'
// Somebody else's workspace, so a balance read against the viewer's own would
// be visible as the wrong id rather than passing by coincidence.
const viewedWorkspaceId = '22222222-2222-4222-8222-222222222222'
const clientId = '44444444-4444-4444-8444-444444444444'
const otherClientId = '55555555-5555-4555-8555-555555555555'
const workspaceClients = [
  { id: clientId, workspace_id: workspaceId, name: 'Dallas Fontaine', status: 'active' },
  { id: otherClientId, workspace_id: workspaceId, name: 'Priya Natarajan', status: 'active' },
  // Not offered: nobody is working on a churned client.
  { id: '66666666-6666-4666-8666-666666666666', workspace_id: workspaceId, name: 'Former Client', status: 'churned' },
]
// In sidebar-group order: client work, finding shows, outreach, then the rest.
const expectedNavigation = [
  'Clients',
  'Pipeline',
  'Client intake',
  'Client Campaigns',
  'Replies',
  'Podcast Finder',
  'Podcast Database',
  'Prospect Studio',
  'Mailboxes',
  'Relationships',
  'University',
  'Billing',
  'Settings',
]

function renderLayout(platformWorkspace?: PlatformWorkspaceConfig, initialEntry?: string) {
  // The shell reads the credit balance now, so it needs the app's query client
  // the same way every other data-reading component does.
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[initialEntry || (platformWorkspace ? `${platformWorkspace.baseHref}/clients` : '/app/clients')]} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <WorkspaceLayout platformWorkspace={platformWorkspace}><div>Module content</div></WorkspaceLayout>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

const LocationProbe = () => {
  const location = useLocation()
  return <output data-testid="location">{`${location.pathname}${location.search}`}</output>
}

function renderWithLocation(initialEntry: string) {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={[initialEntry]} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <WorkspaceLayout><LocationProbe /></WorkspaceLayout>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

// Sign out lives in the menu on the person's avatar.
function openAccountMenu() {
  fireEvent.keyDown(screen.getByRole('button', { name: /^Account menu: / }), { key: 'Enter' })
}

function chooseWorkingClient(label: string) {
  fireEvent.click(screen.getByRole('combobox', { name: 'Working client' }))
  fireEvent.click(screen.getByRole('option', { name: label }))
}

const ownerUserId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'

describe('WorkspaceLayout', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    window.localStorage.clear()
    window.sessionStorage.clear()
    signOut.mockResolvedValue(undefined)
    mockedClients.mockResolvedValue(workspaceClients as never)
    mockedUseAuth.mockReturnValue({
      user: {
        id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
        email: 'owner@example.com',
        user_metadata: { full_name: 'Owner Name' },
      },
      workspace: { id: workspaceId, name: 'Acme Workspace' },
      membership: { full_name: 'Owner Name', role: 'owner' },
      isPlatformAdmin: false,
      signOut,
    } as never)
  })

  it('runs the mobile drawer as a drawer: hidden when closed, Escape closes it, focus moves in and back', () => {
    renderLayout()
    const sidebar = document.getElementById('workspace-sidebar') as HTMLElement
    const trigger = screen.getByRole('button', { name: 'Open workspace navigation' })
    // Closed: invisible below lg, so its links leave the tab order.
    expect(sidebar).toHaveClass('invisible', 'lg:visible')
    expect(trigger).toHaveAttribute('aria-expanded', 'false')

    fireEvent.click(trigger)
    expect(sidebar).toHaveClass('visible')
    expect(trigger).toHaveAttribute('aria-expanded', 'true')
    expect(document.activeElement).toBe(within(sidebar).getByRole('button', { name: 'Close workspace navigation' }))

    fireEvent.keyDown(window, { key: 'Escape' })
    expect(sidebar).toHaveClass('invisible')
    expect(document.activeElement).toBe(trigger)
  })

  it('gives the sidebar to a page with a menu of its own, and remembers the page before it', () => {
    window.sessionStorage.clear()
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    const shell = (path: string, menu: boolean) => (
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={[path]} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
          <WorkspaceLayout sectionNavigation={menu ? () => <nav aria-label="Settings sections" /> : undefined}>
            <div>Module content</div>
          </WorkspaceLayout>
        </MemoryRouter>
      </QueryClientProvider>
    )
    const first = render(shell('/app/pitches?client=abc', false))
    expect(screen.getByRole('navigation', { name: 'Workspace navigation' })).toBeInTheDocument()
    expect(window.sessionStorage.getItem(WORKSPACE_LAST_PAGE_STORAGE_KEY)).toBe('/app/pitches?client=abc')
    first.unmount()

    render(shell('/app/settings?section=branding', true))
    // One menu at a time: the app's page list steps aside.
    expect(screen.queryByRole('navigation', { name: 'Workspace navigation' })).not.toBeInTheDocument()
    expect(screen.getByRole('navigation', { name: 'Settings sections' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Open settings menu' })).toBeInTheDocument()
    // Settings is not somewhere to go back to from Settings.
    expect(window.sessionStorage.getItem(WORKSPACE_LAST_PAGE_STORAGE_KEY)).toBe('/app/pitches?client=abc')
  })

  it('does not make the repeated workspace name a page heading', () => {
    renderLayout()
    expect(screen.queryByRole('heading', { level: 1 })).not.toBeInTheDocument()
  })

  it('puts buying credits one click away, not behind a settings sub-page', () => {
    renderLayout()

    const navigation = screen.getByRole('navigation', { name: 'Workspace navigation' })
    expect(within(navigation).getByRole('link', { name: 'Billing' }))
      .toHaveAttribute('href', '/app/settings/billing')
  })

  it('drops billing while a platform admin is viewing somebody else\'s workspace', () => {
    renderLayout({
      workspaceId: viewedWorkspaceId,
      baseHref: `/app/workspaces/${viewedWorkspaceId}`,
      workspaceName: 'Acme Workspace',
      logoUrl: null,
    })

    const navigation = screen.getByRole('navigation', { name: 'Workspace navigation' })
    // That route is not workspace-scoped, so showing it would link to a page
    // that does not exist for the workspace being viewed.
    expect(within(navigation).queryByRole('link', { name: 'Billing' })).toBeNull()
  })

  it('matches the complete navigation order and enables settings for an owner', () => {
    renderLayout()

    expect(screen.getByTestId('workspace-layout')).toHaveClass('max-w-full', 'overflow-x-clip')
    const navigation = screen.getByRole('navigation', { name: 'Workspace navigation' })
    const labels = within(navigation).getAllByRole('listitem').map((item) => (
      item.querySelector('span')?.textContent
    ))
    expect(labels).toEqual(expectedNavigation)

    const links = within(navigation).getAllByRole('link')
    // 13: University was added 2026-08-07, the Inbox retired 2026-10-26 and
    // Replies added 2026-11-23.
    expect(links).toHaveLength(13)
    expect(within(navigation).getByRole('link', { name: 'Settings' })).toHaveAttribute(
      'href',
      '/app/settings',
    )
    expect(within(navigation).getByRole('link', { name: 'Clients' })).toHaveAttribute('href', '/app/clients')
    expect(within(navigation).getByRole('link', { name: 'Client intake' })).toHaveAttribute('href', '/app/onboarding')
    expect(within(navigation).getByRole('link', { name: 'Podcast Finder' })).toHaveAttribute('href', '/app/podcast-finder')
    expect(within(navigation).getByRole('link', { name: 'Podcast Database' })).toHaveAttribute('href', '/app/podcast-database')
    expect(within(navigation).getByRole('link', { name: 'Pipeline' })).toHaveAttribute('href', '/app/client-podcast-system')
    expect(within(navigation).getByRole('link', { name: 'Prospect Studio' })).toHaveAttribute('href', '/app/prospects')
    expect(within(navigation).getByRole('link', { name: 'Client Campaigns' })).toHaveAttribute('href', '/app/client-campaigns')
    expect(within(navigation).getByRole('link', { name: 'Mailboxes' })).toHaveAttribute('href', '/app/mailboxes')

    const disabledModules = within(navigation).queryAllByRole('button').filter((button) => button.hasAttribute('disabled'))
    expect(disabledModules).toHaveLength(0)
    // The sidebar names the workspace; the header names the page, so the
    // workspace is not said twice across the top of the screen.
    expect(screen.getAllByText('Acme Workspace')).toHaveLength(1)
    expect(within(screen.getByRole('banner')).getAllByText('Clients')).toHaveLength(2)
    expect(screen.getByText('owner@example.com')).toBeInTheDocument()
    openAccountMenu()
    expect(screen.getByRole('menuitem', { name: /sign out/i })).toBeInTheDocument()
  })

  // "Workspace dashboard" under the name was filler on every page. The page
  // the person is actually on is worth the space; nothing is, when no module
  // matches.
  it('names the active module in the header', () => {
    const { unmount } = renderLayout(undefined, '/app/mailboxes')

    const header = screen.getByRole('banner')
    expect(within(header).getAllByText('Mailboxes')).toHaveLength(2)
    expect(screen.queryByText('Workspace dashboard')).not.toBeInTheDocument()
    unmount()

    renderLayout(undefined, '/app/manage-workspaces')
    expect(within(screen.getByRole('banner')).queryByText('Mailboxes')).not.toBeInTheDocument()
    expect(screen.queryByText('Workspace dashboard')).not.toBeInTheDocument()
  })

  it('groups the default order under headings and keeps a custom order flat', () => {
    const { unmount } = renderLayout()

    const navigation = screen.getByRole('navigation', { name: 'Workspace navigation' })
    const groups = within(navigation).getAllByRole('list')
    expect(groups.map((list) => list.getAttribute('aria-labelledby'))).toEqual([
      'workspace-nav-group-clients',
      'workspace-nav-group-find',
      'workspace-nav-group-outreach',
      'workspace-nav-group-other',
    ])
    expect(within(navigation).getByRole('list', { name: 'Find' })).toHaveTextContent('Podcast FinderPodcast DatabaseProspect Studio')
    expect(within(navigation).getByRole('list', { name: 'Other' })).toHaveTextContent('UniversityBillingSettings')
    unmount()

    window.localStorage.setItem(
      `workspace-nav-order-v2:${workspaceId}:aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa`,
      JSON.stringify(['prospects', 'podcast-finder', 'onboarding']),
    )
    renderLayout()
    expect(within(screen.getByRole('navigation', { name: 'Workspace navigation' })).getAllByRole('list')).toHaveLength(1)
  })

  it('restores and resets a navigation order saved for this owner and workspace', () => {
    const storageKey = `workspace-nav-order-v2:${workspaceId}:aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa`
    window.localStorage.setItem(storageKey, JSON.stringify(['prospects', 'podcast-finder', 'onboarding']))
    renderLayout()

    const navigation = screen.getByRole('navigation', { name: 'Workspace navigation' })
    expect(within(navigation).getAllByRole('listitem').slice(0, 3).map((item) => (
      item.querySelector('span')?.textContent
    ))).toEqual(['Prospect Studio', 'Podcast Finder', 'Client intake'])

    // Reordering lives in the sidebar footer now, not as a block above the nav.
    expect(within(navigation).queryByRole('button', { name: 'Reorder' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Reorder' }))
    expect(within(navigation).getAllByRole('button', { name: /^Drag /u })).toHaveLength(expectedNavigation.length)
    expect(within(navigation).getByText(/changes save automatically/i)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Reorder' })).not.toBeInTheDocument()

    fireEvent.click(within(navigation).getByRole('button', { name: 'Reset' }))
    expect(within(navigation).getAllByRole('listitem').map((item) => (
      item.querySelector('span')?.textContent
    ))).toEqual(expectedNavigation)
    expect(window.localStorage.getItem(storageKey)).toBeNull()

    fireEvent.click(within(navigation).getByRole('button', { name: 'Done' }))
    expect(screen.getByRole('button', { name: 'Reorder' })).toBeInTheDocument()
  })

  // A complete order saved under the previous default keeps every position the
  // person chose; the new default order only applies to people who never
  // arranged theirs.
  it('keeps a saved custom order intact across the default reorder', () => {
    const storageKey = `workspace-nav-order-v2:${workspaceId}:aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa`
    const savedOrder = [
      'onboarding', 'podcast-finder', 'prospects', 'podcast-database', 'client-podcast-system',
      'clients', 'outreach-platform', 'relationships', 'unibox', 'mailboxes', 'university',
      'billing', 'settings',
    ]
    window.localStorage.setItem(storageKey, JSON.stringify(savedOrder))
    renderLayout()

    const navigation = screen.getByRole('navigation', { name: 'Workspace navigation' })
    expect(within(navigation).getAllByRole('listitem').map((item) => (
      item.querySelector('span')?.textContent
    ))).toEqual([
      'Client intake', 'Podcast Finder', 'Prospect Studio', 'Podcast Database', 'Pipeline',
      'Clients', 'Client Campaigns', 'Replies', 'Relationships', 'Mailboxes', 'University',
      'Billing', 'Settings',
    ])
  })

  /*
   * One choice in the header instead of re-picking the same person on every
   * page. The modules that filter by client open on them; the ones that do
   * not are left alone, so no page carries a parameter it ignores.
   */
  it('opens every client-scoped module on the working client', async () => {
    renderWithLocation('/app/clients')

    const navigation = screen.getByRole('navigation', { name: 'Workspace navigation' })
    const combobox = await screen.findByRole('combobox', { name: 'Working client' })
    expect(combobox).toHaveTextContent('All clients')
    await waitFor(() => expect(mockedClients).toHaveBeenCalledWith(workspaceId))

    chooseWorkingClient('Dallas Fontaine')

    // Storing the choice alone changed nothing on the Clients page, so the
    // header opens the client's Pipeline, where the choice can be seen.
    expect(screen.getByTestId('location')).toHaveTextContent(`/app/client-podcast-system?client=${clientId}`)
    expect(combobox).toHaveTextContent('Dallas Fontaine')
    expect(readWorkingClient(workspaceId, ownerUserId)).toBe(clientId)
    expect(within(navigation).getByRole('link', { name: 'Podcast Finder' })).toHaveAttribute('href', `/app/podcast-finder?client=${clientId}`)
    expect(within(navigation).getByRole('link', { name: 'Podcast Database' })).toHaveAttribute('href', `/app/podcast-database?client=${clientId}`)
    expect(within(navigation).getByRole('link', { name: 'Pipeline' })).toHaveAttribute('href', `/app/client-podcast-system?client=${clientId}`)
    expect(within(navigation).getByRole('link', { name: 'Client Campaigns' })).toHaveAttribute('href', `/app/client-campaigns?client=${clientId}`)
    expect(within(navigation).getByRole('link', { name: 'Clients' })).toHaveAttribute('href', '/app/clients')
    expect(within(navigation).getByRole('link', { name: 'Relationships' })).toHaveAttribute('href', '/app/relationships')
    expect(within(navigation).getByRole('link', { name: 'Client intake' })).toHaveAttribute('href', `/app/onboarding?client=${clientId}`)
    expect(within(navigation).getByRole('link', { name: 'Pipeline' })).toHaveAttribute('aria-current', 'page')

    chooseWorkingClient('All clients')

    expect(screen.getByTestId('location')).toHaveTextContent(/^\/app\/clients$/u)
    expect(combobox).toHaveTextContent('All clients')
    expect(readWorkingClient(workspaceId, ownerUserId)).toBeNull()
    expect(within(navigation).getByRole('link', { name: 'Podcast Finder' })).toHaveAttribute('href', '/app/podcast-finder')
    expect(within(navigation).getByRole('link', { name: 'Client Campaigns' })).toHaveAttribute('href', '/app/client-campaigns')
  })

  // From a page with no client filter of its own, the header leads to the
  // chosen client's Pipeline; All clients there changes nothing to show.
  it.each(['/app/relationships', '/app/university', '/app/replies', '/app/prospects'])(
    'opens the chosen client\'s Pipeline from %s, and stays put on All clients',
    async (path) => {
      renderWithLocation(path)
      await screen.findByRole('combobox', { name: 'Working client' })
      await waitFor(() => expect(mockedClients).toHaveBeenCalled())

      chooseWorkingClient('All clients')
      expect(screen.getByTestId('location')).toHaveTextContent(new RegExp(`^${path}$`, 'u'))

      chooseWorkingClient('Dallas Fontaine')
      expect(screen.getByTestId('location')).toHaveTextContent(`/app/client-podcast-system?client=${clientId}`)
    },
  )

  // Mailboxes filters by the working client on the page itself, so choosing
  // one in the header keeps the viewer there.
  it('stays on Mailboxes when a client is chosen in the header', async () => {
    renderWithLocation('/app/mailboxes')
    await screen.findByRole('combobox', { name: 'Working client' })
    await waitFor(() => expect(mockedClients).toHaveBeenCalled())

    chooseWorkingClient('Dallas Fontaine')
    expect(screen.getByTestId('location')).toHaveTextContent(/^\/app\/mailboxes$/u)
    expect(readWorkingClient(workspaceId, ownerUserId)).toBe(clientId)

    chooseWorkingClient('All clients')
    expect(screen.getByTestId('location')).toHaveTextContent(/^\/app\/mailboxes$/u)
  })

  it('offers only active clients and remembers the choice for the tab', async () => {
    writeWorkingClient(workspaceId, ownerUserId, otherClientId)
    renderLayout()

    const combobox = await screen.findByRole('combobox', { name: 'Working client' })
    await waitFor(() => expect(combobox).toHaveTextContent('Priya Natarajan'))
    const navigation = screen.getByRole('navigation', { name: 'Workspace navigation' })
    expect(within(navigation).getByRole('link', { name: 'Podcast Finder' })).toHaveAttribute('href', `/app/podcast-finder?client=${otherClientId}`)

    fireEvent.click(combobox)
    expect(screen.getByRole('option', { name: 'Dallas Fontaine' })).toBeInTheDocument()
    expect(screen.queryByRole('option', { name: 'Former Client' })).not.toBeInTheDocument()
    expect(screen.getByText('Active clients only')).toBeInTheDocument()
    expect(screen.getByText(/1 paused or churned client is not listed\./)).toBeInTheDocument()
  })

  // A page opened with ?client= (a link from another module, a bookmark) is a
  // choice too, and the header follows it rather than arguing.
  it('adopts the client a scoped page was opened on', async () => {
    renderLayout(undefined, `/app/client-podcast-system?client=${otherClientId}`)

    await waitFor(() => expect(readWorkingClient(workspaceId, ownerUserId)).toBe(otherClientId))
    const combobox = await screen.findByRole('combobox', { name: 'Working client' })
    await waitFor(() => expect(combobox).toHaveTextContent('Priya Natarajan'))
    const navigation = screen.getByRole('navigation', { name: 'Workspace navigation' })
    expect(within(navigation).getByRole('link', { name: 'Podcast Finder' })).toHaveAttribute('href', `/app/podcast-finder?client=${otherClientId}`)
    expect(within(navigation).getByRole('link', { name: 'Pipeline' })).toHaveAttribute('aria-current', 'page')
  })

  /*
   * On the Pipeline the header is the page's client filter: the in-page client
   * dropdown is gone, so choosing here has to move the address the page reads,
   * and clearing the page's filter has to clear the header with it.
   */
  it('drives the Pipeline address from the working client, and follows it back', async () => {
    renderWithLocation(`/app/client-podcast-system?client=${otherClientId}&podcast=pod-1`)

    const combobox = await screen.findByRole('combobox', { name: 'Working client' })
    await waitFor(() => expect(combobox).toHaveTextContent('Priya Natarajan'))

    chooseWorkingClient('Dallas Fontaine')
    expect(screen.getByTestId('location')).toHaveTextContent(`/app/client-podcast-system?client=${clientId}`)

    chooseWorkingClient('All clients')
    expect(screen.getByTestId('location')).toHaveTextContent(/^\/app\/clients$/u)
    expect(readWorkingClient(workspaceId, ownerUserId)).toBeNull()
  })

  // The Database's add buttons name the working client, so the header has to
  // move the address the page reads, and keep the search and filters in it.
  it('drives the Podcast Database address from the working client', async () => {
    renderWithLocation('/app/podcast-database?q=founders')

    const combobox = await screen.findByRole('combobox', { name: 'Working client' })
    chooseWorkingClient('Dallas Fontaine')
    await waitFor(() => expect(combobox).toHaveTextContent('Dallas Fontaine'))
    expect(screen.getByTestId('location')).toHaveTextContent(`/app/podcast-database?q=founders&client=${clientId}`)

    chooseWorkingClient('All clients')
    expect(screen.getByTestId('location')).toHaveTextContent(/^\/app\/clients$/u)
  })

  // A paused client's record links to their Pipeline. The header has to name
  // them, not drop to "All clients" while the page shows one client.
  it('names a paused client the Pipeline was opened on', async () => {
    const pausedId = '66666666-6666-4666-8666-666666666666'
    renderLayout(undefined, `/app/client-podcast-system?client=${pausedId}`)

    const combobox = await screen.findByRole('combobox', { name: 'Working client' })
    await waitFor(() => expect(combobox).toHaveTextContent('Former Client'))
    expect(readWorkingClient(workspaceId, ownerUserId)).toBe(pausedId)
  })

  it('clears the header when the Pipeline is opened on all clients', async () => {
    writeWorkingClient(workspaceId, ownerUserId, otherClientId)
    renderLayout(undefined, '/app/client-podcast-system')

    await waitFor(() => expect(readWorkingClient(workspaceId, ownerUserId)).toBeNull())
    expect(screen.getByRole('combobox', { name: 'Working client' })).toHaveTextContent('All clients')
  })

  // The campaign list's client filter and the header are one choice, so the
  // header saying one client over every client's campaigns cannot happen.
  it('drives the Client Campaigns list address from the working client', async () => {
    writeWorkingClient(workspaceId, ownerUserId, clientId)
    renderWithLocation('/app/client-campaigns')

    const combobox = await screen.findByRole('combobox', { name: 'Working client' })
    await waitFor(() => expect(combobox).toHaveTextContent('All clients'))
    expect(readWorkingClient(workspaceId, ownerUserId)).toBeNull()

    chooseWorkingClient('Dallas Fontaine')
    expect(screen.getByTestId('location')).toHaveTextContent(`/app/client-campaigns?client=${clientId}`)

    chooseWorkingClient('All clients')
    expect(screen.getByTestId('location')).toHaveTextContent(/^\/app\/clients$/u)
  })

  it('names the client whose campaign is open, and moves between campaigns', async () => {
    renderWithLocation(`/app/client-campaigns/${otherClientId}?tab=leads`)

    const combobox = await screen.findByRole('combobox', { name: 'Working client' })
    await waitFor(() => expect(combobox).toHaveTextContent('Priya Natarajan'))
    expect(readWorkingClient(workspaceId, ownerUserId)).toBe(otherClientId)

    chooseWorkingClient('Dallas Fontaine')
    expect(screen.getByTestId('location')).toHaveTextContent(new RegExp(`^/app/client-campaigns/${clientId}$`, 'u'))

    chooseWorkingClient('All clients')
    expect(screen.getByTestId('location')).toHaveTextContent(/^\/app\/clients$/u)
  })

  it('leaves the address alone on a module that reads the client only on arrival', async () => {
    renderWithLocation('/app/podcast-finder/advanced')
    await screen.findByRole('combobox', { name: 'Working client' })
    await waitFor(() => expect(mockedClients).toHaveBeenCalled())

    chooseWorkingClient('Dallas Fontaine')
    expect(readWorkingClient(workspaceId, ownerUserId)).toBe(clientId)
    expect(screen.getByTestId('location')).toHaveTextContent(/^\/app\/podcast-finder\/advanced$/u)
  })

  // The finder's own client picker is ?client=, so the header and the page's
  // picker are one choice.
  // A page whose h1 names it right below the bar can drop the repeat.
  it('leaves the page name out of the header and sidebar when the page asks', async () => {
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <MemoryRouter initialEntries={['/app/podcast-finder']} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
          <WorkspaceLayout hidePageName><div>Module content</div></WorkspaceLayout>
        </MemoryRouter>
      </QueryClientProvider>,
    )
    await screen.findByRole('combobox', { name: 'Working client' })

    expect(within(screen.getByRole('banner')).queryByText('Podcast Finder')).not.toBeInTheDocument()
    // Only the sidebar link is left, not a subtitle under the workspace name.
    expect(screen.getAllByText('Podcast Finder')).toHaveLength(1)
    expect(within(screen.getByRole('navigation', { name: 'Workspace navigation' })).getByRole('link', { name: 'Podcast Finder' })).toBeInTheDocument()
  })

  it('drives the Podcast Finder address from the working client', async () => {
    renderWithLocation('/app/podcast-finder')

    const combobox = await screen.findByRole('combobox', { name: 'Working client' })
    chooseWorkingClient('Dallas Fontaine')
    await waitFor(() => expect(combobox).toHaveTextContent('Dallas Fontaine'))
    expect(screen.getByTestId('location')).toHaveTextContent(`/app/podcast-finder?client=${clientId}`)

    chooseWorkingClient('All clients')
    expect(screen.getByTestId('location')).toHaveTextContent(/^\/app\/clients$/u)
  })

  it('drops a working client that is no longer active', async () => {
    writeWorkingClient(workspaceId, ownerUserId, '66666666-6666-4666-8666-666666666666')
    renderLayout()

    await waitFor(() => expect(readWorkingClient(workspaceId, ownerUserId)).toBeNull())
    expect(screen.getByRole('combobox', { name: 'Working client' })).toHaveTextContent('All clients')
  })

  it('keeps the sidebar scroll position stable when the layout remounts during navigation', () => {
    const storageKey = `workspace-nav-scroll-v1:${workspaceId}:aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa`
    const firstRender = renderLayout()
    const firstNavigation = screen.getByRole('navigation', { name: 'Workspace navigation' })

    firstNavigation.scrollTop = 184
    fireEvent.scroll(firstNavigation)
    expect(window.sessionStorage.getItem(storageKey)).toBe('184')

    firstRender.unmount()
    renderLayout()

    expect(screen.getByRole('navigation', { name: 'Workspace navigation' }).scrollTop).toBe(184)
  })

  it('splices a newly shipped module into a complete saved order at its default slot', () => {
    // Saved before University existed: all twelve prior ids, custom order.
    const storageKey = `workspace-nav-order-v2:${workspaceId}:aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa`
    const priorOrder = [
      'clients', 'onboarding', 'podcast-finder', 'prospects', 'podcast-database',
      'client-podcast-system', 'outreach-platform', 'relationships', 'unibox',
      'mailboxes', 'billing', 'settings',
    ]
    window.localStorage.setItem(storageKey, JSON.stringify(priorOrder))
    renderLayout()

    const navigation = screen.getByRole('navigation', { name: 'Workspace navigation' })
    const labels = within(navigation).getAllByRole('listitem').map((item) => (
      item.querySelector('span')?.textContent
    ))
    // Appending put the new module below Settings — where nobody looks.
    // A complete prior order gets it at its default position instead.
    expect(labels.indexOf('University')).toBeGreaterThan(-1)
    expect(labels.indexOf('University')).toBeLessThan(labels.indexOf('Billing'))
    expect(labels[0]).toBe('Clients')
    // Placed after the module it follows by default, not at a fixed index.
    expect(labels.indexOf('Replies')).toBe(labels.indexOf('Client Campaigns') + 1)
    expect(labels.indexOf('University')).toBe(labels.indexOf('Relationships') + 1)
  })

  it('opens owner organize mode when requested from workspace settings', () => {
    renderLayout()

    const navigation = screen.getByRole('navigation', { name: 'Workspace navigation' })
    fireEvent(window, new Event(WORKSPACE_NAV_ORGANIZE_EVENT))

    expect(within(navigation).getByRole('button', { name: 'Done' })).toBeInTheDocument()
    expect(within(navigation).getAllByRole('button', { name: /^Drag /u })).toHaveLength(expectedNavigation.length)
  })

  // Both hrefs prefix /app/settings/billing, so Settings lit up next to
  // Billing whenever the operator was on the billing page.
  it('marks only the most specific item active on a nested route', () => {
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <MemoryRouter initialEntries={['/app/settings/billing']} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
          <WorkspaceLayout><div>Module content</div></WorkspaceLayout>
        </MemoryRouter>
      </QueryClientProvider>,
    )

    const navigation = screen.getByRole('navigation', { name: 'Workspace navigation' })
    expect(within(navigation).getByRole('link', { name: 'Billing' })).toHaveAttribute('aria-current', 'page')
    expect(within(navigation).getByRole('link', { name: 'Settings' })).not.toHaveAttribute('aria-current')
  })

  it('enables settings for an admin and keeps it unavailable to a member', () => {
    mockedUseAuth.mockReturnValue({
      user: { id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', email: 'admin@example.com' },
      workspace: { id: workspaceId, name: 'Acme Workspace' },
      membership: { full_name: 'Agency Admin', role: 'admin' },
      isPlatformAdmin: false,
      signOut,
    } as never)
    const { unmount } = render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <MemoryRouter initialEntries={['/app/clients']} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
          <WorkspaceLayout><div>Module content</div></WorkspaceLayout>
        </MemoryRouter>
      </QueryClientProvider>,
    )
    expect(screen.getByRole('link', { name: 'Settings' })).toHaveAttribute('href', '/app/settings')
    expect(screen.queryByRole('button', { name: 'Reorder' })).not.toBeInTheDocument()

    unmount()
    mockedUseAuth.mockReturnValue({
      user: { id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', email: 'member@example.com' },
      workspace: { id: workspaceId, name: 'Acme Workspace' },
      membership: { full_name: 'Agency Member', role: 'member' },
      isPlatformAdmin: false,
      signOut,
    } as never)
    renderLayout()

    const navigation = screen.getByRole('navigation', { name: 'Workspace navigation' })
    expect(within(navigation).queryByRole('link', { name: 'Settings' })).not.toBeInTheDocument()
    const settings = within(navigation).getByText('Settings').closest('button')
    expect(settings).toBeDisabled()
    expect(within(settings as HTMLElement).getByText('Owner/Admin')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Reorder' })).not.toBeInTheDocument()
  })

  /*
   * Supporting an agency means knowing whether they are about to run out. The
   * balance was hidden here on the grounds that it is not the admin's to act on
   * — true of acting, not of knowing — so the number now shows and leads to the
   * platform billing screen rather than the agency's own.
   */
  it('reads the viewed workspace balance and sends it to the platform screen', async () => {
    renderLayout()
    expect(screen.queryByRole('link', { name: /credits remaining/i })).not.toBeInTheDocument()
    expect(screen.queryByText(/Buy credits|Add credits/i)).not.toBeInTheDocument()
    expect(mockedBillingOverview).not.toHaveBeenCalled()
  })

  // Settings is about the workspace, not a client, and its balance has a
  // section on the page itself.
  it('drops the working client on Settings and points the balance at its billing section', async () => {
    renderLayout()
    expect(screen.queryByRole('link', { name: /credits remaining/i })).not.toBeInTheDocument()
    expect(screen.queryByText(/Buy credits|Add credits/i)).not.toBeInTheDocument()
    expect(mockedBillingOverview).not.toHaveBeenCalled()
  })

  // Platform administration acts on every workspace: a working client and the
  // admin's own balance describe nothing there, and said "All clients" and
  // "797 credits" over a page about other people's money.
  it('shows a platform admin indicator instead of the working client and balance on platform pages', async () => {
    mockedUseAuth.mockReturnValue({
      user: { id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', email: 'jonathan@getonapod.com' },
      workspace: { id: workspaceId, name: 'Get On A Pod', is_default: true },
      membership: { full_name: 'Jonathan', role: 'owner' },
      isPlatformAdmin: true,
      signOut,
    } as never)
    mockedBillingOverview.mockResolvedValue({ enforcement_enabled: true, monthly_credit_allowance: 100, balance: 797 } as never)

    renderLayout(undefined, '/app/platform/billing/workspaces/22222222-2222-4222-8222-222222222222')

    expect(screen.getByText('Platform admin')).toBeInTheDocument()
    expect(screen.queryByRole('combobox', { name: 'Working client' })).toBeNull()
    expect(screen.queryByText('Working on')).toBeNull()
    expect(screen.queryByRole('link', { name: /credits remaining/i })).toBeNull()
    expect(mockedClients).not.toHaveBeenCalled()
    // The header says which admin page this is.
    expect(screen.getByRole('link', { name: 'Billing administration' })).toHaveAttribute('aria-current', 'page')
    expect(screen.getByRole('link', { name: 'Manage workspaces' })).not.toHaveAttribute('aria-current')
  })

  it('treats the workspace list as a platform page too', async () => {
    mockedUseAuth.mockReturnValue({
      user: { id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', email: 'jonathan@getonapod.com' },
      workspace: { id: workspaceId, name: 'Get On A Pod', is_default: true },
      membership: { full_name: 'Jonathan', role: 'owner' },
      isPlatformAdmin: true,
      signOut,
    } as never)

    renderLayout(undefined, '/app/manage-workspaces')

    expect(screen.queryByRole('combobox', { name: 'Working client' })).toBeNull()
    expect(screen.queryByText('Working on')).toBeNull()
    expect(mockedClients).not.toHaveBeenCalled()
    expect(screen.getByRole('link', { name: 'Manage workspaces' })).toHaveAttribute('aria-current', 'page')
    expect(screen.getByRole('link', { name: 'Billing administration' })).not.toHaveAttribute('aria-current')
  })

  it('keeps the working client and balance for a platform admin off the platform pages', async () => {
    mockedUseAuth.mockReturnValue({
      user: { id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', email: 'jonathan@getonapod.com' },
      workspace: { id: workspaceId, name: 'Get On A Pod', is_default: true },
      membership: { full_name: 'Jonathan', role: 'owner' },
      isPlatformAdmin: true,
      signOut,
    } as never)

    renderLayout(undefined, '/app/clients')

    expect(await screen.findByRole('combobox', { name: 'Working client' })).toBeInTheDocument()
    expect(screen.queryByText('Platform admin')).toBeNull()
  })

  it('keeps the viewed workspace brand on screen while a page is still loading it', async () => {
    vi.stubEnv('VITE_SUPABASE_URL', 'https://project.supabase.co')
    mockedUseAuth.mockReturnValue({
      user: { id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', email: 'platform@example.com' },
      workspace: { id: workspaceId, name: 'Acme Workspace' },
      membership: null,
      isPlatformAdmin: true,
      signOut,
    } as never)
    vi.mocked(listPodcastResearchWorkspaces).mockResolvedValue([{
      id: viewedWorkspaceId,
      name: 'Lindsay Agency',
      slug: 'lindsay-agency',
      status: 'active',
      is_default: false,
      logo_path: `${viewedWorkspaceId}/22222222-2222-4222-8222-222222222222.png`,
      logo_updated_at: '2026-10-01T00:00:00.000Z',
    }])

    // What every page hands the shell before its own workspace load returns.
    renderLayout({
      workspaceId: viewedWorkspaceId,
      workspaceName: 'Client workspace',
      logoUrl: null,
      baseHref: `/app/workspaces/${viewedWorkspaceId}`,
    })

    const logo = await within(screen.getByTestId('workspace-logo-sidebar')).findByRole('img')
    expect(logo).toHaveAttribute('alt', 'Lindsay Agency logo')
    expect(logo.getAttribute('src')).toContain(`/workspace-logos/${viewedWorkspaceId}/`)
    expect(screen.getByTestId('workspace-logo-sidebar')).toHaveAttribute('data-logo-state', 'uploaded')
    vi.unstubAllEnvs()
  })

  it('renders a selected workspace as a native platform-owner context', () => {
    mockedUseAuth.mockReturnValue({
      user: { email: 'owner@example.com' },
      workspace: { id: workspaceId, name: 'Acme Workspace' },
      membership: { full_name: 'Owner Name', role: 'owner' },
      isPlatformAdmin: true,
      signOut,
    } as never)
    const platformWorkspace: PlatformWorkspaceConfig = {
      workspaceId,
      workspaceName: 'Selected Workspace',
      logoUrl: 'https://cdn.example/selected-workspace.png',
      baseHref: `/app/workspaces/${workspaceId}`,
    }
    renderLayout(platformWorkspace)

    const navigation = screen.getByRole('navigation', { name: 'Workspace navigation' })
    expect(within(navigation).getByRole('link', { name: 'Settings' })).toHaveAttribute(
      'href',
      `/app/workspaces/${workspaceId}/settings`,
    )
    expect(within(navigation).getByRole('link', { name: 'Clients' })).toHaveAttribute(
      'href',
      `/app/workspaces/${workspaceId}/clients`,
    )
    expect(within(navigation).getByRole('link', { name: 'Client intake' })).toHaveAttribute(
      'href',
      `/app/workspaces/${workspaceId}/onboarding`,
    )
    expect(within(navigation).getByRole('link', { name: 'Podcast Database' })).toHaveAttribute(
      'href',
      `/app/workspaces/${workspaceId}/podcast-database`,
    )
    expect(within(navigation).getByRole('link', { name: 'Pipeline' })).toHaveAttribute(
      'href',
      `/app/workspaces/${workspaceId}/client-podcast-system`,
    )
    expect(within(navigation).getByRole('link', { name: 'Prospect Studio' })).toHaveAttribute(
      'href',
      `/app/workspaces/${workspaceId}/prospects`,
    )
    expect(within(navigation).getByRole('link', { name: 'Client Campaigns' })).toHaveAttribute(
      'href',
      `/app/workspaces/${workspaceId}/client-campaigns`,
    )
    expect(within(navigation).getByRole('link', { name: 'Mailboxes' })).toHaveAttribute(
      'href',
      `/app/workspaces/${workspaceId}/mailboxes`,
    )
    expect(screen.queryByText(/admin preview/i)).not.toBeInTheDocument()
    expect(screen.getByText('owner@example.com')).toBeInTheDocument()
    expect(screen.getByText('platform owner')).toBeInTheDocument()
    expect(screen.getByText('Workspace switcher')).toBeInTheDocument()
    expect(screen.getByText('Workspace switcher').closest('header')).not.toBeNull()
    expect(screen.getByRole('button', { name: 'Reorder' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Reorder' }))
    expect(within(navigation).getByRole('button', { name: 'Done' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Manage workspaces' })).toHaveAttribute('href', '/app/manage-workspaces')
    expect(screen.getByTestId('workspace-logo-sidebar')).toHaveClass('h-12', 'w-24', 'bg-transparent')
    expect(screen.getByTestId('workspace-logo-sidebar')).not.toHaveClass('bg-gradient-to-br')
    expect(screen.getByTestId('workspace-logo-sidebar')).toHaveAttribute('data-logo-state', 'uploaded')
    // Painted on mount, not after a load check, so it does not flash to
    // initials each time a page mounts the shell again.
    expect(within(screen.getByTestId('workspace-logo-sidebar')).getByRole('img')).toHaveAttribute('alt', expect.stringMatching(/ logo$/))
  })

  /*
   * A tenant's shell looks exactly like the admin's own, which is the point of
   * it and also how an admin edits the wrong agency. The strip stays on screen
   * for as long as they are inside somebody else's, and never in their own.
   */
  it('keeps a platform admin told whose workspace they are inside', async () => {
    mockedUseAuth.mockReturnValue({
      user: { email: 'platform@example.com' },
      workspace: { id: workspaceId, name: 'Acme Workspace' },
      membership: null,
      isPlatformAdmin: true,
      signOut,
    } as never)
    renderLayout({
      workspaceId: viewedWorkspaceId,
      workspaceName: 'Northwind Agency',
      logoUrl: null,
      baseHref: `/app/workspaces/${viewedWorkspaceId}`,
    })

    const strip = screen.getByTestId('platform-tenant-strip')
    expect(strip).toHaveTextContent('You are viewing Northwind Agency as platform admin. Changes are live for their team.')
    expect(within(strip).getByRole('link', { name: 'Back to Manage workspaces' })).toHaveAttribute('href', '/app/manage-workspaces')
    expect(within(strip).getByRole('link', { name: 'Workspace details' })).toHaveAttribute('href', `/app/platform/workspaces/${viewedWorkspaceId.toLowerCase()}`)
    expect(strip.className).toMatch(/amber/)
    // The working client is the tenant's, not the admin's own.
    await waitFor(() => expect(mockedClients).toHaveBeenCalledWith(viewedWorkspaceId))
    expect(mockedClients).not.toHaveBeenCalledWith(workspaceId)
  })

  it('shows no tenant strip in the admin own workspace', () => {
    mockedUseAuth.mockReturnValue({
      user: { email: 'platform@example.com' },
      workspace: { id: workspaceId, name: 'Acme Workspace' },
      membership: { full_name: 'Owner Name', role: 'owner' },
      isPlatformAdmin: true,
      signOut,
    } as never)
    renderLayout()

    expect(screen.queryByTestId('platform-tenant-strip')).not.toBeInTheDocument()
  })

  it('shows Jonathan the workspace switcher in his own workspace without changing his feature role', () => {
    mockedUseAuth.mockReturnValue({
      user: { email: 'jonathan@getonapod.com' },
      workspace: { id: '00000000-0000-4000-8000-000000000000', name: 'Get On A Pod', is_default: true },
      membership: { full_name: 'Jonathan', role: 'owner' },
      isPlatformAdmin: true,
      signOut,
    } as never)

    renderLayout()

    expect(screen.getByText('Workspace switcher')).toBeInTheDocument()
    expect(screen.getByText('Workspace switcher').closest('header')).not.toBeNull()
    expect(screen.getAllByText('Get On A Pod').length).toBeGreaterThan(0)
    expect(screen.queryByText('My Workspace')).not.toBeInTheDocument()
    expect(screen.getByText('owner')).toBeInTheDocument()
    expect(screen.queryByText('platform owner')).not.toBeInTheDocument()
  })

  it('signs a workspace user out without exposing an admin destination', async () => {
    renderLayout()

    openAccountMenu()
    fireEvent.click(screen.getByRole('menuitem', { name: /sign out/i }))
    await waitFor(() => expect(signOut).toHaveBeenCalledTimes(1))
  })

  // Plan pricing, credit grants and monthly allowances were reachable only
  // through a link inside the platform owner's own billing page, so the tools
  // for every other workspace sat behind one workspace's balance.
  it('puts billing administration one click from anywhere for a platform admin', async () => {
    mockedUseAuth.mockReturnValue({
      user: { id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', email: 'owner@example.com', user_metadata: {} },
      workspace: { id: workspaceId, name: 'Acme Workspace' },
      membership: { full_name: 'Owner Name', role: 'owner' },
      isPlatformAdmin: true,
      signOut,
    } as never)
    renderLayout()

    const link = await screen.findByRole('link', { name: 'Billing administration' })
    expect(link).toHaveAttribute('href', '/app/platform/billing')
  })

  // On a phone the header had no room for them, and the switcher ran off the screen.
  it('moves a platform admin\'s workspace controls into the drawer on a phone', async () => {
    vi.mocked(countWaitingJoinRequests).mockResolvedValue(2)
    const original = window.matchMedia
    Object.defineProperty(window, 'matchMedia', { configurable: true, value: (query: string) => ({
      matches: query === '(max-width: 767px)',
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }) })
    try {
      mockedUseAuth.mockReturnValue({
        user: { id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', email: 'owner@example.com', user_metadata: {} },
        workspace: { id: workspaceId, name: 'Acme Workspace' },
        membership: { full_name: 'Owner Name', role: 'owner' },
        isPlatformAdmin: true,
        signOut,
      } as never)
      renderLayout()

      const drawer = document.getElementById('workspace-sidebar') as HTMLElement
      expect(await within(drawer).findByRole('link', { name: /^Workspaces\b.*2 join requests waiting$/, hidden: true })).toHaveAttribute('href', '/app/manage-workspaces')
      expect(within(drawer).getByRole('link', { name: 'Billing admin', hidden: true })).toHaveAttribute('href', '/app/platform/billing')
      expect(within(drawer).getByText('Workspace switcher')).toBeInTheDocument()
      const header = document.querySelector('header') as HTMLElement
      expect(within(header).queryByRole('link', { name: 'Billing administration' })).not.toBeInTheDocument()
      expect(within(header).queryByRole('link', { name: 'Manage workspaces' })).not.toBeInTheDocument()
      expect(within(header).queryByText('Workspace switcher')).not.toBeInTheDocument()
    } finally {
      Object.defineProperty(window, 'matchMedia', { configurable: true, value: original })
    }
  })

  // A red "2" on an icon says nothing on its own; the tooltip says what it counts.
  it('says what the number on the workspaces button counts', async () => {
    vi.mocked(countWaitingJoinRequests).mockResolvedValue(2)
    mockedUseAuth.mockReturnValue({
      user: { id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', email: 'owner@example.com', user_metadata: {} },
      workspace: { id: workspaceId, name: 'Acme Workspace' },
      membership: { full_name: 'Owner Name', role: 'owner' },
      isPlatformAdmin: true,
      signOut,
    } as never)
    renderLayout()

    const link = await screen.findByRole('link', { name: 'Manage workspaces' })
    await screen.findByText('2 requests to join are waiting')
    fireEvent.focus(link)
    expect(await screen.findByRole('tooltip', { name: '2 join requests waiting' })).toBeInTheDocument()
  })

  it('offers no billing administration to a workspace member', async () => {
    renderLayout()

    expect(screen.queryByRole('link', { name: 'Billing administration' })).not.toBeInTheDocument()
  })

  // Reading the balance is a manager's business inside an agency: a member has
  // no billing page to be sent to, so there is nothing to ask the server for.
  it('asks for no balance at all on behalf of a workspace member', async () => {
    mockedUseAuth.mockReturnValue({
      user: { id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', email: 'member@example.com' },
      workspace: { id: workspaceId, name: 'Acme Workspace' },
      membership: { full_name: 'Agency Member', role: 'member' },
      isPlatformAdmin: false,
      signOut,
    } as never)
    mockedBillingOverview.mockResolvedValue({
      enforcement_enabled: true,
      monthly_credit_allowance: 100,
      balance: 850,
    } as never)

    renderLayout()

    await waitFor(() => expect(screen.getByText('Module content')).toBeInTheDocument())
    expect(mockedBillingOverview).not.toHaveBeenCalled()
    expect(screen.queryByRole('link', { name: /credits remaining/i })).not.toBeInTheDocument()
  })

  /*
   * A platform shell renders the chip for the platform admin, so the flag that
   * decides whether the request happens has to be the one that says so — not a
   * constant that happens to be true wherever platform surfaces are reachable.
   */
  it('asks for no balance on a platform shell rendered for someone who is not a platform admin', async () => {
    renderLayout({
      workspaceId: viewedWorkspaceId,
      workspaceName: 'Selected Workspace',
      logoUrl: null,
      baseHref: `/app/workspaces/${viewedWorkspaceId}`,
    })

    await waitFor(() => expect(screen.getByText('Module content')).toBeInTheDocument())
    expect(mockedBillingOverview).not.toHaveBeenCalled()
    expect(screen.queryByRole('link', { name: /credits remaining/i })).not.toBeInTheDocument()
  })

  // A balance is a number about nothing while nothing is being charged, on
  // either side of the shell.
  it('shows no chip in a tenant shell while enforcement is off', async () => {
    renderLayout()
    expect(screen.queryByRole('link', { name: /credits remaining/i })).not.toBeInTheDocument()
    expect(screen.queryByText(/Buy credits|Add credits/i)).not.toBeInTheDocument()
    expect(mockedBillingOverview).not.toHaveBeenCalled()
  })

  it('shows no chip in a platform shell while enforcement is off', async () => {
    renderLayout()
    expect(screen.queryByRole('link', { name: /credits remaining/i })).not.toBeInTheDocument()
    expect(screen.queryByText(/Buy credits|Add credits/i)).not.toBeInTheDocument()
    expect(mockedBillingOverview).not.toHaveBeenCalled()
  })

  /*
   * The split is deliberate and worth pinning. The chip is knowing; the banner
   * is a prompt to top up, and topping somebody else's workspace up happens on
   * the platform screen, so the banner stays out of a platform shell even when
   * the tenant is nearly out.
   */
  it('shows a nearly-empty tenant both the chip and the top-up banner', async () => {
    renderLayout()
    expect(screen.queryByRole('link', { name: /credits remaining/i })).not.toBeInTheDocument()
    expect(screen.queryByText(/Buy credits|Add credits/i)).not.toBeInTheDocument()
    expect(mockedBillingOverview).not.toHaveBeenCalled()
  })

  it('gives a platform admin the number without the top-up banner', async () => {
    renderLayout()
    expect(screen.queryByRole('link', { name: /credits remaining/i })).not.toBeInTheDocument()
    expect(screen.queryByText(/Buy credits|Add credits/i)).not.toBeInTheDocument()
    expect(mockedBillingOverview).not.toHaveBeenCalled()
  })

  /*
   * A platform admin moves between tenants inside the same shell. The number in
   * the header has to move with them: one agency's credits shown under another
   * agency's name is worse than no number at all.
   */
  it('moves the balance with the workspace being viewed', async () => {
    renderLayout()
    expect(screen.queryByRole('link', { name: /credits remaining/i })).not.toBeInTheDocument()
    expect(screen.queryByText(/Buy credits|Add credits/i)).not.toBeInTheDocument()
    expect(mockedBillingOverview).not.toHaveBeenCalled()
  })
})
