import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import GmailConnectionCallback from '@/pages/app/GmailConnectionCallback'
import { takeGmailOAuthCallback } from '@/lib/gmailOAuthCallback'
import { completeWorkspaceGmailConnection, startWorkspaceGmailConnection } from '@/services/workspaceGmail'

const workspaceId = '11111111-1111-4111-8111-111111111111'

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ workspace: { id: '11111111-1111-4111-8111-111111111111' } }),
}))
vi.mock('@/components/workspace/WorkspaceLayout', () => ({
  WorkspaceLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}))
vi.mock('@/lib/gmailOAuthCallback', () => ({ takeGmailOAuthCallback: vi.fn() }))
vi.mock('@/services/workspaceGmail', () => ({
  completeWorkspaceGmailConnection: vi.fn(),
  startWorkspaceGmailConnection: vi.fn(),
  workspaceGmailQueryKey: (id: string) => ['workspace-gmail-connection', id],
}))
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))

function renderPage() {
  const client = new QueryClient()
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/app/settings/gmail/callback']}>
        <Routes>
          <Route path="/app/settings/gmail/callback" element={<GmailConnectionCallback />} />
          <Route path="/app/settings" element={<p>Settings page</p>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

beforeEach(() => vi.clearAllMocks())

describe('GmailConnectionCallback', () => {
  it('hands the code to the server and returns to settings', async () => {
    vi.mocked(takeGmailOAuthCallback).mockReturnValue({ code: 'the-code', state: 'the-state', error: null })
    vi.mocked(completeWorkspaceGmailConnection).mockResolvedValue({ google_email: 'owner@agency.com' })
    renderPage()
    expect(await screen.findByText('Settings page')).toBeInTheDocument()
    expect(completeWorkspaceGmailConnection).toHaveBeenCalledTimes(1)
    expect(completeWorkspaceGmailConnection).toHaveBeenCalledWith(workspaceId, 'the-code', 'the-state')
  })

  it('says a declined consent connected nothing, and calls nothing', async () => {
    vi.mocked(takeGmailOAuthCallback).mockReturnValue({ code: null, state: 'the-state', error: 'access_denied' })
    renderPage()
    expect(await screen.findByText(/Google sign-in was cancelled, so nothing was connected\./u)).toBeInTheDocument()
    expect(completeWorkspaceGmailConnection).not.toHaveBeenCalled()
    expect(screen.getByRole('link', { name: 'Back to settings' })).toHaveAttribute('href', '/app/settings?section=integrations')
  })

  it('shows the server\'s reason when the connection is refused', async () => {
    vi.mocked(takeGmailOAuthCallback).mockReturnValue({ code: 'the-code', state: 'the-state', error: null })
    vi.mocked(completeWorkspaceGmailConnection).mockRejectedValue(new Error('That connection attempt has expired. Start again from Connect Gmail'))
    renderPage()
    expect(await screen.findByText('That connection attempt has expired. Start again from Connect Gmail')).toBeInTheDocument()
  })

  it('does not guess when it is opened with nothing to complete', async () => {
    vi.mocked(takeGmailOAuthCallback).mockReturnValue(null)
    renderPage()
    await waitFor(() => expect(screen.getByText(/The connection was not finished/u)).toBeInTheDocument())
    expect(completeWorkspaceGmailConnection).not.toHaveBeenCalled()
  })

  it('restarts the connection from the failure page without a trip through settings', async () => {
    vi.mocked(takeGmailOAuthCallback).mockReturnValue({ code: null, state: 'the-state', error: 'access_denied' })
    vi.mocked(startWorkspaceGmailConnection).mockReturnValue(new Promise(() => undefined))
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: 'Try again' }))
    await waitFor(() => expect(startWorkspaceGmailConnection).toHaveBeenCalledWith(workspaceId))
    expect(screen.getByRole('button', { name: 'Opening Google…' })).toBeDisabled()
  })
})
