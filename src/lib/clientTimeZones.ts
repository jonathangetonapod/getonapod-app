export interface TimeZoneOption {
  value: string
  label: string
}

/** The zones most clients are in, under the names people use for them. */
export const COMMON_TIME_ZONES: TimeZoneOption[] = [
  { value: 'America/New_York', label: 'Eastern (New York, Toronto)' },
  { value: 'America/Chicago', label: 'Central (Chicago, Dallas)' },
  { value: 'America/Denver', label: 'Mountain (Denver, Calgary)' },
  { value: 'America/Phoenix', label: 'Arizona (Phoenix)' },
  { value: 'America/Los_Angeles', label: 'Pacific (Los Angeles, Vancouver)' },
  { value: 'America/Anchorage', label: 'Alaska (Anchorage)' },
  { value: 'Pacific/Honolulu', label: 'Hawaii (Honolulu)' },
  { value: 'Europe/London', label: 'United Kingdom (London)' },
  { value: 'Europe/Paris', label: 'Central Europe (Paris, Berlin)' },
  { value: 'Australia/Sydney', label: 'Sydney' },
]

const placeName = (zone: string) => zone.replace(/_/gu, ' ')

/** Every other zone the browser knows, always including the saved one. */
export function otherTimeZones(saved: string | null | undefined): TimeZoneOption[] {
  const intl = Intl as typeof Intl & { supportedValuesOf?: (key: 'timeZone') => string[] }
  const known = intl.supportedValuesOf?.('timeZone') ?? []
  const common = new Set(COMMON_TIME_ZONES.map((zone) => zone.value))
  return Array.from(new Set(saved ? [...known, saved] : known))
    .filter((zone) => !common.has(zone))
    .sort()
    .map((zone) => ({ value: zone, label: placeName(zone) }))
}

export function timeZoneLabel(zone: string): string {
  return COMMON_TIME_ZONES.find((option) => option.value === zone)?.label ?? placeName(zone)
}

/** What the clock says there, e.g. "2:15 PM PST". Null for a zone this browser lacks. */
export function currentTimeIn(zone: string, now = new Date()): string | null {
  try {
    return new Intl.DateTimeFormat('en-US', { timeZone: zone, hour: 'numeric', minute: '2-digit', timeZoneName: 'short' }).format(now)
  } catch {
    return null
  }
}
