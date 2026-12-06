// Client portal settings that no database field holds yet.
//
// Both blocks below are stubs. Nothing here is invented: every value is empty
// until someone fills it in, and the portal hides whatever is missing rather
// than showing a placeholder. The lasting home for both is the workspace (a
// team contact and typical timings per workspace, with a per-client contact
// on the client record), since each sub-agency has its own team and pace.

export interface PortalTeamContact {
  name: string
  email: string
  photoUrl?: string | null
  /** One line on what they handle for the client. */
  role?: string | null
  /** A scheduling link, e.g. Cal.com. The "Book a call" button needs it. */
  bookingUrl?: string | null
}

// TODO(Jonathan): the default contact every client sees.
export const GLOBAL_TEAM_CONTACT: PortalTeamContact | null = null

// TODO(Jonathan): per-client contacts, keyed by client id.
export const CLIENT_TEAM_CONTACTS: Record<string, PortalTeamContact> = {}

/** Keys for the typical time a show spends getting from one step to the next. */
export type PortalStageTimingKey =
  | 'shortlist_to_pitch'
  | 'pitch_to_sent'
  | 'sent_to_host_reply'
  | 'host_reply_to_booked'
  | 'booked_to_live'

// TODO(Jonathan): plain durations such as "2 to 3 weeks". A missing value
// hides its line.
export const STAGE_TIMING: Partial<Record<PortalStageTimingKey, string>> = {}

const usableContact = (contact: PortalTeamContact | null | undefined): PortalTeamContact | null =>
  contact && contact.name?.trim() && contact.email?.trim() ? contact : null

/** The client's own contact if one is set, otherwise the global one. */
export function resolveTeamContact(
  clientId: string | null | undefined,
  overrides: Record<string, PortalTeamContact> = CLIENT_TEAM_CONTACTS,
  fallback: PortalTeamContact | null = GLOBAL_TEAM_CONTACT,
): PortalTeamContact | null {
  return usableContact(clientId ? overrides[clientId] : null) ?? usableContact(fallback)
}

const TIMING_LABELS: Record<PortalStageTimingKey, string> = {
  shortlist_to_pitch: 'Shortlist to first pitch',
  pitch_to_sent: 'Pitch written to sent',
  sent_to_host_reply: 'Pitch sent to host reply',
  host_reply_to_booked: 'Host reply to booked',
  booked_to_live: 'Recording to live episode',
}

/**
 * The timing for the step after the current one, by the tracker's step index:
 * what the client is waiting on now.
 */
const TIMING_BY_STEP: Array<PortalStageTimingKey | null> = [
  'shortlist_to_pitch',
  'pitch_to_sent',
  'sent_to_host_reply',
  'host_reply_to_booked',
  'booked_to_live',
  null,
]

/** "Host reply to booked usually takes 2 to 3 weeks.", or null when unset. */
export function stageTimingLine(
  currentStepIndex: number,
  timing: Partial<Record<PortalStageTimingKey, string>> = STAGE_TIMING,
): string | null {
  const key = TIMING_BY_STEP[currentStepIndex] ?? null
  const value = key ? timing[key]?.trim() : null
  return key && value ? `${TIMING_LABELS[key]} usually takes ${value}.` : null
}

/*
 * The tech checklist in a booked show's prep kit. General recording advice,
 * the same for every show; edit it here. An empty list hides the section.
 */
export const RECORDING_TECH_CHECKLIST: string[] = [
  'Use a USB or XLR microphone if you have one, or wired earbuds with a mic',
  "Wear headphones so the host's voice does not echo back",
  'Find a quiet room with soft surfaces and close the door',
  'Use a wired connection or sit close to your router',
  'Turn off notifications on your computer and phone',
  'Join five minutes early to test sound with the host',
]

/*
 * The weekly digest switch is stored with the other email preferences, but
 * nothing sends a digest yet: it needs a scheduled sender and an n8n email
 * template. Keep this false until both exist, so the portal never offers an
 * email that will not arrive.
 */
export const PORTAL_WEEKLY_DIGEST_AVAILABLE = false

