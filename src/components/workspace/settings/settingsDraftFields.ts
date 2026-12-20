import { isHexColor, normalizeHexColor } from '@/lib/brandColor'
import { bookingLinkFromPaste } from '@/lib/schedulerEmbed'
import type { SettingsSectionId } from '@/components/workspace/settings/settingsSections'
import type { WorkspaceStaffView } from '@/services/workspaceStaff'

/** The text settings that wait for a review before they are saved. */
export type SettingsFieldKey = 'workspaceName' | 'agencyName' | 'primary' | 'accent' | 'replyTo' | 'bookingLink'
/** The same, plus the logo, which is a file and not text. */
export type SettingsChangeKey = SettingsFieldKey | 'logo'
export type SettingsValues = Record<SettingsFieldKey, string>

export const SETTINGS_FIELD_KEYS: SettingsFieldKey[] = ['workspaceName', 'agencyName', 'primary', 'accent', 'replyTo', 'bookingLink']

interface SettingsFieldInfo {
  label: string
  section: SettingsSectionId
  /** The control to return to when the value cannot be saved. */
  fieldId: string
  /** Who sees the value once it is saved, as the review says it. */
  audience: string
  kind: 'text' | 'color' | 'logo'
  /** What an empty value means, in the review. */
  emptyLabel: string
}

const CLIENTS = 'Your clients see this'
// Intake, shortlist, booking and episode emails are sent under the workspace
// name (clientNotify.ts and workspaceOnboarding.ts read workspaces.name), so
// it is not a name only the team sees.
const TEAM_AND_EMAILS = 'Your team sees this, and client emails are signed with it'

export const SETTINGS_FIELD_INFO: Record<SettingsChangeKey, SettingsFieldInfo> = {
  workspaceName: { label: 'Workspace name', section: 'general', fieldId: 'workspace-name', audience: TEAM_AND_EMAILS, kind: 'text', emptyLabel: 'No name' },
  agencyName: { label: 'Agency name', section: 'branding', fieldId: 'client-brand-name', audience: CLIENTS, kind: 'text', emptyLabel: 'No name' },
  logo: { label: 'Agency logo', section: 'branding', fieldId: 'workspace-logo-button', audience: CLIENTS, kind: 'logo', emptyLabel: 'No logo' },
  primary: { label: 'Primary color', section: 'branding', fieldId: 'client_brand_primary_color', audience: CLIENTS, kind: 'color', emptyLabel: 'No color' },
  accent: { label: 'Accent color', section: 'branding', fieldId: 'client_brand_accent_color', audience: CLIENTS, kind: 'color', emptyLabel: 'No color' },
  replyTo: { label: 'Reply-to email', section: 'email', fieldId: 'client-contact-email', audience: CLIENTS, kind: 'text', emptyLabel: 'Not set (replies go to the workspace owner)' },
  bookingLink: { label: 'Booking link', section: 'email', fieldId: 'workspace-booking-link', audience: CLIENTS, kind: 'text', emptyLabel: 'No booking link' },
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/u
const CONTROL_CHARACTERS = /[\p{Cc}\p{Cf}]/u
const trim = (value: string) => value.trim()
const hex = (value: string) => normalizeHexColor(value) ?? value.trim().toUpperCase()

/** The form each value is saved and compared in. */
export const normalizeSettingsField: Record<SettingsFieldKey, (value: string) => string> = {
  workspaceName: trim,
  agencyName: trim,
  primary: hex,
  accent: hex,
  replyTo: trim,
  // Copying "embed code" from a scheduler gives a block of script, not a
  // URL, so the link is taken out of whatever was pasted.
  bookingLink: (value) => bookingLinkFromPaste(value) ?? value.trim(),
}

const nameProblem = (value: string, empty: string) => {
  if (!value) return empty
  if (value.length > 120) return 'Use 120 characters or fewer.'
  return CONTROL_CHARACTERS.test(value) ? 'Remove the hidden or control characters.' : null
}

/** Why a normalized value cannot be saved, or null when it can. */
export const validateSettingsField: Record<SettingsFieldKey, (value: string) => string | null> = {
  workspaceName: (value) => nameProblem(value, 'Enter a workspace name.'),
  agencyName: (value) => nameProblem(value, 'Enter the name your clients see.'),
  primary: (value) => (isHexColor(value) ? null : 'Enter a six-digit hex color, like #2B4C7E.'),
  accent: (value) => (isHexColor(value) ? null : 'Enter a six-digit hex color, like #2B4C7E.'),
  replyTo: (value) => (!value || (value.length <= 254 && EMAIL_PATTERN.test(value))
    ? null
    : 'Enter a full email address, like hello@youragency.com.'),
  bookingLink: (value) => {
    if (!value) return null
    if (!bookingLinkFromPaste(value)) return 'No booking link found in that. Paste the scheduler address, or the embed code it gives you.'
    return value.length > 500 ? 'That link is too long. Use the short address your scheduler gives you.' : null
  },
}

/** What the server holds, in the shape the draft edits. */
export function savedSettingsValues(workspace: WorkspaceStaffView['workspace'] | undefined): SettingsValues {
  return {
    workspaceName: workspace?.name ?? '',
    agencyName: workspace?.client_brand_name ?? '',
    primary: workspace?.client_brand_primary_color ?? '',
    accent: workspace?.client_brand_accent_color ?? '',
    replyTo: workspace?.client_contact_email ?? '',
    bookingLink: workspace?.booking_embed_url ?? '',
  }
}

/** A newer save elsewhere, which the server refuses to overwrite. */
export function isSettingsConflict(error: unknown): boolean {
  const { status, code } = (error ?? {}) as { status?: unknown; code?: unknown }
  return status === 409 || (typeof code === 'string' && code.endsWith('_STATE_CHANGED'))
}
