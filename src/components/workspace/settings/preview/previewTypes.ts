export type PreviewSurface = 'dashboard' | 'onboarding' | 'email'
export type PreviewDevice = 'desktop' | 'mobile'

/** The brand as the draft has it, which is what the preview draws. */
export interface PreviewBrand {
  /** The agency name clients see. */
  name: string
  primary: string
  accent: string
  logoUrl: string | null
  initials: string
}

/** Where client pages and emails come from right now. Saved state, not draft. */
export interface PreviewDelivery {
  /** The hostname client links are on. */
  host: string
  customDomain: boolean
  /** The name client emails are signed with. */
  senderName: string
  /** The connected Gmail address, or null while the platform mailbox sends. */
  senderAddress: string | null
  /** Where a client's reply goes, or null when nobody has been named. */
  replyTo: string | null
}

/** Sample people and shows. None of them is a real client or a real podcast. */
export const SAMPLE_CLIENT = { first: 'Maya', full: 'Maya Chen', initials: 'MC' }
export const SAMPLE_SHOWS = [
  { title: 'The Founder Frequency', detail: 'Entrepreneurship · Weekly', tile: '#29205D' },
  { title: 'Beyond the Pitch', detail: 'Business · Every two weeks', tile: '#DE4B29' },
  { title: 'The Operator’s Playbook', detail: 'Leadership · Weekly', tile: '#E0A82E' },
]
