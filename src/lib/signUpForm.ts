export type SignUpField = 'fullName' | 'workspaceName' | 'email'

export interface SignUpInput {
  fullName: string
  workspaceName: string
  email: string
}

export interface SignUpProblem {
  field: SignUpField
  message: string
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/u

/** What is wrong with one field, or null. Used on blur and on submit. */
export function fieldProblem(field: SignUpField, value: string): string | null {
  const trimmed = value.trim()
  if (field === 'fullName') return trimmed ? null : 'Add your name.'
  if (field === 'workspaceName') {
    return trimmed ? null : 'Add a name for your workspace, such as your agency name.'
  }
  return EMAIL_PATTERN.test(trimmed) ? null : 'Add a valid email address.'
}

/**
 * The first thing wrong with the form, and which field it belongs to, so the
 * page can mark and focus it. The password is set later, from the emailed
 * link, on the same form an invited owner uses.
 */
export function signUpProblem(input: SignUpInput): SignUpProblem | null {
  // The order the fields appear in, so the first problem is the highest one.
  for (const field of ['email', 'fullName', 'workspaceName'] as const) {
    const message = fieldProblem(field, input[field])
    if (message) return { field, message }
  }
  return null
}

export interface InboxLink {
  label: string
  href: string
}

const GMAIL: InboxLink = { label: 'Open Gmail', href: 'https://mail.google.com/mail/u/0/#inbox' }
const OUTLOOK: InboxLink = { label: 'Open Outlook', href: 'https://outlook.office.com/mail/' }
const OUTLOOK_PERSONAL: InboxLink = { label: 'Open Outlook', href: 'https://outlook.live.com/mail/' }
const YAHOO: InboxLink = { label: 'Open Yahoo Mail', href: 'https://mail.yahoo.com/' }

/**
 * Buttons that open the inbox the link went to. A personal provider is known
 * from the domain; a work domain could be on Google Workspace or Microsoft
 * 365, so it gets both. iCloud has no web inbox worth sending anyone to.
 */
export function inboxLinks(email: string): InboxLink[] {
  const domain = email.trim().toLowerCase().split('@')[1] ?? ''
  if (!domain) return []
  if (domain === 'gmail.com' || domain === 'googlemail.com') return [GMAIL]
  if (/^(outlook|hotmail|live|msn)\./u.test(domain)) return [OUTLOOK_PERSONAL]
  if (/^(yahoo|ymail)\./u.test(domain)) return [YAHOO]
  if (/^(icloud|me|mac)\.com$/u.test(domain)) return []
  return [GMAIL, OUTLOOK]
}
