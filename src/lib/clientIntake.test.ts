import { describe, expect, it } from 'vitest'
import {
  archivedIntakes,
  completedSections,
  intakeEvents,
  orderCurrentIntakes,
  pinnedSectionCount,
  reminderDraft,
} from '@/lib/clientIntake'
import type { OnboardingInstanceSummary, OnboardingTemplate } from '@/services/workspaceOnboarding'

const now = Date.parse('2026-12-17T12:00:00.000Z')
const iso = (daysAgo: number) => new Date(now - daysAgo * 86_400_000).toISOString()

const intake = (overrides: Partial<OnboardingInstanceSummary> = {}): OnboardingInstanceSummary => ({
  id: '55555555-5555-4555-8555-555555555555',
  workspace_id: '11111111-1111-4111-8111-111111111111',
  client_id: '66666666-6666-4666-8666-666666666666',
  template_version_id: '44444444-4444-4444-8444-444444444444',
  template_id: '33333333-3333-4333-8333-333333333333',
  template_name: 'Guest onboarding',
  template_version: 3,
  client_name: 'Client One',
  recipient_name: 'Casey Lane',
  recipient_email: 'casey@example.com',
  status: 'in_progress',
  capability_generation: 1,
  capability_expires_at: iso(-10),
  current_revision: 1,
  created_at: iso(10),
  updated_at: iso(1),
  invited_at: iso(10),
  viewed_at: null,
  started_at: null,
  submitted_at: null,
  changes_requested_at: null,
  approved_at: null,
  revoked_at: null,
  archived_at: null,
  progress_section: 0,
  draft_lock_version: 0,
  open_comment_count: 0,
  profile_status: null,
  delivery: null,
  ...overrides,
})

describe('client intake helpers', () => {
  it('puts the intake awaiting review first and leaves archived ones out of current', () => {
    const approved = intake({ id: 'a', status: 'approved', created_at: iso(1) })
    const review = intake({ id: 'b', status: 'submitted', created_at: iso(5) })
    const archived = intake({ id: 'c', status: 'submitted', archived_at: iso(2) })
    expect(orderCurrentIntakes([approved, archived, review], now).map((row) => row.id)).toEqual(['b', 'a'])
    expect(archivedIntakes([approved, archived, review]).map((row) => row.id)).toEqual(['c'])
  })

  it('counts sections from the pinned version only', () => {
    const template = {
      id: '33333333-3333-4333-8333-333333333333',
      published_version: 4,
      published_definition: { sections: [{}, {}, {}, {}] },
    } as unknown as OnboardingTemplate
    expect(pinnedSectionCount(intake(), [template], null)).toBeNull()
    expect(pinnedSectionCount(intake({ template_version: 4 }), [template], null)).toBe(4)
    expect(pinnedSectionCount(intake(), [template], 6)).toBe(6)
  })

  it('reports finished sections, and all of them once submitted', () => {
    expect(completedSections(intake({ started_at: iso(2), progress_section: 2 }), 6)).toBe(2)
    expect(completedSections(intake({ progress_section: 2 }), 6)).toBe(0)
    expect(completedSections(intake({ status: 'submitted', submitted_at: iso(1), progress_section: 5 }), 6)).toBe(6)
  })

  it('lists only recorded events, newest first, and omits an approval with no date', () => {
    const events = intakeEvents(intake({ status: 'approved', viewed_at: iso(8), started_at: iso(7), submitted_at: iso(3) }), now)
    expect(events.map((event) => event.label)).toEqual(['Answers submitted', 'Form started', 'Link opened', 'Intake sent'])
    expect(events.at(-1)?.detail).toBe('Guest onboarding v3')
    const approvedWithDate = intakeEvents(intake({ status: 'approved', submitted_at: iso(3), approved_at: iso(2) }), now)
    expect(approvedWithDate[0].label).toBe('Intake approved')
  })

  it('records an expiry only when the link lapsed before submission', () => {
    expect(intakeEvents(intake({ capability_expires_at: iso(1) }), now)[0].label).toBe('Link expired')
    expect(intakeEvents(intake({ status: 'approved', capability_expires_at: iso(1) }), now).map((event) => event.label)).not.toContain('Link expired')
  })

  it('drafts a reminder by first name with real progress', () => {
    const text = reminderDraft(intake({ started_at: iso(2), progress_section: 2 }), 2, 6, 'Acme Agency')
    expect(text).toContain('Hi Casey,')
    expect(text).toContain('You have completed 2 of 6 sections.')
    expect(text.endsWith('Acme Agency')).toBe(true)
  })
})
