import { describe, expect, it } from 'vitest'
import {
  clientBriefProgress,
  clientDirectoryCounts,
  clientDirectoryPages,
  clientListView,
  clientNeedsBrief,
  clientNextStep,
  type ClientDirectoryQuery,
} from './clientListView'

const client = (name: string, status: 'active' | 'paused' | 'churned', extra: Record<string, unknown> = {}) => ({
  name, status, email: null, contact_person: null, website: null, updated_at: '2026-01-01T00:00:00Z', ...extra,
})
const brief = (approved: number) => ({ host_brief: { approved_required: approved, total_required: 4, ready: approved === 4 } })
const names = (rows: Array<{ name: string }>) => rows.map((row) => row.name)
const query = (overrides: Partial<ClientDirectoryQuery> = {}): ClientDirectoryQuery => ({
  view: 'all', search: '', stage: 'any', activeOnly: false, sort: 'status', ...overrides,
})

describe('clientListView', () => {
  const clients = [
    client('Zed', 'active', brief(0)),
    client('Old Co', 'churned', brief(4)),
    client('Mia', 'paused', { ...brief(2), email: 'mia@guidingfinancial.com', updated_at: '2026-11-01T00:00:00Z' }),
    client('Amy', 'active', { ...brief(4), contact_person: 'Frank Torres', website: 'https://amy.example.com' }),
    client('Bo', 'active', brief(3)),
  ]

  it('keeps archived clients out of All and puts active clients first', () => {
    expect(names(clientListView(clients, query()))).toEqual(['Amy', 'Bo', 'Zed', 'Mia'])
    expect(names(clientListView(clients, query({ view: 'archived' })))).toEqual(['Old Co'])
    expect(names(clientListView(clients, query({ view: 'paused' })))).toEqual(['Mia'])
  })

  it('counts each tab, with Needs brief as active clients whose brief is not ready', () => {
    expect(clientDirectoryCounts(clients)).toEqual({ all: 4, 'needs-brief': 2, paused: 1, archived: 1 })
    expect(names(clientListView(clients, query({ view: 'needs-brief' })))).toEqual(['Bo', 'Zed'])
    // A paused client with an unfinished brief is not waiting on anyone.
    expect(clientNeedsBrief(clients[2])).toBe(false)
  })

  it('searches name, contact, email and website by every word typed', () => {
    expect(names(clientListView(clients, query({ search: 'frank' })))).toEqual(['Amy'])
    expect(names(clientListView(clients, query({ search: 'GUIDING' })))).toEqual(['Mia'])
    expect(names(clientListView(clients, query({ search: 'amy torres' })))).toEqual(['Amy'])
    expect(names(clientListView(clients, query({ search: 'amy nobody' })))).toEqual([])
  })

  it('filters by brief progress and by active only', () => {
    expect(names(clientListView(clients, query({ stage: 'not-started' })))).toEqual(['Zed'])
    expect(names(clientListView(clients, query({ stage: 'in-progress' })))).toEqual(['Bo', 'Mia'])
    expect(names(clientListView(clients, query({ stage: 'ready' })))).toEqual(['Amy'])
    expect(names(clientListView(clients, query({ activeOnly: true })))).toEqual(['Amy', 'Bo', 'Zed'])
  })

  it('sorts by name either way, recency or brief progress', () => {
    expect(names(clientListView(clients, query({ sort: 'name' })))).toEqual(['Amy', 'Bo', 'Mia', 'Zed'])
    expect(names(clientListView(clients, query({ sort: 'name-desc' })))).toEqual(['Zed', 'Mia', 'Bo', 'Amy'])
    expect(names(clientListView(clients, query({ sort: 'updated' })))[0]).toBe('Mia')
    expect(names(clientListView(clients, query({ sort: 'brief' })))).toEqual(['Zed', 'Mia', 'Bo', 'Amy'])
  })

  it('offers one next step from status and brief progress', () => {
    expect(clients.map(clientNextStep)).toEqual(['start-brief', 'restore', 'resume', 'pipeline', 'finish-brief'])
  })

  it('falls back to the filled-field count when the server sends no brief summary', () => {
    expect(clientBriefProgress(client('Old build', 'active', { ai_sdr_profile_completed_fields: 2, ai_sdr_profile_total_fields: 6 })))
      .toEqual({ done: 2, total: 6, ready: false })
    expect(clientBriefProgress(client('Old build', 'active', { ai_sdr_profile_ready: true })).ready).toBe(true)
  })

  it('lists the first, last and neighbouring pages with gaps marked', () => {
    expect(clientDirectoryPages(1, 1)).toEqual([1])
    expect(clientDirectoryPages(1, 3)).toEqual([1, 2, 3])
    expect(clientDirectoryPages(5, 9)).toEqual([1, 0, 4, 5, 6, 0, 9])
  })
})
