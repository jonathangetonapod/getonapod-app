import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'

import { JourneyStatusCard } from '@/components/portal/JourneyStatusCard'

const steps = [
  { label: 'Shortlist', reached: true },
  { label: 'Pitches', reached: true },
  { label: 'Emailed', reached: true },
  { label: 'Host replies', reached: false },
  { label: 'Recording planned', reached: false },
  { label: 'On air', reached: false },
]

describe('JourneyStatusCard', () => {
  it('reads to a screen reader as a list of steps with where the client is', () => {
    render(
      <MemoryRouter>
        <JourneyStatusCard status={{ headline: '12 pitches sent', detail: 'Hosts usually reply within two weeks.' }} steps={steps} />
      </MemoryRouter>,
    )
    const list = screen.getByRole('list', { name: 'Progress: step 3 of 6, Emailed' })
    expect(list.querySelectorAll('li')).toHaveLength(6)
    expect(screen.getByText('Emailed').closest('li')).toHaveAttribute('aria-current', 'step')
    // Done and to come are said in words, not only by colour.
    expect(screen.getAllByText('(done)')).toHaveLength(2)
    expect(screen.getByText('(you are here)')).toBeInTheDocument()
    expect(screen.getAllByText('(to come)')).toHaveLength(3)
  })
})
