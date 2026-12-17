import {
  EXTEND_WITHIN_DAYS,
  daysUntilExpiry,
  intakeStatus,
  reminderSentAt,
  type IntakeStatus,
} from '@/lib/intakeStatus'
import type { OnboardingInstanceSummary, OnboardingTemplate } from '@/services/workspaceOnboarding'

/*
 * Helpers for the single-client intake view (/app/onboarding?client=…). The
 * workspace-wide queue shares the status and action rules below, so a row
 * and the client card never disagree about what an intake can do.
 */

export interface IntakeActionAvailability {
  /** The client link still accepts answers (not submitted, approved, expired or revoked). */
  live: boolean
  linkLive: boolean
  canExtend: boolean
  canRemind: boolean
  deliveryUnconfirmed: boolean
}

export function intakeActionAvailability(
  instance: OnboardingInstanceSummary,
  status: IntakeStatus,
  now: number,
  pendingEmail: boolean,
): IntakeActionAvailability {
  const live = !instance.archived_at && ['invited', 'in_progress', 'changes_requested'].includes(instance.status)
  const linkLive = live && status !== 'expired'
  const expiresIn = daysUntilExpiry(instance, now)
  const canExtend = (live && (status === 'expired' || (expiresIn !== null && expiresIn <= EXTEND_WITHIN_DAYS)))
    || (instance.status === 'expired' && !instance.archived_at)
  const deliveryUnconfirmed = pendingEmail || ['unknown', 'pending'].includes(instance.delivery?.status ?? '')
  const canRemind = !deliveryUnconfirmed && linkLive && (status === 'chasing' || status === 'in_progress')
  return { live, linkLive, canExtend, canRemind, deliveryUnconfirmed }
}

/** What needs the team first comes first; ties go to the newest intake. */
const CURRENT_RANK: Record<IntakeStatus, number> = { review: 0, chasing: 1, in_progress: 2, approved: 3, expired: 4 }

export function orderCurrentIntakes(instances: OnboardingInstanceSummary[], now: number): OnboardingInstanceSummary[] {
  return instances
    .filter((instance) => !instance.archived_at)
    .sort((a, b) => {
      const rank = CURRENT_RANK[intakeStatus(a, now)] - CURRENT_RANK[intakeStatus(b, now)]
      if (rank !== 0) return rank
      return Date.parse(b.created_at) - Date.parse(a.created_at)
    })
}

export function archivedIntakes(instances: OnboardingInstanceSummary[]): OnboardingInstanceSummary[] {
  return instances
    .filter((instance) => Boolean(instance.archived_at))
    .sort((a, b) => Date.parse(b.archived_at ?? '') - Date.parse(a.archived_at ?? ''))
}

/**
 * The section count of the version this intake is pinned to. Only the
 * intake's own definition (from its detail) or the template's published
 * definition at that same version can say; a newer version may differ.
 */
export function pinnedSectionCount(
  instance: OnboardingInstanceSummary,
  templates: OnboardingTemplate[],
  detailSectionCount: number | null,
): number | null {
  if (detailSectionCount !== null) return detailSectionCount
  const template = templates.find((candidate) => candidate.id === instance.template_id)
  if (!template?.published_definition || template.published_version !== instance.template_version) return null
  return template.published_definition.sections.length
}

/** Sections the client has finished. progress_section is the section they are on. */
export function completedSections(instance: OnboardingInstanceSummary, total: number | null): number {
  if (instance.submitted_at && ['submitted', 'approved'].includes(instance.status)) return total ?? 0
  if (!instance.started_at) return 0
  return total === null ? instance.progress_section : Math.min(instance.progress_section, total)
}

export interface IntakeEvent {
  key: string
  label: string
  at: number
  detail?: string
}

function at(value: string | null | undefined): number | null {
  if (!value) return null
  const parsed = Date.parse(value)
  return Number.isFinite(parsed) ? parsed : null
}

/**
 * Recorded events only, newest first. An event with no recorded date is
 * left out rather than guessed: an approved intake from before approved_at
 * was stored shows its badge but no approval line.
 */
export function intakeEvents(instance: OnboardingInstanceSummary, now: number): IntakeEvent[] {
  const events: IntakeEvent[] = []
  const push = (key: string, label: string, value: number | null, detail?: string) => {
    if (value !== null) events.push({ key, label, at: value, ...(detail ? { detail } : {}) })
  }
  push('invited', 'Intake sent', at(instance.invited_at), `${instance.template_name} v${instance.template_version}`)
  push('viewed', 'Link opened', at(instance.viewed_at))
  push('started', 'Form started', at(instance.started_at))
  push('reminder', 'Reminder sent', reminderSentAt(instance))
  if (instance.delivery && (instance.delivery.status === 'failed' || instance.delivery.status === 'skipped')) {
    push('delivery', instance.delivery.status === 'failed' ? 'Email failed to send' : 'Email not sent', at(instance.delivery.attempted_at))
  }
  push('changes', 'Changes requested', at(instance.changes_requested_at))
  push('submitted', 'Answers submitted', at(instance.submitted_at))
  push('approved', 'Intake approved', instance.status === 'approved' ? at(instance.approved_at) : null)
  push('revoked', 'Link revoked', at(instance.revoked_at))
  const expiry = at(instance.capability_expires_at)
  if (!instance.revoked_at && !['submitted', 'approved'].includes(instance.status) && expiry !== null && expiry <= now) {
    push('expired', 'Link expired', expiry)
  }
  push('archived', 'Archived', at(instance.archived_at))
  return events.sort((a, b) => b.at - a.at)
}

export function formatIntakeDate(value: number | string): string {
  const time = typeof value === 'number' ? value : Date.parse(value)
  if (!Number.isFinite(time)) return ''
  return new Date(time).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })
}

/** The editable follow-up text. It is never sent by the app as written. */
export function reminderDraft(
  instance: OnboardingInstanceSummary,
  done: number,
  total: number | null,
  agencyName: string,
): string {
  const firstName = instance.recipient_name.trim().split(/\s+/u)[0] || 'there'
  const progress = total !== null && done > 0
    ? ` You have completed ${done} of ${total} sections.`
    : ''
  return [
    `Hi ${firstName},`,
    '',
    `A quick reminder to finish your ${instance.template_name} form.${progress} Your answers are saved, so you can pick up where you left off using the private link from your invitation email.`,
    '',
    'Thank you,',
    agencyName.trim() || 'Our team',
  ].join('\n')
}
