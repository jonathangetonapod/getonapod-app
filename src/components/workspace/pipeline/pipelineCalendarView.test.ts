import { describe, expect, it } from 'vitest'
import type { ClientPodcastSystemItem } from '@/services/clientPodcastSystem'
import { calendarEntries, monthGridDays, monthOf, nextEntryAfter, shiftMonth } from './pipelineCalendarView'

function item(id: string, clientName: string, fields: Partial<ClientPodcastSystemItem> = {}): ClientPodcastSystemItem {
  return {
    id,
    client: { id: clientName.toLowerCase(), name: clientName },
    podcast: { name: `Show ${id}`, url: null, image_url: null, host_name: null, audience_size: null },
    stage: 'booked',
    next_action: null,
    campaign: null,
    booking: null,
    legacy_outreach_at: null,
    ...fields,
  } as ClientPodcastSystemItem
}

const booking = (fields: Partial<NonNullable<ClientPodcastSystemItem['booking']>>) => ({ status: 'booked', ...fields }) as ClientPodcastSystemItem['booking']
const campaign = (launched: string) => ({ status: 'in_outreach', open_count: 0, reply_count: 0, launched_at: launched }) as ClientPodcastSystemItem['campaign']

describe('month arithmetic', () => {
  it('crosses a year boundary in both directions', () => {
    expect(shiftMonth('2026-12-01', 1)).toBe('2027-01-01')
    expect(shiftMonth('2027-01-01', -1)).toBe('2026-12-01')
    expect(shiftMonth('2026-12-01', 14)).toBe('2028-02-01')
    expect(monthOf('2027-01-31')).toBe('2027-01-01')
  })

  it('draws whole weeks, Sunday first, and no spare row', () => {
    // December 2026 starts on a Tuesday and ends on a Thursday.
    const december = monthGridDays('2026-12-01')
    expect([december[0], december.at(-1), december.length]).toEqual(['2026-11-29', '2027-01-02', 35])
    // February 2026 is exactly four weeks, Sunday to Saturday.
    const february = monthGridDays('2026-02-01')
    expect([february[0], february.at(-1), february.length]).toEqual(['2026-02-01', '2026-02-28', 28])
    // A leap February.
    expect(monthGridDays('2028-02-01')).toContain('2028-02-29')
  })
})

describe('calendarEntries', () => {
  const items = [
    item('rec', 'Amy', { booking: booking({ recording_date: '2026-12-31', publish_date: '2027-01-08' }) }),
    item('fallback', 'Amy', { booking: booking({ scheduled_date: '2026-12-04' }) }),
    item('out1', 'Amy', { stage: 'outreach', campaign: campaign('2026-12-10T22:30:00Z') }),
    item('out2', 'Amy', { stage: 'outreach', campaign: campaign('2026-12-10T09:00:00Z') }),
    item('out3', 'Bo', { stage: 'outreach', legacy_outreach_at: '2026-12-10T12:00:00Z' }),
    // Published since: the day outreach went out stays on the calendar.
    item('moved', 'Bo', { stage: 'published', campaign: campaign('2026-12-02T00:00:00Z'), booking: booking({ status: 'published', recording_date: '2026-12-15', publish_date: '2026-12-22' }) }),
  ]

  it('gives the month and the agenda the same entries, in date order', () => {
    const entries = calendarEntries(items, '2026-12-01', 'all')
    expect(entries.map((entry) => [entry.day, entry.kind, entry.activity.clientName, entry.activities.length])).toEqual([
      ['2026-12-02', 'outreach', 'Bo', 1],
      ['2026-12-04', 'recording', 'Amy', 1],
      // One client's outreach on one day is one entry; another client's is its own.
      ['2026-12-10', 'outreach', 'Amy', 2],
      ['2026-12-10', 'outreach', 'Bo', 1],
      ['2026-12-15', 'recording', 'Bo', 1],
      ['2026-12-22', 'release', 'Bo', 1],
      ['2026-12-31', 'recording', 'Amy', 1],
    ])
  })

  it('keeps a release in the month it falls in, across the year boundary', () => {
    expect(calendarEntries(items, '2027-01-01', 'all').map((entry) => [entry.day, entry.kind])).toEqual([['2027-01-08', 'release']])
    expect(calendarEntries(items, '2026-11-01', 'all')).toEqual([])
  })

  it('filters by activity', () => {
    expect(calendarEntries(items, '2026-12-01', 'release').map((entry) => entry.id)).toEqual(['moved:release'])
    expect(calendarEntries(items, '2026-12-01', 'outreach')).toHaveLength(3)
  })

  it('points an empty month at the next thing scheduled', () => {
    expect(nextEntryAfter(items, '2026-11-01', 'all', '2026-11-12')?.id).toBe('moved:outreach')
    expect(nextEntryAfter(items, '2026-11-01', 'recording', '2026-11-12')?.id).toBe('fallback:recording')
    // Nothing behind today is "next".
    expect(nextEntryAfter(items, '2026-10-01', 'all', '2027-01-09')).toBeNull()
  })
})
