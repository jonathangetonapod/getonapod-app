import { useMemo, useState } from 'react'
import { CalendarDays, Check, ChevronDown, ChevronLeft, ChevronRight, CircleCheck, List } from 'lucide-react'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { ClientMark } from '@/components/workspace/clients/ClientMark'
import {
  activitiesFromItems,
  DAY_LABEL,
  formatDay,
  MONTH_LABEL,
  undatedPlacements,
  type ActivityKind,
} from '@/components/workspace/clientActivity'
import type { ClientPodcastSystemItem } from '@/services/clientPodcastSystem'
import { PipelineEventPanel } from './PipelineEventPanel'
import { PodcastArt } from './PodcastArt'
import {
  CALENDAR_KIND_LABELS,
  CALENDAR_KIND_TINT,
  calendarEntries,
  monthGridDays,
  monthOf,
  nextEntryAfter,
  shiftMonth,
  type CalendarEntry,
  type CalendarKindFilter,
} from './pipelineCalendarView'

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const KINDS = Object.keys(CALENDAR_KIND_LABELS) as CalendarKindFilter[]
const SHORT_DAY = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })
/** Entries a day cell lists before "+N more". */
const DAY_PREVIEW = 3

export interface PipelineCalendarState {
  /** The first of the month on screen, YYYY-MM-01. */
  month: string
  kind: CalendarKindFilter
  agenda: boolean
}

interface PipelineCalendarProps {
  /** The selected client's records, or every client's. */
  items: ClientPodcastSystemItem[]
  /** True with one client on screen, where a client name on every entry says nothing. */
  singleClient: boolean
  today: string
  /** Held by the page, so the month and filters outlive a change of client or view. */
  state: PipelineCalendarState
  onStateChange: (state: PipelineCalendarState) => void
  onOpenItem: (itemId: string) => void
}

/**
 * Recordings, releases and the day outreach went out, as a month or as an
 * agenda of the same entries. Dates here are calendar days with no clock time,
 * drawn in UTC so a day never shifts under the reader.
 */
export const PipelineCalendar = ({ items, singleClient, today, state, onStateChange, onOpenItem }: PipelineCalendarProps) => {
  const { month, kind, agenda } = state
  const [selected, setSelected] = useState<{ entryId: string; activityId: string | null } | null>(null)
  const entries = useMemo(() => calendarEntries(items, month, kind), [items, month, kind])
  const byDay = useMemo(() => {
    const map = new Map<string, CalendarEntry[]>()
    for (const entry of entries) map.set(entry.day, [...(map.get(entry.day) ?? []), entry])
    return map
  }, [entries])
  const days = useMemo(() => monthGridDays(month), [month])
  const next = useMemo(() => (entries.length ? null : nextEntryAfter(items, month, kind, today)), [entries.length, items, month, kind, today])
  const undated = useMemo(() => undatedPlacements(items), [items])
  const prefix = month.slice(0, 7)
  const set = (patch: Partial<PipelineCalendarState>) => onStateChange({ ...state, ...patch })

  // A selection lasts only while its entry is still on screen: a panel about
  // something just filtered away, or another client's, describes nothing.
  const selectedEntry = selected ? entries.find((entry) => entry.id === selected.entryId) ?? null : null
  const selectedActivity = selectedEntry && selected?.activityId
    ? selectedEntry.activities.find((activity) => activity.id === selected.activityId)
      ?? activitiesFromItems(items).find((activity) => activity.id === selected.activityId && activity.day === selectedEntry.day)
      ?? null
    : null
  const sameDay = selectedEntry ? (byDay.get(selectedEntry.day) ?? []).flatMap((entry) => entry.activities) : []
  const open = (entry: CalendarEntry) => setSelected({
    entryId: entry.id,
    activityId: entry.kind === 'outreach' && entry.activities.length > 1 ? null : entry.activity.id,
  })

  const entryName = (entry: CalendarEntry) => (
    entry.kind !== 'outreach' ? entry.activity.podcastName
      : entry.activities.length > 1 ? `Outreach sent · ${entry.activities.length} shows` : `Outreach · ${entry.activity.podcastName}`
  )
  const entryLabel = (entry: CalendarEntry) => (
    `${formatDay(entry.day, DAY_LABEL)}, ${CALENDAR_KIND_LABELS[entry.kind]} for ${entry.activity.clientName}: ${entryName(entry)}${entry.activity.cancelled ? ' (cancelled)' : ''}`
  )

  return (
    <section className="ppl-calendar" aria-label="Calendar">
      <div className="ppl-sectionhead">
        <div className="ppl-flex">
          <button type="button" className="ppl-btn ppl-icon" aria-label="Previous month" title="Previous month" onClick={() => set({ month: shiftMonth(month, -1) })}><ChevronLeft aria-hidden="true" size={17} /></button>
          <h2 aria-live="polite">{formatDay(month, MONTH_LABEL)}</h2>
          <button type="button" className="ppl-btn ppl-icon" aria-label="Next month" title="Next month" onClick={() => set({ month: shiftMonth(month, 1) })}><ChevronRight aria-hidden="true" size={17} /></button>
          <button type="button" className="ppl-btn ppl-outline" onClick={() => set({ month: monthOf(today) })}>Today</button>
        </div>
        <div className="ppl-flex">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button type="button" className="ppl-btn ppl-outline" aria-label={`Calendar activity, ${CALENDAR_KIND_LABELS[kind]}`}>
                {CALENDAR_KIND_LABELS[kind]}<ChevronDown aria-hidden="true" size={14} />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" sideOffset={6} collisionPadding={8} className="ppl-menu">
              <DropdownMenuLabel className="ppl-legend">Calendar activity</DropdownMenuLabel>
              <DropdownMenuRadioGroup value={kind} onValueChange={(value) => set({ kind: value as CalendarKindFilter })}>
                {KINDS.map((option) => (
                  <DropdownMenuRadioItem key={option} value={option} className="ppl-option [&>span:first-child]:hidden" data-current={option === kind}>
                    {CALENDAR_KIND_LABELS[option]}
                    {option === kind && <Check aria-hidden="true" className="ppl-tick" />}
                  </DropdownMenuRadioItem>
                ))}
              </DropdownMenuRadioGroup>
            </DropdownMenuContent>
          </DropdownMenu>
          <div className="ppl-segment" role="group" aria-label="Calendar layout">
            <button type="button" className="ppl-btn ppl-icon" aria-label="Month view" title="Month view" aria-pressed={!agenda} onClick={() => set({ agenda: false })}><CalendarDays aria-hidden="true" size={17} /></button>
            <button type="button" className="ppl-btn ppl-icon" aria-label="Agenda view" title="Agenda view" aria-pressed={agenda} onClick={() => set({ agenda: true })}><List aria-hidden="true" size={17} /></button>
          </div>
        </div>
      </div>

      {entries.length === 0 && next && (
        <div className="ppl-next" role="status">
          <span>Next scheduled: <b>{CALENDAR_KIND_LABELS[next.kind]}, {next.podcastName}</b> for {next.clientName} on {formatDay(next.day, DAY_LABEL)}</span>
          <button type="button" className="ppl-btn ppl-linky" onClick={() => set({ month: monthOf(next.day) })}>Go to {formatDay(monthOf(next.day), MONTH_LABEL)}</button>
        </div>
      )}

      {agenda ? (
        entries.length === 0 ? (
          <div className="ppl-empty">
            <CircleCheck aria-hidden="true" size={24} />
            <h3>Nothing scheduled</h3>
            <small>Try another month or activity.</small>
          </div>
        ) : (
          <div className="ppl-box ppl-agenda">
            {entries.map((entry) => (
              <button key={entry.id} type="button" className="ppl-btn ppl-entry" data-cancelled={entry.activity.cancelled} onClick={() => open(entry)} aria-label={entryLabel(entry)}>
                <span className="ppl-date">{formatDay(entry.day, SHORT_DAY)}</span>
                {entry.kind === 'outreach' && entry.activities.length > 1
                  ? <ClientMark name={entry.activity.clientName} />
                  : <PodcastArt imageUrl={entry.activity.podcastImage} />}
                <span className="ppl-crop">
                  <strong>{entryName(entry)}</strong>
                  <small>{entry.activity.clientName} · {CALENDAR_KIND_LABELS[entry.kind]}{entry.activity.cancelled ? ' · Cancelled' : ''}</small>
                </span>
                <span className={`ppl-tiny ${CALENDAR_KIND_TINT[entry.kind]}`}>{CALENDAR_KIND_LABELS[entry.kind]}</span>
              </button>
            ))}
          </div>
        )
      ) : (
        <div className="ppl-box ppl-days">
          {WEEKDAYS.map((weekday) => <div key={weekday} className="ppl-dow">{weekday}</div>)}
          {days.map((day) => {
            const dayEntries = byDay.get(day) ?? []
            return (
              <div
                key={day}
                className="ppl-day"
                data-today={day === today || undefined}
                data-out={!day.startsWith(prefix) || undefined}
                aria-label={`${formatDay(day, DAY_LABEL)}${dayEntries.length ? `, ${dayEntries.length} scheduled` : ''}`}
              >
                <span aria-current={day === today ? 'date' : undefined}>{Number(day.slice(8))}</span>
                {dayEntries.slice(0, DAY_PREVIEW).map((entry) => (
                  <button
                    key={entry.id}
                    type="button"
                    className={`ppl-btn ${CALENDAR_KIND_TINT[entry.kind]}`}
                    data-cancelled={entry.activity.cancelled}
                    title={`${entryName(entry)} · ${entry.activity.clientName}`}
                    aria-label={entryLabel(entry)}
                    onClick={() => open(entry)}
                  >
                    <span className="ppl-crop">
                      {entry.kind === 'outreach' ? (singleClient ? entryName(entry) : entry.activity.clientName) : entry.activity.podcastName}
                    </span>
                  </button>
                ))}
                {dayEntries.length > DAY_PREVIEW && (
                  <button type="button" className="ppl-btn ppl-more" onClick={() => open(dayEntries[DAY_PREVIEW])}>
                    <span>+{dayEntries.length - DAY_PREVIEW} more</span>
                  </button>
                )}
              </div>
            )
          })}
        </div>
      )}

      <div className="ppl-legendrow" aria-hidden="true">
        {(['recording', 'release', 'outreach'] as ActivityKind[]).map((option) => (
          <span key={option} className={CALENDAR_KIND_TINT[option]}><i />{CALENDAR_KIND_LABELS[option]}</span>
        ))}
      </div>

      {undated.length > 0 && (
        <div className="ppl-undated">
          <b>{undated.length === 1 ? '1 placement has no date' : `${undated.length} placements have no date`}</b>
          Booked or later, but with no recording or release date, so they cannot appear on the calendar.
          {undated.map((placement) => (
            <button key={placement.itemId} type="button" className="ppl-btn" onClick={() => onOpenItem(placement.itemId)}>
              <span className="ppl-crop">{placement.podcastName} · {placement.clientName} · {placement.stage}</span>
            </button>
          ))}
        </div>
      )}

      {selectedEntry && (
        <PipelineEventPanel
          batch={selectedEntry.kind === 'outreach' && selectedEntry.activities.length > 1 ? selectedEntry : null}
          activity={selectedActivity}
          sameDay={sameDay}
          onSelect={(activity) => {
            const owner = (byDay.get(activity.day) ?? []).find((entry) => entry.activities.some((candidate) => candidate.id === activity.id))
            setSelected({ entryId: owner?.id ?? selectedEntry.id, activityId: activity.id })
          }}
          onOpenItem={(itemId) => { setSelected(null); onOpenItem(itemId) }}
          onClose={() => setSelected(null)}
        />
      )}
    </section>
  )
}
