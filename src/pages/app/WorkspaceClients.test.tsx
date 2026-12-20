import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import WorkspaceClients from '@/pages/app/WorkspaceClients'
import { useAuth } from '@/contexts/AuthContext'
import { openClientPortalPreview } from '@/lib/clientPortalPreview'
import { getAdminWorkspaceView } from '@/services/adminWorkspaces'
import { workingClientStorageKey } from '@/lib/workingClient'
import { getWorkspaceClientPodcastSystem } from '@/services/clientPodcastSystem'
import {
  createWorkspaceClient,
  deleteWorkspaceClient,
  getWorkspaceClientDetail,
  getWorkspaceClients,
  updateWorkspaceClient,
  type WorkspaceClient,
} from '@/services/clients'
import { archiveOnboardingInstance, listWorkspaceOnboarding, purgeOnboardingInstance } from '@/services/workspaceOnboarding'

// Radix menus open from the keyboard in jsdom, which has no pointer events.
function openMenu(trigger: HTMLElement) {
  trigger.focus()
  fireEvent.keyDown(trigger, { key: 'Enter', code: 'Enter' })
}

function openClientMenu(name: string) {
  openMenu(screen.getByRole('button', { name: `More actions for ${name}` }))
}

// The Gmail notices read their own data and have their own tests.
vi.mock('@/components/workspace/WorkspaceGmailNotices', () => ({ GmailReconnectBanner: () => null, GmailSenderHint: () => null }))
vi.mock('@/contexts/AuthContext', () => ({ useAuth: vi.fn() }))
// The checklist has its own tests and its own service reads.
vi.mock('@/components/workspace/SetupChecklist', () => ({ SetupChecklist: () => null }))
vi.mock('@/services/adminWorkspaces', () => ({ getAdminWorkspaceView: vi.fn(), listPodcastResearchWorkspaces: vi.fn(async () => []) }))
vi.mock('@/lib/clientPortalPreview', () => ({
  openClientPortalPreview: vi.fn(async () => true),
  PORTAL_POPUP_BLOCKED_MESSAGE: 'blocked',
}))
vi.mock('@/services/clients', () => ({
  createWorkspaceClient: vi.fn(),
  deleteWorkspaceClient: vi.fn(),
  getWorkspaceClientDetail: vi.fn(),
  getWorkspaceClients: vi.fn(),
  updateWorkspaceClient: vi.fn(),
}))
vi.mock('@/services/clientPodcastSystem', () => ({ getWorkspaceClientPodcastSystem: vi.fn() }))
vi.mock('@/services/workspaceOnboarding', () => ({
  listWorkspaceOnboarding: vi.fn(),
  archiveOnboardingInstance: vi.fn(),
  purgeOnboardingInstance: vi.fn(),
}))
// The brief editor has its own tests; here it stands in as the thing the panel hosts.
vi.mock('@/components/workspace/client/ClientHostBriefCard', () => ({
  ClientHostBriefCard: (props: { clientId: string; canManage: boolean; onSaved: () => Promise<unknown>; onDirtyChange?: (dirty: boolean) => void }) => (
    <div data-testid="host-brief-card" data-client={props.clientId} data-can-manage={String(props.canManage)}>
      <button type="button" onClick={() => props.onDirtyChange?.(true)}>Type in the brief</button>
      <button type="button" onClick={() => void props.onSaved()}>Approve a section</button>
    </div>
  ),
}))

const mockedUseAuth = vi.mocked(useAuth)
const mockedAdminView = vi.mocked(getAdminWorkspaceView)
const mockedCreate = vi.mocked(createWorkspaceClient)
const mockedDelete = vi.mocked(deleteWorkspaceClient)
const mockedList = vi.mocked(getWorkspaceClients)
const mockedUpdate = vi.mocked(updateWorkspaceClient)
const mockedDetail = vi.mocked(getWorkspaceClientDetail)
const mockedIntakes = vi.mocked(listWorkspaceOnboarding)
const mockedArchiveIntake = vi.mocked(archiveOnboardingInstance)
const mockedPurgeIntake = vi.mocked(purgeOnboardingInstance)
const mockedPipeline = vi.mocked(getWorkspaceClientPodcastSystem)

const workspaceId = '11111111-1111-4111-8111-111111111111'
const userId = '22222222-2222-4222-8222-222222222222'
const client: WorkspaceClient = {
  id: '33333333-3333-4333-8333-333333333333',
  workspace_id: workspaceId,
  name: 'Tenant Client',
  email: 'client@example.com',
  contact_person: 'Casey Client',
  linkedin_url: 'https://www.linkedin.com/in/casey-client',
  website: 'https://client.example.com',
  status: 'active',
  notes: 'Original notes',
  created_at: '2026-07-21T00:00:00.000Z',
  updated_at: '2026-07-21T00:00:00.000Z',
  host_brief: { approved_required: 2, total_required: 4, ready: false },
}
const ready = { approved_required: 4, total_required: 4, ready: true }
const pausedClient: WorkspaceClient = { ...client, id: '55555555-5555-4555-8555-555555555555', name: 'Paused Client', status: 'paused', host_brief: ready }
const archivedClient: WorkspaceClient = { ...client, id: '66666666-6666-4666-8666-666666666666', name: 'Archived Client', status: 'churned', host_brief: ready }
const readyClient: WorkspaceClient = { ...client, id: '77777777-7777-4777-8777-777777777777', name: 'Ready Client', contact_person: 'Robin Ready', host_brief: ready }

function renderPage(initialEntry = '/app/clients') {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  })

  render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[initialEntry]} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <WorkspaceClients />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

const ownerAuth = {
  user: { id: userId, email: 'owner@example.com' },
  workspace: {
    id: workspaceId,
    name: 'Tenant Workspace',
    slug: 'tenant-workspace',
    status: 'active',
    is_default: false,
  },
  membership: { role: 'owner' },
  canWriteClients: true,
  signOut: vi.fn(),
}

describe('WorkspaceClients tenant mode', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    window.localStorage.clear()
    mockedUseAuth.mockReturnValue(ownerAuth as never)
    mockedList.mockResolvedValue([client])
    mockedCreate.mockResolvedValue({ ...client, id: '44444444-4444-4444-8444-444444444444' })
    mockedUpdate.mockResolvedValue(client)
    mockedDelete.mockResolvedValue(undefined)
    mockedIntakes.mockResolvedValue({ instances: [] } as never)
    mockedArchiveIntake.mockResolvedValue({} as never)
    mockedPurgeIntake.mockResolvedValue({} as never)
    mockedDetail.mockResolvedValue({
      workspace: { id: workspaceId, name: 'Tenant Workspace' },
      viewer_role: 'owner',
      can_manage: true,
      client: {
        ...client,
        bio: 'A source profile.',
        photo_url: null,
        ai_sdr_profile: { positioning: 'Operator.', topics_and_angles: 'AI rollouts.' },
        ai_sdr_profile_approved_fields: ['positioning', 'topics_and_angles'],
        ai_sdr_profile_updated_at: '2026-07-21T00:00:00.000Z',
      },
    } as never)
    mockedPipeline.mockResolvedValue({
      items: [
        { id: 'item-1', terminal: false, stage: 'booked', podcast: { name: 'The Founder Exchange' } },
        { id: 'item-2', terminal: true, stage: 'outreach', podcast: { name: 'A Show That Passed' } },
      ],
    } as never)
  })

  afterEach(() => {
    expect(mockedAdminView).not.toHaveBeenCalled()
    vi.restoreAllMocks()
  })

  it('renders the workspace directory with one heading, the real clients and their actions', async () => {
    renderPage()

    expect(await screen.findByText('Tenant Client')).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 1, name: 'Clients' })).toBeInTheDocument()
    expect(screen.getByText('client.example.com')).toBeInTheDocument()
    expect(screen.getByText('Casey Client')).toBeInTheDocument()
    expect(screen.getByText('client@example.com')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /add client/i })).toBeEnabled()
    // Two of four required sections approved: progress, and the step that finishes it.
    expect(screen.getByRole('button', { name: 'Tenant Client host brief, 2 of 4 required sections approved' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Finish brief' })).toBeInTheDocument()
    // The owner opens a client's portal from the row menu.
    openClientMenu('Tenant Client')
    expect(screen.getByRole('menuitem', { name: 'Open full record' })).toHaveAttribute('href', `/app/clients/${client.id}`)
    expect(screen.getByRole('menuitem', { name: 'Edit client' })).toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: 'Pause client' })).toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: 'Archive client' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('menuitem', { name: 'Preview portal' }))
    await waitFor(() => expect(openClientPortalPreview).toHaveBeenCalledWith(workspaceId, client.id))
    // Sign out lives in the menu on the person's avatar.
    expect(screen.getByRole('button', { name: /^Account menu: / })).toBeEnabled()
    expect(mockedList).toHaveBeenCalledWith(workspaceId)
  })

  it('lets a workspace member inspect clients without management controls', async () => {
    mockedUseAuth.mockReturnValue({ ...ownerAuth, membership: { role: 'member' }, canWriteClients: false } as never)
    mockedList.mockResolvedValue([client, pausedClient])

    renderPage()

    expect(await screen.findByRole('button', { name: 'Open Tenant Client' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /add client/i })).not.toBeInTheDocument()
    // No step that would change a client: the brief opens to read, a paused client to view.
    expect(screen.getByRole('button', { name: 'View brief' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Resume' })).not.toBeInTheDocument()
    openClientMenu('Tenant Client')
    expect(screen.getByRole('menuitem', { name: 'Client details' })).toBeInTheDocument()
    expect(screen.queryByRole('menuitem', { name: 'Edit client' })).not.toBeInTheDocument()
    expect(screen.queryByRole('menuitem', { name: 'Preview portal' })).not.toBeInTheDocument()
    expect(screen.queryByRole('menuitem', { name: 'Pause client' })).not.toBeInTheDocument()
    expect(screen.queryByRole('menuitem', { name: 'Remove client' })).not.toBeInTheDocument()
  })

  it('counts each view and shows the next step each client needs', async () => {
    mockedList.mockResolvedValue([client, pausedClient, archivedClient, readyClient])
    renderPage()
    await screen.findByText('Tenant Client')

    const views = screen.getByRole('group', { name: 'Client views' })
    expect(within(views).getByRole('button', { name: 'All clients 3' })).toHaveAttribute('aria-pressed', 'true')
    expect(within(views).getByRole('button', { name: 'Needs brief 1' })).toBeInTheDocument()
    expect(within(views).getByRole('button', { name: 'Paused 1' })).toBeInTheDocument()
    expect(within(views).getByRole('button', { name: 'Archived 1' })).toBeInTheDocument()
    // Archived clients stay out of All clients.
    expect(screen.queryByText('Archived Client')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Finish brief' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'View pipeline' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Resume' })).toBeInTheDocument()

    fireEvent.click(within(views).getByRole('button', { name: 'Needs brief 1' }))
    expect(screen.getByText('Tenant Client')).toBeInTheDocument()
    expect(screen.queryByText('Ready Client')).not.toBeInTheDocument()
    expect(screen.queryByText('Paused Client')).not.toBeInTheDocument()

    fireEvent.click(within(views).getByRole('button', { name: 'Archived 1' }))
    expect(screen.getByText('Archived Client')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Restore' })).toBeInTheDocument()
  })

  it('opens on the view named in the address', async () => {
    mockedList.mockResolvedValue([client, pausedClient])
    renderPage('/app/clients?view=paused')
    expect(await screen.findByText('Paused Client')).toBeInTheDocument()
    expect(screen.queryByText('Tenant Client')).not.toBeInTheDocument()
  })

  it('creates a client through the tenant service with the authenticated workspace ID', async () => {
    renderPage()
    await screen.findByText('Tenant Client')

    fireEvent.click(screen.getByRole('button', { name: /add client/i }))
    const dialog = screen.getByRole('dialog')
    fireEvent.change(within(dialog).getByLabelText('Client name'), { target: { value: 'New Client' } })
    fireEvent.change(within(dialog).getByLabelText('Email'), { target: { value: 'new@example.com' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Add client' }))

    await waitFor(() => {
      expect(mockedCreate).toHaveBeenCalledWith(workspaceId, {
        name: 'New Client',
        email: 'new@example.com',
        contact_person: '',
        linkedin_url: '',
        website: '',
        status: 'active',
        notes: '',
      })
    })
  })

  // The Podcast Finder's "+ Add client" and the header selector land here with ?new=1.
  it('opens the add-client dialog when linked with ?new=1', async () => {
    renderPage('/app/clients?new=1')

    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByRole('heading', { name: 'Add client' })).toBeInTheDocument()
    expect(within(dialog).getByLabelText('Client name')).toHaveValue('')
  })

  it('edits a client through the tenant service with the authenticated workspace ID', async () => {
    renderPage()
    await screen.findByText('Tenant Client')

    openClientMenu('Tenant Client')
    fireEvent.click(screen.getByRole('menuitem', { name: 'Edit client' }))
    const dialog = await screen.findByRole('dialog')
    const nameInput = within(dialog).getByLabelText('Client name')
    expect(nameInput).toHaveValue('Tenant Client')
    fireEvent.change(nameInput, { target: { value: 'Updated Tenant Client' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save changes' }))

    await waitFor(() => {
      expect(mockedUpdate).toHaveBeenCalledWith(
        workspaceId,
        client.id,
        expect.objectContaining({
          name: 'Updated Tenant Client',
          email: client.email,
          contact_person: client.contact_person,
          status: client.status,
        }),
      )
    })
  })

  it('pauses, resumes and restores by saving only the status', async () => {
    mockedList.mockResolvedValue([client, pausedClient, archivedClient])
    mockedUpdate.mockResolvedValue({ ...client, status: 'paused' })
    const records = [client, pausedClient, archivedClient]
    mockedDetail.mockImplementation(async (_workspace, id) => ({ client: records.find((entry) => entry.id === id) }) as never)
    renderPage()
    await screen.findByText('Tenant Client')

    openClientMenu('Tenant Client')
    fireEvent.click(screen.getByRole('menuitem', { name: 'Pause client' }))
    await waitFor(() => expect(mockedUpdate).toHaveBeenCalledWith(workspaceId, client.id, {
      name: client.name,
      email: client.email,
      contact_person: client.contact_person,
      linkedin_url: client.linkedin_url,
      website: client.website,
      notes: client.notes,
      status: 'paused',
    }))

    await waitFor(() => expect(screen.getByRole('button', { name: 'Resume' })).toBeEnabled())
    fireEvent.click(screen.getByRole('button', { name: 'Resume' }))
    await waitFor(() => expect(mockedUpdate).toHaveBeenCalledWith(workspaceId, pausedClient.id, expect.objectContaining({ name: 'Paused Client', status: 'active' })))

    fireEvent.click(screen.getByRole('button', { name: 'Archived 1' }))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Restore' })).toBeEnabled())
    fireEvent.click(screen.getByRole('button', { name: 'Restore' }))
    await waitFor(() => expect(mockedUpdate).toHaveBeenCalledWith(workspaceId, archivedClient.id, expect.objectContaining({ status: 'active' })))
  })

  it('saves a status change over the record as it stands now, not the copy in the list', async () => {
    mockedList.mockResolvedValue([client])
    mockedDetail.mockResolvedValue({ client: { ...client, email: 'newer@example.com', notes: 'Edited by a teammate.' } } as never)
    mockedUpdate.mockResolvedValue({ ...client, status: 'paused' })
    renderPage()
    await screen.findByText('Tenant Client')

    openClientMenu('Tenant Client')
    fireEvent.click(screen.getByRole('menuitem', { name: 'Pause client' }))
    await waitFor(() => expect(mockedUpdate).toHaveBeenCalledWith(workspaceId, client.id, expect.objectContaining({
      email: 'newer@example.com',
      notes: 'Edited by a teammate.',
      status: 'paused',
    })))
  })

  it('leaves a client alone when its status moved since the list was drawn', async () => {
    mockedList.mockResolvedValue([client])
    mockedDetail.mockResolvedValue({ client: { ...client, status: 'churned' } } as never)
    renderPage()
    await screen.findByText('Tenant Client')

    openClientMenu('Tenant Client')
    fireEvent.click(screen.getByRole('menuitem', { name: 'Pause client' }))
    await waitFor(() => expect(mockedList.mock.calls.length).toBeGreaterThan(1))
    expect(mockedUpdate).not.toHaveBeenCalled()
  })

  it('searches by every word typed and recovers from an empty result', async () => {
    mockedList.mockResolvedValue([client, readyClient])
    renderPage()
    await screen.findByText('Tenant Client')

    const search = screen.getByRole('textbox', { name: 'Search clients' })
    fireEvent.change(search, { target: { value: 'ready robin' } })
    expect(screen.getByText('Ready Client')).toBeInTheDocument()
    expect(screen.queryByText('Tenant Client')).not.toBeInTheDocument()

    fireEvent.change(search, { target: { value: 'nobody here' } })
    expect(screen.getByText('No matching clients')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Show all clients' }))
    expect(screen.getByText('Tenant Client')).toBeInTheDocument()
    expect(search).toHaveValue('')

    // "/" reaches search from anywhere that is not a text field.
    fireEvent.keyDown(document.body, { key: '/' })
    expect(search).toHaveFocus()
    fireEvent.change(search, { target: { value: 'tenant' } })
    fireEvent.click(screen.getByRole('button', { name: 'Clear search' }))
    expect(search).toHaveValue('')
  })

  it('filters by brief progress with a removable chip, and sorts', async () => {
    mockedList.mockResolvedValue([client, readyClient])
    renderPage()
    await screen.findByText('Tenant Client')

    openMenu(screen.getByRole('button', { name: 'Filters' }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Ready' }))
    expect(screen.queryByText('Tenant Client')).not.toBeInTheDocument()
    expect(screen.getByText('Ready Client')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Filters · 1' })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Remove filter: Ready' }))
    expect(screen.getByText('Tenant Client')).toBeInTheDocument()

    openMenu(screen.getByRole('button', { name: 'Sort, Active first' }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Name Z–A' }))
    const names = screen.getAllByRole('button', { name: /^Open / }).map((button) => button.getAttribute('aria-label'))
    expect(names).toEqual(['Open Tenant Client', 'Open Ready Client'])
  })

  it('pages through a long list and keeps the same clients in the grid', async () => {
    mockedList.mockResolvedValue(Array.from({ length: 10 }, (_, index) => ({
      ...client,
      id: `88888888-8888-4888-8888-88888888880${index}`,
      name: `Client ${index}`,
    })))
    renderPage()
    await screen.findByText('Client 0')

    expect(screen.getByText('Showing 1–8 of 10 clients')).toBeInTheDocument()
    expect(screen.queryByText('Client 9')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Next page' }))
    expect(screen.getByText('Showing 9–10 of 10 clients')).toBeInTheDocument()
    expect(screen.getByText('Client 9')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Grid view' }))
    expect(screen.getByTestId('client-directory-grid')).toBeInTheDocument()
    expect(screen.getByText('Client 9')).toBeInTheDocument()
    expect(screen.getByText('Showing 9–10 of 10 clients')).toBeInTheDocument()
  })

  it('inspects a client in the details panel without changing the working client', async () => {
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: 'Open Tenant Client' }))

    const panel = await screen.findByRole('dialog', { name: 'Client details' })
    expect(within(panel).getByRole('tab', { name: 'Overview' })).toHaveAttribute('aria-selected', 'true')
    expect(within(panel).getByText('Casey Client')).toBeInTheDocument()
    expect(within(panel).getByRole('link', { name: 'Open full client record' })).toHaveAttribute('href', `/app/clients/${client.id}`)
    // The sections still to approve come from the same rules as the client record.
    expect(await within(panel).findByText(/Still to approve — Listener value & takeaways, Booking details & boundaries/)).toBeInTheDocument()
    expect(mockedDetail).toHaveBeenCalledWith(workspaceId, client.id)
    expect(window.localStorage.getItem(workingClientStorageKey(workspaceId, userId))).toBeNull()

    fireEvent.click(within(panel).getByRole('tab', { name: 'Host brief' }))
    const card = await within(panel).findByTestId('host-brief-card')
    expect(card).toHaveAttribute('data-client', client.id)
    expect(card).toHaveAttribute('data-can-manage', 'true')
    // Approving a section re-reads the list, so counts and next steps follow.
    const listReads = mockedList.mock.calls.length
    fireEvent.click(within(card).getByRole('button', { name: 'Approve a section' }))
    await waitFor(() => expect(mockedList.mock.calls.length).toBeGreaterThan(listReads))

    fireEvent.click(within(panel).getByRole('tab', { name: 'Pipeline' }))
    expect(await within(panel).findByText('The Founder Exchange')).toBeInTheDocument()
    expect(within(panel).getByText('Booked')).toBeInTheDocument()
    expect(within(panel).queryByText('A Show That Passed')).not.toBeInTheDocument()
    expect(mockedPipeline).toHaveBeenCalledWith(workspaceId, { clientId: client.id })
    expect(within(panel).getByRole('link', { name: 'Open full pipeline' })).toHaveAttribute('href', `/app/client-podcast-system?client=${client.id}`)
  })

  it('opens the panel named in the address and asks before discarding unsaved brief text', async () => {
    renderPage(`/app/clients?details=${client.id}&tab=brief`)

    const panel = await screen.findByRole('dialog', { name: 'Client details' })
    fireEvent.click(await within(panel).findByRole('button', { name: 'Type in the brief' }))

    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
    fireEvent.click(within(panel).getByRole('tab', { name: 'Pipeline' }))
    expect(confirm).toHaveBeenCalledWith('Discard your unsaved changes?')
    expect(within(panel).getByRole('tab', { name: 'Host brief' })).toHaveAttribute('aria-selected', 'true')

    confirm.mockReturnValue(true)
    fireEvent.click(within(panel).getByRole('button', { name: 'Close' }))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Client details' })).not.toBeInTheDocument())
  })

  it('sets the working client from a row and names it in the compact header selector', async () => {
    renderPage()
    await screen.findByText('Tenant Client')
    expect(screen.getByRole('button', { name: 'Working client, All clients' })).toBeInTheDocument()

    openClientMenu('Tenant Client')
    fireEvent.click(screen.getByRole('menuitem', { name: 'Set as working client' }))

    expect(await screen.findByRole('button', { name: 'Working client, Tenant Client' })).toBeInTheDocument()
    expect(window.localStorage.getItem(workingClientStorageKey(workspaceId, userId))).toBe(client.id)
    // Chosen from the row, the page stays where it is and marks that row.
    const marked = screen.getByRole('button', { name: 'Open Tenant Client, working client' })
    expect(within(marked).getByText('Working')).toBeInTheDocument()
    expect(marked.closest('article')).toHaveAttribute('data-working', 'true')

    openMenu(screen.getByRole('button', { name: 'Working client, Tenant Client' }))
    expect(screen.getByRole('menuitem', { name: 'Add client' })).toHaveAttribute('href', '/app/clients?new=1')
    fireEvent.click(screen.getByRole('menuitem', { name: 'All clients' }))
    expect(await screen.findByRole('button', { name: 'Working client, All clients' })).toBeInTheDocument()
    expect(window.localStorage.getItem(workingClientStorageKey(workspaceId, userId))).toBeNull()
    expect(screen.getByRole('button', { name: 'Open Tenant Client' }).closest('article')).not.toHaveAttribute('data-working')
  })

  it('lists incomplete host briefs under the bell and opens one', async () => {
    mockedList.mockResolvedValue([client, readyClient, pausedClient])
    renderPage()
    await screen.findByText('Tenant Client')

    openMenu(screen.getByRole('button', { name: 'Incomplete host briefs: 1' }))
    fireEvent.click(screen.getByRole('menuitem', { name: /Tenant Client 2 of 4 required sections approved/ }))
    const panel = await screen.findByRole('dialog', { name: 'Client details' })
    expect(within(panel).getByRole('tab', { name: 'Host brief' })).toHaveAttribute('aria-selected', 'true')
  })

  it('deletes a client through the tenant service with the authenticated workspace ID', async () => {
    renderPage()
    await screen.findByText('Tenant Client')

    openClientMenu('Tenant Client')
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Remove client' }))
    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByText(/permanently removes Tenant Client/i)).toBeInTheDocument()
    // The dialog first looks for a client intake that would be deleted too.
    await waitFor(() => expect(within(dialog).getByRole('button', { name: 'Remove client' })).toBeEnabled())
    fireEvent.click(within(dialog).getByRole('button', { name: 'Remove client' }))

    await waitFor(() => {
      expect(mockedDelete).toHaveBeenCalledWith(workspaceId, client.id)
    })
    expect(mockedPurgeIntake).not.toHaveBeenCalled()
  })

  // The database refuses to delete a client whose intake is on file, so the
  // dialog says the intake goes too and purges it first, the server's way.
  it('warns that a client intake is deleted too, then purges it before the client', async () => {
    const order: string[] = []
    mockedIntakes.mockResolvedValue({
      instances: [
        { id: 'intake-open', client_id: client.id, archived_at: null },
        { id: 'intake-archived', client_id: client.id.toUpperCase(), archived_at: '2026-08-01T00:00:00.000Z' },
        { id: 'intake-other', client_id: '99999999-9999-4999-8999-999999999999', archived_at: null },
      ],
    } as never)
    mockedArchiveIntake.mockImplementation(async (_workspace, id) => { order.push(`archive ${id}`); return {} as never })
    mockedPurgeIntake.mockImplementation(async (_workspace, id) => { order.push(`purge ${id}`); return {} as never })
    mockedDelete.mockImplementation(async () => { order.push('delete client') })
    renderPage()
    await screen.findByText('Tenant Client')

    openClientMenu('Tenant Client')
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Remove client' }))
    const dialog = screen.getByRole('dialog')
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Tenant Client has 2 client intakes on file.')
    expect(mockedIntakes).toHaveBeenCalledWith(workspaceId, ['instances'])
    fireEvent.click(within(dialog).getByRole('button', { name: 'Remove client and intake' }))

    await waitFor(() => expect(mockedDelete).toHaveBeenCalledWith(workspaceId, client.id))
    expect(order).toEqual(['archive intake-open', 'purge intake-open', 'purge intake-archived', 'delete client'])
  })

  it('keeps the client when its intake cannot be deleted, and says why', async () => {
    mockedIntakes.mockResolvedValue({ instances: [{ id: 'intake-open', client_id: client.id, archived_at: null }] } as never)
    mockedPurgeIntake.mockRejectedValue(new Error('Owner or administrator access is required'))
    renderPage()
    await screen.findByText('Tenant Client')

    openClientMenu('Tenant Client')
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Remove client' }))
    const dialog = screen.getByRole('dialog')
    fireEvent.click(await within(dialog).findByRole('button', { name: 'Remove client and intake' }))

    await waitFor(() => expect(mockedPurgeIntake).toHaveBeenCalledWith(workspaceId, 'intake-open'))
    await waitFor(() => expect(within(dialog).getByRole('button', { name: 'Remove client and intake' })).toBeEnabled())
    expect(mockedDelete).not.toHaveBeenCalled()
  })
})
