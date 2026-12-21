import {
  Building2,
  CircleUserRound,
  CreditCard,
  Globe,
  Mail,
  Palette,
  Plug,
  Sparkles,
  UsersRound,
  type LucideIcon,
} from 'lucide-react'
import { AI_MODEL_STEPS, aiModelFieldId } from '@/lib/aiModelSteps'

export type SettingsSectionId =
  | 'general' | 'team' | 'billing'
  | 'branding' | 'email' | 'domain'
  | 'integrations' | 'ai'
  | 'profile'

export interface SettingsSectionInfo {
  id: SettingsSectionId
  label: string
  group: string
  icon: LucideIcon
  description: string
}

/** Every section, in the order the menu lists them. */
export const SETTINGS_SECTIONS: SettingsSectionInfo[] = [
  { id: 'general', label: 'General', group: 'Workspace', icon: Building2, description: 'How your team identifies this workspace.' },
  { id: 'team', label: 'Team & access', group: 'Workspace', icon: UsersRound, description: 'Who can sign in and what they can manage.' },
  { id: 'billing', label: 'Billing', group: 'Workspace', icon: CreditCard, description: 'Your plan, with the way to invoices and payment details.' },
  { id: 'branding', label: 'Client branding', group: 'Client experience', icon: Palette, description: 'How your agency looks on client dashboards, onboarding and emails.' },
  { id: 'email', label: 'Email & booking', group: 'Client experience', icon: Mail, description: 'Where client emails come from, where replies land, and how prospects book a call.' },
  { id: 'domain', label: 'Custom domain', group: 'Client experience', icon: Globe, description: 'The address clients use for their portal, intake and dashboards.' },
  { id: 'integrations', label: 'Integrations', group: 'Connections', icon: Plug, description: 'Your outreach platform and the other services this workspace runs on.' },
  { id: 'ai', label: 'AI models', group: 'Connections', icon: Sparkles, description: 'Your AI provider, a default model, and the steps that use a different one.' },
  { id: 'profile', label: 'My profile', group: 'Personal', icon: CircleUserRound, description: 'Only you see these. They do not change the workspace.' },
]

export const SETTINGS_SECTION_BY_ID = Object.fromEntries(
  SETTINGS_SECTIONS.map((section) => [section.id, section]),
) as Record<SettingsSectionId, SettingsSectionInfo>

export interface SettingsSectionGroup {
  label: string
  sections: SettingsSectionInfo[]
}

/** The menu's groups, holding only the sections this viewer may open. */
export function settingsGroups(available: SettingsSectionId[]): SettingsSectionGroup[] {
  const groups: SettingsSectionGroup[] = []
  for (const section of SETTINGS_SECTIONS) {
    if (!available.includes(section.id)) continue
    const group = groups.find((candidate) => candidate.label === section.group)
    if (group) group.sections.push(section)
    else groups.push({ label: section.group, sections: [section] })
  }
  return groups
}

/*
 * Other pages link to a setting by the id of its field or of the section it
 * used to sit in (/settings#client-contact-email). Each one lands on the
 * section that holds it now, and the field gets the cursor.
 */
export const SETTINGS_HASH_SECTIONS: Record<string, SettingsSectionId> = {
  'your-profile': 'profile',
  'sidebar-navigation': 'profile',
  'member-avatar': 'profile',
  'workspace-general': 'general',
  'workspace-name': 'general',
  'danger-zone': 'general',
  'client-branding': 'branding',
  'client-brand-name': 'branding',
  'workspace-logo': 'branding',
  client_brand_primary_color: 'branding',
  client_brand_accent_color: 'branding',
  'client-contact-email': 'email',
  'workspace-booking-link': 'email',
  'client-email-sender': 'email',
  'own-domain': 'domain',
  'own-domain-hostname': 'domain',
  integrations: 'integrations',
  'sending-platform': 'integrations',
  'ai-keys': 'ai',
  'ai-model-default': 'ai',
  ...Object.fromEntries(AI_MODEL_STEPS.map((step) => [aiModelFieldId(step.id), 'ai' as const])),
  'workspace-access': 'team',
  billing: 'billing',
}

export interface SettingsSearchEntry {
  label: string
  section: SettingsSectionId
  /** The element to bring into view and focus, when the entry is one field. */
  fieldId?: string
  /** Other words people look for it by. Never a saved value. */
  keywords: string
}

/**
 * What settings search can find: sections, then the fields inside them. Only
 * names and synonyms are indexed. No saved value is, so a key, an address or
 * a domain can never surface in a result.
 */
export const SETTINGS_SEARCH_ENTRIES: SettingsSearchEntry[] = [
  { label: 'Workspace name', section: 'general', fieldId: 'workspace-name', keywords: 'internal name rename' },
  { label: 'Close workspace', section: 'general', fieldId: 'danger-zone', keywords: 'delete danger zone remove' },
  { label: 'Invite a teammate', section: 'team', keywords: 'members users add invitation temporary password' },
  { label: 'Roles and permissions', section: 'team', keywords: 'owner admin member access transfer ownership suspend' },
  { label: 'Plan and invoices', section: 'billing', keywords: 'subscription payment card stripe receipts' },
  { label: 'Agency logo', section: 'branding', fieldId: 'workspace-logo', keywords: 'image upload picture mark' },
  { label: 'Agency name', section: 'branding', fieldId: 'client-brand-name', keywords: 'display name brand shown to clients' },
  { label: 'Primary color', section: 'branding', fieldId: 'client_brand_primary_color', keywords: 'colour hex header theme' },
  { label: 'Accent color', section: 'branding', fieldId: 'client_brand_accent_color', keywords: 'colour hex buttons highlights theme' },
  { label: 'Color presets and contrast', section: 'branding', keywords: 'palette colour accessibility readable' },
  { label: 'Client preview', section: 'branding', keywords: 'dashboard onboarding email mobile desktop portal' },
  { label: 'Client email sender', section: 'email', fieldId: 'client-email-sender', keywords: 'gmail google from address mailbox connect send test smtp outgoing mail server password siteground zoho cpanel' },
  { label: 'Reply-to email', section: 'email', fieldId: 'client-contact-email', keywords: 'replies contact address inbox' },
  { label: 'Booking link', section: 'email', fieldId: 'workspace-booking-link', keywords: 'calendar cal.com calendly scheduling embed appointment' },
  { label: 'Custom domain', section: 'domain', fieldId: 'own-domain', keywords: 'dns cname subdomain web address white label record verify' },
  { label: 'Sending platform', section: 'integrations', fieldId: 'sending-platform', keywords: 'instantly email bison reachinbox outreach api key sync sending accounts' },
  { label: 'Link campaigns to clients', section: 'integrations', keywords: 'unlinked unassigned campaigns assign' },
  { label: 'AI provider and API key', section: 'ai', fieldId: 'ai-keys', keywords: 'claude anthropic openai openrouter key test replace' },
  { label: 'Default AI model', section: 'ai', fieldId: 'ai-model-default', keywords: 'model sonnet opus haiku gpt' },
  ...AI_MODEL_STEPS.map((step): SettingsSearchEntry => ({
    label: step.label,
    section: 'ai',
    fieldId: aiModelFieldId(step.id),
    keywords: `ai model step override ${step.description}`,
  })),
  { label: 'Profile picture', section: 'profile', fieldId: 'member-avatar', keywords: 'avatar photo' },
  { label: 'Sidebar order', section: 'profile', fieldId: 'sidebar-navigation', keywords: 'reorder navigation menu' },
]
