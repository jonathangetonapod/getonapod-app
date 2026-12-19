import type { ReactNode } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, useNavigate } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import WorkspaceOnboarding from '@/pages/app/WorkspaceOnboarding'
import { useAuth } from '@/contexts/AuthContext'
import {
  approveOnboardingAnswers,
  getWorkspaceOnboardingDetail,
  listWorkspaceOnboarding,
  resendOnboardingInvitation,
  type OnboardingInstanceDetail,
  type OnboardingInstanceSummary,
  type OnboardingTemplate,
  type WorkspaceOnboardingData,
} from '@/services/workspaceOnboarding'

// The Gmail notices read their own data and have their own tests.
vi.mock('@/components/workspace/WorkspaceGmailNotices', () => ({ GmailReconnectBanner: () => null, GmailSenderHint: () => null }))
vi.mock('@/contexts/AuthContext', () => ({ useAuth: vi.fn() }))
vi.mock('@/components/workspace/WorkspaceLayout', () => ({
  WorkspaceLayout: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}))
vi.mock('@/services/workspaceOnboarding', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/services/workspaceOnboarding')>()
  return {
    ...actual,
    listWorkspaceOnboarding: vi.fn(),
    getWorkspaceOnboardingDetail: vi.fn(),
    approveOnboardingAnswers: vi.fn(),
    resendOnboardingInvitation: vi.fn(),
  }
})

const mockedList = vi.mocked(listWorkspaceOnboarding)
const mockedDetail = vi.mocked(getWorkspaceOnboardingDetail)
const mockedApprove = vi.mocked(approveOnboardingAnswers)

const workspaceId = '11111111-1111-4111-8111-111111111111'
const clientA = '66666666-6666-4666-8666-666666666666'
const clientB = '77777777-7777-4777-8777-777777777777'
const day = 86_400_000
const iso = (daysAgo: number) => new Date(Date.now() - daysAgo * day).toISOString()

const definition = {
  schema_version: 1 as const,
  intro_title: 'Welcome',
  intro_body: '',
  completion_message: '',
  sections: [
    { id: 's1', title: 'Basic information', description: '', questions: [{ id: 'q1', type: 'short_text' as const, label: 'Preferred name', description: '', required: true, placeholder: '', mapping: null }] },
    { id: 's2', title: 'Your story', description: '', questions: [{ id: 'q2', type: 'long_text' as const, label: 'What shaped your work?', description: '', required: true, placeholder: '', mapping: null }] },
    { id: 's3', title: 'Topics', description: '', questions: [{ id: 'q3', type: 'multi_select' as const, label: 'Which topics?', description: '', required: false, placeholder: '', mapping: null, options: [{ id: 'o1', label: 'Leadership' }, { id: 'o2', label: 'Succession' }] }] },
  ],
}

const template: OnboardingTemplate = {
  id: '33333333-3333-4333-8333-333333333333',
  workspace_id: workspaceId,
  name: 'Guest onboarding',
  description: '',
  status: 'published',
  definition,
  published_definition: definition,
  has_unpublished_changes: false,
  reminder_days: [],
  published_version: 3,
  is_default: true,
  created_at: iso(30),
  updated_at: iso(30),
  archived_at: null,
}

const instance = (overrides: Partial<OnboardingInstanceSummary> = {}): OnboardingInstanceSummary => ({
  id: '55555555-5555-4555-8555-555555555555',
  workspace_id: workspaceId,
  client_id: clientA,
  template_version_id: '44444444-4444-4444-8444-444444444444',
  template_id: template.id,
  template_name: 'Guest onboarding',
  template_version: 3,
  client_name: 'Morgan Reed',
  recipient_name: 'Morgan Reed',
  recipient_email: 'morgan@example.com',
  status: 'approved',
  capability_generation: 1,
  capability_expires_at: new Date(Date.now() + 9 * day).toISOString(),
  current_revision: 1,
  created_at: iso(10),
  updated_at: iso(2),
  invited_at: iso(10),
  viewed_at: iso(9),
  started_at: iso(9),
  submitted_at: iso(3),
  changes_requested_at: null,
  approved_at: null,
  revoked_at: null,
  archived_at: null,
  progress_section: 2,
  draft_lock_version: 1,
  open_comment_count: 0,
  profile_status: null,
  delivery: null,
  ...overrides,
})

const detailFor = (summary: OnboardingInstanceSummary, answers: Record<string, unknown>): OnboardingInstanceDetail => ({
  ...summary,
  definition,
  answers,
  revisions: [],
  comments: [],
  profile: null,
  assets: [],
  assigned_membership_ids: [],
})

const clients = [
  { id: clientA, workspace_id: workspaceId, name: 'Morgan Reed', email: 'morgan@example.com', contact_person: 'Morgan Reed', status: 'active' },
  { id: clientB, workspace_id: workspaceId, name: 'Riley Park', email: 'riley@example.com', contact_person: 'Riley Park', status: 'active' },
]

const listData = (instances: OnboardingInstanceSummary[], overrides: Partial<WorkspaceOnboardingData> = {}): WorkspaceOnboardingData => ({
  workspace: { id: workspaceId, name: 'Acme Agency', logo_path: null, logo_updated_at: null, client_contact_email: 'hello@acme.test', client_brand_accent_color: null },
  email_delivery: { configured: true },
  viewer_role: 'owner',
  can_manage: true,
  templates: [template],
  clients: [],
  assignable_members: [],
  instances,
  ...overrides,
})

function mockList(instances: () => OnboardingInstanceSummary[], overrides: Partial<WorkspaceOnboardingData> = {}) {
  mockedList.mockImplementation(async (_id, include) => (include?.includes('clients')
    ? listData([], { clients, ...overrides })
    : listData(instances(), overrides)))
}

let navigateTo: (path: string) => void = () => undefined
const NavigateProbe = () => {
  const navigate = useNavigate()
  navigateTo = (path) => navigate(path)
  return null
}

function renderPage(clientId = clientA) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[`/app/onboarding?client=${clientId}`]} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <NavigateProbe />
        <WorkspaceOnboarding />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

const currentCard = () => screen.getByRole('region', { name: /Guest onboarding/u })

describe('WorkspaceOnboarding client intake view', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(useAuth).mockReturnValue({
      user: { id: '22222222-2222-4222-8222-222222222222' },
      workspace: { id: workspaceId, name: 'Acme Agency' },
      signOut: vi.fn(),
    } as never)
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => { callback(0); return 0 })
  })

  it('shows an approved intake’s form and status up front, and its answers in one click', async () => {
    const approved = instance({ approved_at: iso(1) })
    mockList(() => [approved])
    mockedDetail.mockResolvedValue(detailFor(approved, { q1: 'Morgan', q2: 'Taking over a family business.', q3: ['o1', 'o2'] }))
    renderPage()

    expect(await screen.findByRole('heading', { level: 1, name: 'Morgan Reed' })).toBeInTheDocument()
    const card = await screen.findByRole('region', { name: /Guest onboarding/u })
    expect(within(card).getByText('Approved')).toBeInTheDocument()
    expect(within(card).getByText('3 of 3 sections complete')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'New intake' })).toBeInTheDocument()

    fireEvent.click(within(card).getByRole('button', { name: 'View submitted answers' }))
    expect(await screen.findByText('Taking over a family business.')).toBeVisible()
    expect(screen.getByText('Leadership, Succession')).toBeVisible()
    expect(screen.getByRole('heading', { name: 'Submitted answers' })).toHaveFocus()
    expect(screen.getByRole('button', { name: 'Collapse all' })).toBeInTheDocument()
    expect(screen.getByText('Intake approved')).toBeInTheDocument()
    // Archive stays in the secondary menu, not on the card.
    expect(within(card).queryByRole('button', { name: 'Archive' })).not.toBeInTheDocument()
  })

  it('reviews, then approves once, and updates status, action and activity together', async () => {
    let state = instance({ status: 'submitted' })
    mockList(() => [state])
    mockedDetail.mockImplementation(async () => detailFor(state, { q1: 'Morgan', q2: 'A story', q3: [] }))
    let resolveApprove: () => void = () => undefined
    mockedApprove.mockImplementation(() => new Promise((resolve) => {
      resolveApprove = () => {
        state = instance({ status: 'approved', approved_at: new Date().toISOString(), updated_at: new Date().toISOString() })
        resolve({} as never)
      }
    }))
    renderPage()

    const card = await screen.findByRole('region', { name: /Guest onboarding/u })
    expect(within(card).getByText('Awaiting review')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Approve intake' })).not.toBeInTheDocument()
    fireEvent.click(within(card).getByRole('button', { name: 'Review answers' }))
    expect(await screen.findByText('A story')).toBeVisible()

    const approve = await screen.findByRole('button', { name: 'Approve intake' })
    await waitFor(() => expect(approve).toBeEnabled())
    fireEvent.click(approve)
    const pending = await screen.findByRole('button', { name: /Approving/u })
    expect(pending).toBeDisabled()
    // A second click while saving cannot send a duplicate.
    fireEvent.click(pending)
    expect(mockedApprove).toHaveBeenCalledTimes(1)
    expect(mockedApprove).toHaveBeenCalledWith(workspaceId, state.id)

    await act(async () => { resolveApprove() })
    await waitFor(() => expect(within(currentCard()).getByText('Approved')).toBeInTheDocument())
    expect(within(currentCard()).getByRole('button', { name: 'View submitted answers' })).toBeInTheDocument()
    expect(screen.getByText('Intake approved')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Approve intake' })).not.toBeInTheDocument()
  })

  it('keeps a failed approval awaiting review with a recoverable error', async () => {
    const submitted = instance({ status: 'submitted' })
    mockList(() => [submitted])
    mockedDetail.mockResolvedValue(detailFor(submitted, { q1: 'Morgan' }))
    mockedApprove.mockRejectedValueOnce(new Error('The network dropped.')).mockResolvedValueOnce({} as never)
    renderPage()

    fireEvent.click(await screen.findByRole('button', { name: 'Review answers' }))
    const approve = await screen.findByRole('button', { name: 'Approve intake' })
    await waitFor(() => expect(approve).toBeEnabled())
    fireEvent.click(approve)
    expect(await screen.findByRole('alert')).toHaveTextContent('The network dropped.')
    expect(within(currentCard()).getByText('Awaiting review')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Approve intake' }))
    await waitFor(() => expect(mockedApprove).toHaveBeenCalledTimes(2))
  })

  it('clears the previous client’s answers on switch, even when their answers arrive late', async () => {
    const forA = instance({ status: 'approved' })
    const forB = instance({ id: '88888888-8888-4888-8888-888888888888', client_id: clientB, client_name: 'Riley Park', recipient_name: 'Riley Park', status: 'submitted' })
    mockList(() => [forA, forB])
    let resolveA: (value: OnboardingInstanceDetail) => void = () => undefined
    mockedDetail.mockImplementation((_ws, id) => (id === forA.id
      ? new Promise((resolve) => { resolveA = resolve })
      : Promise.resolve(detailFor(forB, { q1: 'Riley answer' }))))
    renderPage()

    await screen.findByRole('heading', { level: 1, name: 'Morgan Reed' })
    act(() => navigateTo(`/app/onboarding?client=${clientB}`))
    expect(await screen.findByRole('heading', { level: 1, name: 'Riley Park' })).toBeInTheDocument()
    await act(async () => { resolveA(detailFor(forA, { q1: 'Morgan secret answer' })) })

    fireEvent.click(within(currentCard()).getByRole('button', { name: 'Review answers' }))
    expect(await screen.findByText('Riley answer')).toBeVisible()
    expect(screen.queryByText('Morgan secret answer')).not.toBeInTheDocument()
    expect(within(currentCard()).getByText('Awaiting review')).toBeInTheDocument()
  })

  it('shows section progress for a partial intake', async () => {
    const partial = instance({ status: 'in_progress', submitted_at: null, progress_section: 1, viewed_at: iso(1), started_at: iso(1), updated_at: iso(1) })
    mockList(() => [partial])
    mockedDetail.mockResolvedValue(detailFor(partial, { q1: 'Morgan' }))
    renderPage()
    const card = await screen.findByRole('region', { name: /Guest onboarding/u })
    expect(within(card).getByText('In progress')).toBeInTheDocument()
    expect(within(card).getByText('1 of 3 sections complete')).toBeInTheDocument()
    fireEvent.click(within(card).getByRole('button', { name: 'View section progress' }))
    expect(screen.getByRole('heading', { name: 'Section progress' })).toHaveFocus()
    expect(await screen.findByText('Complete')).toBeInTheDocument()
    expect(screen.getAllByText('Not started').length).toBeGreaterThan(0)
  })

  it('prepares a reminder for a quiet intake without sending anything', async () => {
    const quiet = instance({ status: 'in_progress', submitted_at: null, invited_at: iso(6), viewed_at: iso(5), started_at: iso(5), progress_section: 1 })
    mockList(() => [quiet])
    mockedDetail.mockResolvedValue(detailFor(quiet, { q1: 'Morgan' }))
    renderPage()
    const card = await screen.findByRole('region', { name: /Guest onboarding/u })
    expect(within(card).getByText('Needs follow-up')).toBeInTheDocument()
    fireEvent.click(within(card).getByRole('button', { name: 'Prepare reminder' }))
    const message = await screen.findByLabelText('Message to copy')
    expect((message as HTMLTextAreaElement).value).toContain('You have completed 1 of 3 sections.')
    fireEvent.change(message, { target: { value: 'Edited text' } })
    expect(message).toHaveValue('Edited text')
    expect(vi.mocked(resendOnboardingInvitation)).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Send reminder email' })).toBeInTheDocument()
  })

  it('offers a replacement for an expired intake through the new-intake flow', async () => {
    const expired = instance({ status: 'expired', submitted_at: null, capability_expires_at: iso(2), progress_section: 1 })
    mockList(() => [expired])
    mockedDetail.mockResolvedValue(detailFor(expired, {}))
    renderPage()
    const card = await screen.findByRole('region', { name: /Guest onboarding/u })
    expect(within(card).getByText('Expired')).toBeInTheDocument()
    expect(screen.getByText('Link expired')).toBeInTheDocument()
    fireEvent.click(within(card).getByRole('button', { name: 'Prepare replacement intake' }))
    expect(await screen.findByRole('heading', { name: 'New intake' })).toBeInTheDocument()
    expect(screen.getByLabelText('Contact email')).toHaveValue('morgan@example.com')
  })

  it('keeps every current intake reachable and makes the selected form explicit', async () => {
    const approved = instance({ id: '99999999-9999-4999-8999-999999999991', template_name: 'Short form', template_version: 1, approved_at: iso(1), created_at: iso(3) })
    const review = instance({ id: '99999999-9999-4999-8999-999999999992', status: 'submitted', created_at: iso(5) })
    mockList(() => [approved, review])
    mockedDetail.mockImplementation(async (_ws, id) => detailFor(id === review.id ? review : approved, {}))
    renderPage()
    const group = await screen.findByRole('group', { name: 'Current intakes (2)' })
    expect(within(group).getByRole('button', { name: /Guest onboarding v3 · Awaiting review/u })).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(within(group).getByRole('button', { name: /Short form v1 · Approved/u }))
    expect(await screen.findByRole('region', { name: /Short form/u })).toBeInTheDocument()
  })

  it('shows an archive-only client their archive beside a clear New intake action', async () => {
    const archived = instance({ archived_at: iso(4) })
    mockList(() => [archived])
    mockedDetail.mockResolvedValue(detailFor(archived, { q1: 'Archived answer' }))
    renderPage()
    expect(await screen.findByRole('heading', { name: 'No current intake' })).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: 'New intake' }).at(-1)).toBeInTheDocument()
    // The header action is primary when nothing is current.
    fireEvent.click(screen.getByRole('button', { name: 'Archived intakes (1)' }))
    fireEvent.click(await screen.findByRole('button', { name: 'View details' }))
    expect(await screen.findByText('Archived answer')).toBeInTheDocument()
  })

  it('offers a first intake to a client with none', async () => {
    mockList(() => [])
    renderPage()
    expect(await screen.findByRole('heading', { name: 'No current intake' })).toBeInTheDocument()
    expect(screen.queryByText(/Archived intakes/u)).not.toBeInTheDocument()
  })

  it('does not offer approval to a member who cannot manage intakes', async () => {
    const submitted = instance({ status: 'submitted' })
    mockList(() => [submitted], { can_manage: false, viewer_role: 'member' })
    mockedDetail.mockResolvedValue(detailFor(submitted, { q1: 'Morgan' }))
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: 'Review answers' }))
    expect(await screen.findByText('Morgan')).toBeVisible()
    expect(screen.queryByRole('button', { name: 'Approve intake' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'New intake' })).not.toBeInTheDocument()
  })
})
