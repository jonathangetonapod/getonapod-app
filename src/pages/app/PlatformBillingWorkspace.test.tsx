import { render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import PlatformBillingWorkspace from '@/pages/app/PlatformBillingWorkspace'

const samId = '33333333-3333-4333-8333-333333333333'

const Location = () => {
  const location = useLocation()
  return <div data-testid="location">{location.pathname}{location.search}{JSON.stringify(location.state)}</div>
}

describe('PlatformBillingWorkspace', () => {
  // Billing is now a tab of the workspace's platform page.
  it('sends the old billing address to the workspace page billing tab, keeping where it came from', () => {
    render(
      <MemoryRouter
        initialEntries={[{ pathname: `/app/platform/billing/workspaces/${samId.toUpperCase()}`, state: { from: 'billing', listSearch: '?q=sam' } }]}
        future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
      >
        <Routes>
          <Route path="/app/platform/billing/workspaces/:workspaceId" element={<PlatformBillingWorkspace />} />
          <Route path="/app/platform/workspaces/:workspaceId" element={<Location />} />
        </Routes>
      </MemoryRouter>,
    )

    expect(screen.getByTestId('location')).toHaveTextContent(`/app/platform/workspaces/${samId}?tab=billing`)
    expect(screen.getByTestId('location')).toHaveTextContent('"listSearch":"?q=sam"')
  })
})
