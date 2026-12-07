import { supabase } from '@/lib/supabase'
import { toFunctionError } from '@/lib/functionErrors'
import {
  MEMBER_AVATAR_MAX_BYTES,
  MEMBER_AVATAR_MIME_TYPES,
  WORKSPACE_LOGO_MAX_BYTES,
  WORKSPACE_LOGO_MIME_TYPES,
} from '@/lib/workspaceLogo'

export type WorkspaceStaffRole = 'owner' | 'admin' | 'member'
export type WorkspaceStaffStatus = 'provisioning' | 'invited' | 'active' | 'suspended' | 'revoked'
export type WorkspaceStaffSetupMethod = 'platform_bootstrap' | 'email_invite' | 'admin_temporary_password'
export type WorkspaceStaffAction =
  | 'retry_invite'
  | 'retry_password'
  | 'reset_password'
  | 'update_role'
  | 'transfer_owner'
  | 'suspend'
  | 'reactivate'
  | 'revoke'

export interface WorkspaceStaffMember {
  id: string
  email: string
  full_name: string | null
  role: WorkspaceStaffRole
  status: WorkspaceStaffStatus
  setup_method: WorkspaceStaffSetupMethod
  invited_at: string
  invite_expires_at: string | null
  accepted_at: string | null
  suspended_at: string | null
  pending_review: boolean
  allowed_actions: WorkspaceStaffAction[]
  /** Their own picture. Absent from older responses. */
  avatar_path?: string | null
  avatar_updated_at?: string | null
}

export interface WorkspaceStaffCapabilities {
  read_only: boolean
  invite_roles: Array<Exclude<WorkspaceStaffRole, 'owner'>>
  can_generate_password: boolean
  can_manage_branding: boolean
  can_manage_client_branding: boolean
  can_manage_workspace_name: boolean
  can_update_roles: boolean
  can_transfer_owner: boolean
}

export interface WorkspaceStaffView {
  workspace: {
    id: string
    name: string
    updated_at: string | null
    status: 'active'
    /** The platform workspace: settings apply, staff is managed elsewhere. */
    is_default: boolean
    logo_path: string | null
    logo_updated_at: string | null
    client_brand_name: string
    client_brand_primary_color: string
    client_brand_accent_color: string
    client_brand_updated_at: string | null
    /** Reply-to on client emails; null until the agency sets one. */
    client_contact_email: string | null
    /** Scheduler prospects are offered when a dashboard sets no CTA. */
    booking_embed_url: string | null
  }
  capabilities: WorkspaceStaffCapabilities
  members: WorkspaceStaffMember[]
}

export interface WorkspaceStaffInviteInput {
  email: string
  full_name?: string
  role: Exclude<WorkspaceStaffRole, 'owner'>
}

export interface WorkspaceStaffTemporaryCredential {
  member: WorkspaceStaffMember
  email: string
  temporary_password: string
}

export interface WorkspaceBranding {
  id: string
  logo_path: string | null
  logo_updated_at: string | null
}

export interface WorkspaceClientBranding {
  id: string
  client_brand_name: string
  client_brand_primary_color: string
  client_brand_accent_color: string
  client_brand_updated_at: string
  client_contact_email: string | null
}

export interface WorkspaceClientBrandingInput {
  client_brand_name: string
  client_brand_primary_color: string
  client_brand_accent_color: string
  /** Empty clears it. */
  client_contact_email?: string
  expected_brand_updated_at: string
}

export interface WorkspaceName {
  id: string
  name: string
  updated_at: string
}

export interface WorkspaceNameInput {
  name: string
  expected_updated_at: string
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const ROLES: WorkspaceStaffRole[] = ['owner', 'admin', 'member']
const STATUSES: WorkspaceStaffStatus[] = ['provisioning', 'invited', 'active', 'suspended', 'revoked']
const SETUP_METHODS: WorkspaceStaffSetupMethod[] = ['platform_bootstrap', 'email_invite', 'admin_temporary_password']
const ACTIONS: WorkspaceStaffAction[] = [
  'retry_invite',
  'retry_password',
  'reset_password',
  'update_role',
  'transfer_owner',
  'suspend',
  'reactivate',
  'revoke',
]
const LOGO_OBJECT_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.(png|jpg|webp)$/
const MUTATION_ACTIONS: Array<Exclude<WorkspaceStaffAction, 'update_role' | 'retry_password' | 'reset_password'>> = [
  'retry_invite',
  'transfer_owner',
  'suspend',
  'reactivate',
  'revoke',
]

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

function canonicalUuid(value: string, label: string): string {
  const result = value.trim().toLowerCase()
  if (!UUID_PATTERN.test(result)) throw new Error(`${label} is invalid.`)
  return result
}

function normalizedEmail(value: string): string {
  const email = value.trim().toLowerCase()
  if (!EMAIL_PATTERN.test(email) || email.length > 254) {
    throw new Error('Enter a valid email address.')
  }
  return email
}

function isoTimestamp(value: unknown, nullable: true): string | null
function isoTimestamp(value: unknown, nullable?: false): string
function isoTimestamp(value: unknown, nullable = false): string | null {
  if (nullable && value === null) return null
  if (typeof value !== 'string' || !value || !Number.isFinite(Date.parse(value))) {
    throw new Error('The workspace staff response was invalid.')
  }
  return value
}

function parseMember(value: unknown): WorkspaceStaffMember {
  if (!isRecord(value)) throw new Error('The workspace staff response was invalid.')
  const id = typeof value.id === 'string' ? canonicalUuid(value.id, 'Staff membership ID') : ''
  const email = typeof value.email === 'string' ? value.email.trim().toLowerCase() : ''
  const fullNameValue = value.full_name
  let fullName: string | null | undefined
  if (fullNameValue === null) fullName = null
  else if (typeof fullNameValue === 'string') fullName = fullNameValue
  else fullName = undefined
  const role = value.role as WorkspaceStaffRole
  const status = value.status as WorkspaceStaffStatus
  const setupMethod = (value.setup_method ?? 'email_invite') as WorkspaceStaffSetupMethod
  const allowedActions = Array.isArray(value.allowed_actions)
    ? value.allowed_actions as WorkspaceStaffAction[]
    : null

  if (
    !id
    || !EMAIL_PATTERN.test(email)
    || email.length > 254
    || fullName === undefined
    || (typeof fullName === 'string' && (fullName.trim().length === 0 || fullName.length > 120))
    || !ROLES.includes(role)
    || !STATUSES.includes(status)
    || !SETUP_METHODS.includes(setupMethod)
    || typeof value.pending_review !== 'boolean'
    || !allowedActions
    || allowedActions.some((action) => !ACTIONS.includes(action))
    || new Set(allowedActions).size !== allowedActions.length
    || (value.pending_review && allowedActions.length > 0)
  ) {
    throw new Error('The workspace staff response was invalid.')
  }

  const actionsMatchState = (
    (role !== 'owner' || allowedActions.every((action) => action === 'reset_password'))
    && (!allowedActions.includes('retry_invite') || (
      status === 'provisioning' && setupMethod === 'email_invite'
    ))
    && (!allowedActions.includes('retry_password') || (
      status === 'provisioning' && setupMethod === 'admin_temporary_password'
    ))
    && (!allowedActions.includes('reset_password') || (
      status === 'active'
      || (status === 'invited' && setupMethod === 'admin_temporary_password')
    ))
    && (!allowedActions.includes('update_role') || status === 'active' || status === 'suspended')
    && (!allowedActions.includes('transfer_owner') || status === 'active')
    && (!allowedActions.includes('suspend') || status === 'active')
    && (!allowedActions.includes('reactivate') || status === 'suspended')
    && (!allowedActions.includes('revoke') || status !== 'revoked')
  )
  if (!actionsMatchState) throw new Error('The workspace staff response was invalid.')

  return {
    id,
    email,
    full_name: fullName,
    role,
    status,
    setup_method: setupMethod,
    invited_at: isoTimestamp(value.invited_at),
    invite_expires_at: isoTimestamp(value.invite_expires_at, true),
    accepted_at: isoTimestamp(value.accepted_at, true),
    suspended_at: isoTimestamp(value.suspended_at, true),
    pending_review: value.pending_review,
    allowed_actions: allowedActions,
    ...(typeof value.avatar_path === 'string' && typeof value.avatar_updated_at === 'string'
      ? { avatar_path: value.avatar_path, avatar_updated_at: value.avatar_updated_at }
      : {}),
  }
}

function parseCapabilities(value: unknown): WorkspaceStaffCapabilities {
  if (!isRecord(value)) throw new Error('The workspace staff response was invalid.')
  const inviteRoles = Array.isArray(value.invite_roles)
    ? value.invite_roles as Array<'admin' | 'member'>
    : null
  const canGeneratePassword = value.can_generate_password ?? false
  const canManageBranding = value.can_manage_branding ?? false
  const canManageClientBranding = value.can_manage_client_branding ?? false
  const canManageWorkspaceName = value.can_manage_workspace_name ?? false
  if (
    typeof value.read_only !== 'boolean'
    || !inviteRoles
    || inviteRoles.some((role) => role !== 'admin' && role !== 'member')
    || new Set(inviteRoles).size !== inviteRoles.length
    || typeof canGeneratePassword !== 'boolean'
    || typeof canManageBranding !== 'boolean'
    || typeof canManageClientBranding !== 'boolean'
    || typeof canManageWorkspaceName !== 'boolean'
    || typeof value.can_update_roles !== 'boolean'
    || typeof value.can_transfer_owner !== 'boolean'
    || (value.read_only && (
      inviteRoles.length > 0
      || canGeneratePassword
      || canManageBranding
      || canManageClientBranding
      || canManageWorkspaceName
      || value.can_update_roles
      || value.can_transfer_owner
    ))
  ) {
    throw new Error('The workspace staff response was invalid.')
  }
  return {
    read_only: value.read_only,
    invite_roles: inviteRoles,
    can_generate_password: canGeneratePassword,
    can_manage_branding: canManageBranding,
    can_manage_client_branding: canManageClientBranding,
    can_manage_workspace_name: canManageWorkspaceName,
    can_update_roles: value.can_update_roles,
    can_transfer_owner: value.can_transfer_owner,
  }
}

function parseLogoPath(value: unknown, workspaceId: string): string | null {
  if (value === null || value === undefined) return null
  if (typeof value !== 'string' || value.length > 96) {
    throw new Error('The workspace branding response was invalid.')
  }
  const [pathWorkspaceId, objectName, ...extra] = value.split('/')
  if (
    extra.length > 0
    || pathWorkspaceId !== workspaceId
    || !LOGO_OBJECT_PATTERN.test(objectName || '')
  ) {
    throw new Error('The workspace branding response was invalid.')
  }
  return value
}

function parseBranding(
  value: unknown,
  expectedWorkspaceId: string,
): WorkspaceBranding {
  if (!isRecord(value)) throw new Error('The workspace branding response was invalid.')
  const workspaceId = typeof value.id === 'string'
    ? canonicalUuid(value.id, 'Workspace ID')
    : ''
  const logoPath = parseLogoPath(value.logo_path, workspaceId)
  const logoUpdatedAt = isoTimestamp(value.logo_updated_at ?? null, true)
  if (
    workspaceId !== expectedWorkspaceId
    || (logoPath === null) !== (logoUpdatedAt === null)
  ) {
    throw new Error('The workspace branding response was invalid.')
  }
  return {
    id: workspaceId,
    logo_path: logoPath,
    logo_updated_at: logoUpdatedAt,
  }
}

function parseClientBrandName(value: unknown, fallback: string): string {
  if (value === undefined || value === null) return fallback
  if (
    typeof value !== 'string'
    || value !== value.trim()
    || !value
    || value.length > 120
    || /[\p{Cc}\p{Cf}]/u.test(value)
  ) {
    throw new Error('The workspace client branding response was invalid.')
  }
  return value
}

function parseClientBrandColor(value: unknown, fallback: string): string {
  if (value === undefined || value === null) return fallback
  if (typeof value !== 'string' || !/^#[0-9A-F]{6}$/u.test(value)) {
    throw new Error('The workspace client branding response was invalid.')
  }
  return value
}

function parseView(value: unknown, expectedWorkspaceId: string): WorkspaceStaffView {
  if (!isRecord(value) || !isRecord(value.workspace) || !Array.isArray(value.members)) {
    throw new Error('The workspace staff response was invalid.')
  }
  const workspaceId = typeof value.workspace.id === 'string'
    ? canonicalUuid(value.workspace.id, 'Workspace ID')
    : ''
  if (
    workspaceId !== expectedWorkspaceId
    || typeof value.workspace.name !== 'string'
    || !value.workspace.name.trim()
    || value.workspace.name.length > 120
    || value.workspace.status !== 'active'
  ) {
    throw new Error('The workspace staff response was invalid.')
  }

  const members = value.members.map(parseMember)
  if (new Set(members.map((member) => member.id)).size !== members.length) {
    throw new Error('The workspace staff response was invalid.')
  }
  // Exactly one live owner is a private-workspace invariant that the database
  // deliberately does not apply to the default workspace. The edge function's
  // validator already carves it out; this one did not, so a platform workspace
  // with two owners would have failed the settings page it exists to serve.
  const isDefaultWorkspace = value.workspace?.is_default === true
  const liveOwners = members.filter((member) => member.role === 'owner' && member.status !== 'revoked')
  if (!isDefaultWorkspace && liveOwners.length !== 1) {
    throw new Error('The workspace staff response was invalid.')
  }

  const capabilities = parseCapabilities(value.capabilities)
  const branding = parseBranding({
    id: workspaceId,
    logo_path: value.workspace.logo_path ?? null,
    logo_updated_at: value.workspace.logo_updated_at ?? null,
  }, workspaceId)
  if (capabilities.read_only && members.some((member) => member.allowed_actions.length > 0)) {
    throw new Error('The workspace staff response was invalid.')
  }
  const clientBrandName = parseClientBrandName(
    value.workspace.client_brand_name,
    value.workspace.name,
  )
  const clientBrandPrimaryColor = parseClientBrandColor(
    value.workspace.client_brand_primary_color,
    '#0D1B2A',
  )
  const clientBrandAccentColor = parseClientBrandColor(
    value.workspace.client_brand_accent_color,
    '#C7794F',
  )
  const clientBrandUpdatedAt = isoTimestamp(
    value.workspace.client_brand_updated_at ?? null,
    true,
  )
  const workspaceUpdatedAt = isoTimestamp(value.workspace.updated_at ?? null, true)
  if (capabilities.can_manage_client_branding && !clientBrandUpdatedAt) {
    throw new Error('The workspace client branding response was invalid.')
  }
  if (capabilities.can_manage_workspace_name && !workspaceUpdatedAt) {
    throw new Error('The workspace name response was invalid.')
  }
  return {
    workspace: {
      id: workspaceId,
      name: value.workspace.name,
      updated_at: workspaceUpdatedAt,
      status: 'active',
      is_default: value.workspace.is_default === true,
      logo_path: branding.logo_path,
      logo_updated_at: branding.logo_updated_at,
      client_brand_name: clientBrandName,
      client_brand_primary_color: clientBrandPrimaryColor,
      client_brand_accent_color: clientBrandAccentColor,
      client_brand_updated_at: clientBrandUpdatedAt,
      client_contact_email: typeof value.workspace.client_contact_email === 'string' && value.workspace.client_contact_email.includes('@')
        ? value.workspace.client_contact_email
        : null,
      booking_embed_url: typeof value.workspace.booking_embed_url === 'string'
        && value.workspace.booking_embed_url.startsWith('https://')
        ? value.workspace.booking_embed_url
        : null,
    },
    capabilities,
    members,
  }
}

async function invoke(body: Record<string, unknown>, fallback: string): Promise<unknown> {
  const { data, error } = await supabase.functions.invoke('manage-workspace-staff', { body })
  if (error) throw await toFunctionError(error, fallback)
  return data
}

export async function listWorkspaceStaff(workspaceId: string): Promise<WorkspaceStaffView> {
  const canonicalWorkspaceId = canonicalUuid(workspaceId, 'Workspace ID')
  const data = await invoke(
    { action: 'list', workspace_id: canonicalWorkspaceId },
    'Workspace users could not be loaded.',
  )
  return parseView(data, canonicalWorkspaceId)
}

function parseBrandingMutation(
  value: unknown,
  expectedWorkspaceId: string,
): WorkspaceBranding {
  if (!isRecord(value) || value.success !== true) {
    throw new Error('The workspace branding response was invalid.')
  }
  return parseBranding(value.workspace, expectedWorkspaceId)
}

function parseClientBrandingMutation(
  value: unknown,
  expectedWorkspaceId: string,
): WorkspaceClientBranding {
  if (!isRecord(value) || value.success !== true || !isRecord(value.workspace)) {
    throw new Error('The workspace client branding response was invalid.')
  }
  const workspaceId = typeof value.workspace.id === 'string'
    ? canonicalUuid(value.workspace.id, 'Workspace ID')
    : ''
  if (
    workspaceId !== expectedWorkspaceId
    || typeof value.workspace.client_brand_name !== 'string'
    || typeof value.workspace.client_brand_primary_color !== 'string'
    || typeof value.workspace.client_brand_accent_color !== 'string'
  ) {
    throw new Error('The workspace client branding response was invalid.')
  }
  return {
    id: workspaceId,
    client_brand_name: parseClientBrandName(value.workspace.client_brand_name, ''),
    client_brand_primary_color: parseClientBrandColor(value.workspace.client_brand_primary_color, ''),
    client_brand_accent_color: parseClientBrandColor(value.workspace.client_brand_accent_color, ''),
    client_contact_email: typeof value.workspace.client_contact_email === 'string' && value.workspace.client_contact_email.includes('@')
      ? value.workspace.client_contact_email
      : null,
    client_brand_updated_at: isoTimestamp(value.workspace.client_brand_updated_at),
  }
}

function parseWorkspaceNameMutation(
  value: unknown,
  expectedWorkspaceId: string,
): WorkspaceName {
  if (!isRecord(value) || value.success !== true || !isRecord(value.workspace)) {
    throw new Error('The workspace name response was invalid.')
  }
  const workspaceId = typeof value.workspace.id === 'string'
    ? canonicalUuid(value.workspace.id, 'Workspace ID')
    : ''
  const name = value.workspace.name
  if (
    workspaceId !== expectedWorkspaceId
    || typeof name !== 'string'
    || name !== name.trim()
    || !name
    || name.length > 120
    || /[\p{Cc}\p{Cf}]/u.test(name)
  ) {
    throw new Error('The workspace name response was invalid.')
  }
  return {
    id: workspaceId,
    name,
    updated_at: isoTimestamp(value.workspace.updated_at),
  }
}

export async function updateWorkspaceName(
  workspaceId: string,
  input: WorkspaceNameInput,
): Promise<WorkspaceName> {
  const canonicalWorkspaceId = canonicalUuid(workspaceId, 'Workspace ID')
  const name = input.name.trim()
  if (!name || name.length > 120 || /[\p{Cc}\p{Cf}]/u.test(name)) {
    throw new Error('Workspace name must be between 1 and 120 characters.')
  }
  if (!Number.isFinite(Date.parse(input.expected_updated_at))) {
    throw new Error('Workspace settings changed. Refresh before saving.')
  }
  const data = await invoke({
    action: 'update_workspace_name',
    workspace_id: canonicalWorkspaceId,
    expected_updated_at: input.expected_updated_at,
    workspace_name: name,
  }, 'Workspace name could not be updated.')
  return parseWorkspaceNameMutation(data, canonicalWorkspaceId)
}

/**
 * The scheduler prospects are offered when a dashboard sets no call-to-action
 * of its own. Pass null to clear it.
 */
export async function updateWorkspaceBookingLink(
  workspaceId: string,
  bookingEmbedUrl: string | null,
): Promise<void> {
  const canonicalWorkspaceId = canonicalUuid(workspaceId, 'Workspace ID')
  const trimmed = bookingEmbedUrl?.trim() || null
  if (trimmed !== null && !/^https:\/\/\S+$/u.test(trimmed)) {
    throw new Error('The booking link must be a full https address.')
  }
  if (trimmed !== null && trimmed.length > 500) {
    throw new Error('The booking link is too long.')
  }
  await invoke({
    action: 'update_booking_link',
    workspace_id: canonicalWorkspaceId,
    booking_embed_url: trimmed,
  }, 'The booking link could not be saved.')
}

export async function updateWorkspaceClientBranding(
  workspaceId: string,
  input: WorkspaceClientBrandingInput,
): Promise<WorkspaceClientBranding> {
  const canonicalWorkspaceId = canonicalUuid(workspaceId, 'Workspace ID')
  const clientBrandName = input.client_brand_name.trim()
  if (
    !clientBrandName
    || clientBrandName.length > 120
    || /[\p{Cc}\p{Cf}]/u.test(clientBrandName)
  ) {
    throw new Error('Agency name must be between 1 and 120 characters.')
  }
  const primaryColor = input.client_brand_primary_color.trim().toUpperCase()
  const accentColor = input.client_brand_accent_color.trim().toUpperCase()
  if (!/^#[0-9A-F]{6}$/u.test(primaryColor) || !/^#[0-9A-F]{6}$/u.test(accentColor)) {
    throw new Error('Brand colors must use six-digit hexadecimal values.')
  }
  if (!Number.isFinite(Date.parse(input.expected_brand_updated_at))) {
    throw new Error('Workspace branding changed. Refresh before saving.')
  }
  const contactEmail = (input.client_contact_email ?? '').trim()
  if (contactEmail && (contactEmail.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/u.test(contactEmail))) {
    throw new Error('Enter a valid contact email, or leave it empty.')
  }
  const data = await invoke({
    action: 'update_brand',
    workspace_id: canonicalWorkspaceId,
    expected_brand_updated_at: input.expected_brand_updated_at,
    client_brand_name: clientBrandName,
    client_brand_primary_color: primaryColor,
    client_brand_accent_color: accentColor,
    ...(input.client_contact_email === undefined ? {} : { client_contact_email: contactEmail }),
  }, 'Client-facing workspace branding could not be updated.')
  return parseClientBrandingMutation(data, canonicalWorkspaceId)
}

async function fileBase64(file: File): Promise<string> {
  const bytes = new Uint8Array(await file.arrayBuffer())
  let binary = ''
  for (let offset = 0; offset < bytes.length; offset += 32_768) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 32_768))
  }
  return btoa(binary)
}

export async function updateWorkspaceLogo(
  workspaceId: string,
  file: File,
  expectedLogoPath: string | null,
): Promise<WorkspaceBranding> {
  const canonicalWorkspaceId = canonicalUuid(workspaceId, 'Workspace ID')
  const logoPath = parseLogoPath(expectedLogoPath, canonicalWorkspaceId)
  if (
    !WORKSPACE_LOGO_MIME_TYPES.includes(file.type as typeof WORKSPACE_LOGO_MIME_TYPES[number])
  ) {
    throw new Error('Choose a PNG, JPEG, or WebP image.')
  }
  if (file.size === 0 || file.size > WORKSPACE_LOGO_MAX_BYTES) {
    throw new Error('Workspace logo must be 2 MB or smaller.')
  }
  const data = await invoke({
    action: 'update_logo',
    workspace_id: canonicalWorkspaceId,
    expected_logo_path: logoPath,
    mime_type: file.type,
    image_base64: await fileBase64(file),
  }, 'The workspace logo could not be uploaded.')
  return parseBrandingMutation(data, canonicalWorkspaceId)
}

export interface MembershipAvatar {
  avatar_path: string | null
  avatar_updated_at: string | null
}

function parseAvatarMutation(data: unknown): MembershipAvatar {
  const record = (data as { membership?: Record<string, unknown> } | null)?.membership
  return {
    avatar_path: typeof record?.avatar_path === 'string' ? record.avatar_path : null,
    avatar_updated_at: typeof record?.avatar_updated_at === 'string' ? record.avatar_updated_at : null,
  }
}

/** The member's own picture. Every active member may set their own. */
export async function uploadMemberAvatar(
  workspaceId: string,
  file: File,
  expectedAvatarPath: string | null,
): Promise<MembershipAvatar> {
  const canonicalWorkspaceId = canonicalUuid(workspaceId, 'Workspace ID')
  if (!MEMBER_AVATAR_MIME_TYPES.includes(file.type as typeof MEMBER_AVATAR_MIME_TYPES[number])) {
    throw new Error('Choose a PNG, JPEG, or WebP image.')
  }
  if (file.size === 0 || file.size > MEMBER_AVATAR_MAX_BYTES) {
    throw new Error('Profile picture must be 2 MB or smaller.')
  }
  const data = await invoke({
    action: 'update_avatar',
    workspace_id: canonicalWorkspaceId,
    expected_avatar_path: expectedAvatarPath,
    mime_type: file.type,
    image_base64: await fileBase64(file),
  }, 'The profile picture could not be uploaded.')
  return parseAvatarMutation(data)
}

export async function removeMemberAvatar(
  workspaceId: string,
  expectedAvatarPath: string,
): Promise<MembershipAvatar> {
  const canonicalWorkspaceId = canonicalUuid(workspaceId, 'Workspace ID')
  const data = await invoke({
    action: 'remove_avatar',
    workspace_id: canonicalWorkspaceId,
    expected_avatar_path: expectedAvatarPath,
  }, 'The profile picture could not be removed.')
  return parseAvatarMutation(data)
}

export async function removeWorkspaceLogo(
  workspaceId: string,
  expectedLogoPath: string,
): Promise<WorkspaceBranding> {
  const canonicalWorkspaceId = canonicalUuid(workspaceId, 'Workspace ID')
  const logoPath = parseLogoPath(expectedLogoPath, canonicalWorkspaceId)
  if (!logoPath) throw new Error('The workspace logo is unavailable.')
  const data = await invoke({
    action: 'remove_logo',
    workspace_id: canonicalWorkspaceId,
    expected_logo_path: logoPath,
  }, 'The workspace logo could not be removed.')
  const result = parseBrandingMutation(data, canonicalWorkspaceId)
  if (result.logo_path !== null || result.logo_updated_at !== null) {
    throw new Error('The workspace branding response was invalid.')
  }
  return result
}

export async function inviteWorkspaceStaff(
  workspaceId: string,
  input: WorkspaceStaffInviteInput,
): Promise<WorkspaceStaffMember> {
  const canonicalWorkspaceId = canonicalUuid(workspaceId, 'Workspace ID')
  const role = input.role
  if (role !== 'admin' && role !== 'member') throw new Error('Staff role is invalid.')
  const fullName = input.full_name?.trim() || null
  if (fullName && fullName.length > 120) throw new Error('Full name must be 120 characters or fewer.')
  const data = await invoke({
    action: 'invite',
    workspace_id: canonicalWorkspaceId,
    email: normalizedEmail(input.email),
    full_name: fullName,
    role,
  }, 'The staff invitation could not be sent.')
  if (!isRecord(data) || data.success !== true) throw new Error('The workspace staff response was invalid.')
  const member = parseMember(data.member)
  if (member.role !== role || member.status !== 'invited') {
    throw new Error('The workspace staff response was invalid.')
  }
  return member
}

function parseTemporaryCredential(
  value: unknown,
  expected: {
    email?: string
    membershipId?: string
    role?: Exclude<WorkspaceStaffRole, 'owner'>
  },
): WorkspaceStaffTemporaryCredential {
  if (!isRecord(value) || value.success !== true) {
    throw new Error('The workspace staff response was invalid.')
  }
  const member = parseMember(value.member)
  const email = typeof value.email === 'string' ? value.email.trim().toLowerCase() : ''
  const temporaryPassword = value.temporary_password
  if (
    !EMAIL_PATTERN.test(email)
    || email !== member.email
    || (expected.email !== undefined && email !== expected.email)
    || (expected.membershipId !== undefined && member.id !== expected.membershipId)
    || (expected.role !== undefined && member.role !== expected.role)
    || member.status !== 'invited'
    || member.setup_method !== 'admin_temporary_password'
    || member.invite_expires_at === null
    || typeof temporaryPassword !== 'string'
    || !/^Tmp-[A-Za-z0-9_-]{24}$/.test(temporaryPassword)
    || !/[A-Z]/.test(temporaryPassword.slice(4))
    || !/[a-z]/.test(temporaryPassword.slice(4))
    || !/[0-9]/.test(temporaryPassword.slice(4))
    || !/[-_]/.test(temporaryPassword.slice(4))
  ) {
    throw new Error('The workspace staff response was invalid.')
  }
  return { member, email, temporary_password: temporaryPassword }
}

export async function createWorkspaceStaffTemporaryPassword(
  workspaceId: string,
  input: WorkspaceStaffInviteInput,
): Promise<WorkspaceStaffTemporaryCredential> {
  const canonicalWorkspaceId = canonicalUuid(workspaceId, 'Workspace ID')
  const role = input.role
  if (role !== 'admin' && role !== 'member') throw new Error('Staff role is invalid.')
  const email = normalizedEmail(input.email)
  const fullName = input.full_name?.trim() || null
  if (fullName && fullName.length > 120) throw new Error('Full name must be 120 characters or fewer.')
  const data = await invoke({
    action: 'create_password',
    workspace_id: canonicalWorkspaceId,
    email,
    full_name: fullName,
    role,
  }, 'The temporary password could not be generated.')
  return parseTemporaryCredential(data, { email, role })
}

export async function retryWorkspaceStaffTemporaryPassword(
  workspaceId: string,
  membershipId: string,
): Promise<WorkspaceStaffTemporaryCredential> {
  const canonicalWorkspaceId = canonicalUuid(workspaceId, 'Workspace ID')
  const canonicalMembershipId = canonicalUuid(membershipId, 'Staff membership ID')
  const data = await invoke({
    action: 'retry_password',
    workspace_id: canonicalWorkspaceId,
    membership_id: canonicalMembershipId,
  }, 'The temporary password could not be generated.')
  return parseTemporaryCredential(data, { membershipId: canonicalMembershipId })
}

export async function resetWorkspaceStaffTemporaryPassword(
  workspaceId: string,
  membershipId: string,
): Promise<WorkspaceStaffTemporaryCredential> {
  const canonicalWorkspaceId = canonicalUuid(workspaceId, 'Workspace ID')
  const canonicalMembershipId = canonicalUuid(membershipId, 'Staff membership ID')
  const data = await invoke({
    action: 'reset_password',
    workspace_id: canonicalWorkspaceId,
    membership_id: canonicalMembershipId,
  }, 'The workspace user password could not be reset.')
  return parseTemporaryCredential(data, { membershipId: canonicalMembershipId })
}

export async function updateWorkspaceStaffRole(
  workspaceId: string,
  membershipId: string,
  role: Exclude<WorkspaceStaffRole, 'owner'>,
): Promise<WorkspaceStaffMember> {
  const canonicalWorkspaceId = canonicalUuid(workspaceId, 'Workspace ID')
  const canonicalMembershipId = canonicalUuid(membershipId, 'Staff membership ID')
  if (role !== 'admin' && role !== 'member') throw new Error('Staff role is invalid.')
  const data = await invoke({
    action: 'update_role',
    workspace_id: canonicalWorkspaceId,
    membership_id: canonicalMembershipId,
    role,
  }, 'The staff role could not be updated.')
  if (!isRecord(data) || data.success !== true) throw new Error('The workspace staff response was invalid.')
  const member = parseMember(data.member)
  if (member.id !== canonicalMembershipId || member.role !== role) {
    throw new Error('The workspace staff response was invalid.')
  }
  return member
}

export async function mutateWorkspaceStaff(
  workspaceId: string,
  membershipId: string,
  action: Exclude<WorkspaceStaffAction, 'update_role' | 'retry_password' | 'reset_password'>,
): Promise<WorkspaceStaffMember | null> {
  const canonicalWorkspaceId = canonicalUuid(workspaceId, 'Workspace ID')
  const canonicalMembershipId = canonicalUuid(membershipId, 'Staff membership ID')
  if (!MUTATION_ACTIONS.includes(action)) throw new Error('Staff action is invalid.')
  const data = await invoke({
    action,
    workspace_id: canonicalWorkspaceId,
    membership_id: canonicalMembershipId,
  }, 'The workspace user could not be updated.')
  if (!isRecord(data) || data.success !== true) throw new Error('The workspace staff response was invalid.')
  if (action === 'transfer_owner') {
    if (typeof data.reauthentication_required !== 'boolean') throw new Error('The workspace staff response was invalid.')
    const owner = parseMember(data.owner)
    const previousOwner = parseMember(data.previous_owner)
    if (
      owner.id !== canonicalMembershipId
      || owner.role !== 'owner'
      || owner.status !== 'active'
      || previousOwner.id === owner.id
      || previousOwner.role !== 'admin'
      || previousOwner.status !== 'active'
    ) {
      throw new Error('The workspace staff response was invalid.')
    }
    return owner
  }
  const member = parseMember(data.member)
  const expectedStatus: Record<Exclude<WorkspaceStaffAction, 'update_role' | 'retry_password' | 'reset_password' | 'transfer_owner'>, WorkspaceStaffStatus> = {
    retry_invite: 'invited',
    suspend: 'suspended',
    reactivate: 'active',
    revoke: 'revoked',
  }
  if (
    member.id !== canonicalMembershipId
    || member.status !== expectedStatus[action]
  ) {
    throw new Error('The workspace staff response was invalid.')
  }
  return member
}

export interface WorkspaceAiKeyStatus {
  configured: boolean
  last_four: string | null
  updated_at: string | null
}

export type WorkspaceAiProvider = 'anthropic' | 'openai' | 'openrouter'
export const WORKSPACE_AI_PROVIDERS: readonly WorkspaceAiProvider[] = ['anthropic', 'openai', 'openrouter']
export interface WorkspaceAiKeysView {
  anthropic: WorkspaceAiKeyStatus
  openai?: WorkspaceAiKeyStatus
  openrouter?: WorkspaceAiKeyStatus
  default_provider?: WorkspaceAiProvider | null
}

export function isWorkspaceAiProvider(value: unknown): value is WorkspaceAiProvider {
  return typeof value === 'string' && (WORKSPACE_AI_PROVIDERS as readonly string[]).includes(value)
}

function parseAiKeyStatus(value: unknown): WorkspaceAiKeyStatus {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return { configured: false, last_four: null, updated_at: null }
  }
  const record = value as Record<string, unknown>
  return {
    configured: record.configured === true,
    last_four: typeof record.last_four === 'string' ? record.last_four : null,
    updated_at: typeof record.updated_at === 'string' ? record.updated_at : null,
  }
}

export async function getWorkspaceAiKeys(workspaceId: string): Promise<WorkspaceAiKeysView> {
  const canonicalWorkspaceId = canonicalUuid(workspaceId, 'Workspace ID')
  const data = await invoke(
    { action: 'ai-keys-status', workspace_id: canonicalWorkspaceId },
    'AI key status could not be loaded.',
  ) as { success?: boolean; providers?: Record<string, unknown>; default_provider?: unknown }
  if (data?.success !== true) throw new Error('AI key status could not be loaded.')
  return {
    anthropic: parseAiKeyStatus(data.providers?.anthropic),
    openai: parseAiKeyStatus(data.providers?.openai),
    openrouter: parseAiKeyStatus(data.providers?.openrouter),
    default_provider: isWorkspaceAiProvider(data.default_provider) ? data.default_provider : null,
  }
}

export async function setWorkspaceAiKey(
  workspaceId: string,
  provider: WorkspaceAiProvider,
  apiKey: string,
): Promise<void> {
  const canonicalWorkspaceId = canonicalUuid(workspaceId, 'Workspace ID')
  const data = await invoke(
    { action: 'ai-keys-set', workspace_id: canonicalWorkspaceId, provider, api_key: apiKey },
    'The API key could not be saved.',
  ) as { success?: boolean }
  if (data?.success !== true) throw new Error('The API key could not be saved.')
}

export async function clearWorkspaceAiKey(
  workspaceId: string,
  provider: WorkspaceAiProvider,
): Promise<void> {
  const canonicalWorkspaceId = canonicalUuid(workspaceId, 'Workspace ID')
  const data = await invoke(
    { action: 'ai-keys-clear', workspace_id: canonicalWorkspaceId, provider },
    'The API key could not be removed.',
  ) as { success?: boolean }
  if (data?.success !== true) throw new Error('The API key could not be removed.')
}

export type WorkspaceAiKeyTestResult = 'valid' | 'invalid' | 'unreachable'

/**
 * Asks the provider whether the saved key still works. "unreachable" is the
 * provider not answering (an outage, a timeout, a rate limit), which says
 * nothing about the key itself.
 */
export async function testWorkspaceAiKey(
  workspaceId: string,
  provider: WorkspaceAiProvider,
): Promise<WorkspaceAiKeyTestResult> {
  const canonicalWorkspaceId = canonicalUuid(workspaceId, 'Workspace ID')
  const data = await invoke(
    { action: 'ai-keys-test', workspace_id: canonicalWorkspaceId, provider },
    'The API key could not be tested.',
  ) as { success?: boolean; result?: unknown }
  if (data?.success !== true || (data.result !== 'valid' && data.result !== 'invalid' && data.result !== 'unreachable')) {
    throw new Error('The API key could not be tested.')
  }
  return data.result
}

export type WorkspaceSubscriptionOverview = Pick<WorkspaceBillingOverview,
  'plan_key' | 'billing_status' | 'has_subscription' | 'has_billing_customer' |
  'subscription_price_cents' | 'plan_base_price_cents' | 'cancel_at_period_end' |
  'current_period_end' | 'trial_ends_at'>

export async function getWorkspaceSubscriptionOverview(workspaceId: string): Promise<WorkspaceSubscriptionOverview> {
  const data = await invoke({ action: 'subscription-overview', workspace_id: canonicalUuid(workspaceId, 'Workspace ID') }, 'Your subscription could not be loaded.') as {
    success?: boolean; billing?: WorkspaceSubscriptionOverview
  }
  if (data?.success !== true || !data.billing) throw new Error('Your subscription could not be loaded.')
  return data.billing
}

export interface WorkspaceBillingOverview {
  has_billing_customer?: boolean
  plan_key: string
  billing_status: string
  /**
   * Copied from the plan by the subscription webhook, so only a default until
   * the first subscription event. Use resolveWorkspacePrice for display.
   */
  base_price_cents: number
  /** What Stripe charges this workspace; null without a subscription or an answer. */
  subscription_price_cents?: number | null
  /** The plan's current price and allowance, from billing_plans. */
  plan_base_price_cents?: number | null
  plan_monthly_credit_allowance?: number | null
  /** The admin-set trial end, or the default length from creation. */
  trial_ends_at?: string | null
  per_client_price_cents: number
  included_active_clients: number
  monthly_credit_allowance: number
  enforcement_enabled: boolean
  // Whether there is a Stripe subscription to manage. Decides whether the page
  // offers to open the portal or to pick a plan for the first time.
  has_subscription?: boolean
  // Set while a subscription is live but will not renew. billing_status stays
  // active through that window, so it cannot carry this on its own.
  // What the ledger actually took this month. The usage table below prices
  // runs at today's rate, which only matches while the rate has not moved.
  credits_spent_this_month?: number
  cancel_at_period_end?: boolean
  current_period_end?: string | null
  /** Platform admins only, and only to open the Stripe dashboard on them. */
  stripe_customer_id?: string | null
  /** Automatic top-ups: both set together, or both null when switched off. */
  refill_threshold_credits?: number | null
  refill_pack_credits?: number | null
  /** Monthly auto-refill spend ceiling in cents; null means no cap. */
  refill_monthly_cap_cents?: number | null
  /**
   * Consecutive automatic top-up failures. At 3 the tick stops trying until
   * the settings are saved again.
   */
  refill_failure_count?: number
  refill_last_error?: string | null
  refill_last_failed_at?: string | null
  /** Whether Stripe has a card for this workspace to charge. */
  has_saved_card?: boolean
  balance: number
  expiring_credits: number
  next_expiry_at: string | null
  /** The balance by the day it lapses, soonest first; expires_on null never lapses. */
  balance_by_expiry?: Array<{ expires_on: string | null; credits: number }>
  /** The part of expiring_credits that lapses on next_expiry_at itself. */
  expiring_next_credits?: number
  /** Credits in lots with no expiry: purchases. */
  purchased_credits?: number
  /** When the next monthly allowance lands; null when none will. */
  next_allowance_at?: string | null
  usage_this_month: Record<string, { total: number; byo: number }>
  /**
   * Credits per operation from the same ledger rows as
   * credits_spent_this_month, net of refunds for failed runs.
   */
  ledger_usage_this_month?: Record<string, { credits: number; refunds: number }>
  prices: Record<string, number>
  recent_activity: BillingActivityEntry[]
}

export interface BillingActivityEntry {
  id: string
  entry_type: string
  amount: number
  operation_type: string | null
  reference_kind: string | null
  /** For a refund of a failed run, the debit it reverses. */
  reference_id?: string | null
  created_at: string
}

export async function getWorkspaceBillingOverview(workspaceId: string): Promise<WorkspaceBillingOverview> {
  const canonicalWorkspaceId = canonicalUuid(workspaceId, 'Workspace ID')
  const data = await invoke(
    { action: 'billing-overview', workspace_id: canonicalWorkspaceId },
    'Billing data could not be loaded.',
  ) as { success?: boolean; billing?: WorkspaceBillingOverview }
  if (data?.success !== true || !data.billing || typeof data.billing !== 'object') {
    throw new Error('Billing data could not be loaded.')
  }
  return {
    ...data.billing,
    balance: Number(data.billing.balance) || 0,
    expiring_credits: Number(data.billing.expiring_credits) || 0,
    usage_this_month: data.billing.usage_this_month ?? {},
    prices: data.billing.prices ?? {},
    recent_activity: Array.isArray(data.billing.recent_activity) ? data.billing.recent_activity : [],
  }
}

export interface WorkspaceCreditGrantResult {
  granted: number
  balance: number | null
}

/**
 * The key makes a grant idempotent. Pass the same one for every attempt at
 * the same grant (a double click, a retry after a timeout) and the ledger
 * records it once; a fresh key per call would record each attempt.
 */
export async function grantWorkspaceCredits(
  workspaceId: string,
  input: { amount: number; reason: string; note: string; grantKey?: string },
): Promise<WorkspaceCreditGrantResult> {
  const canonicalWorkspaceId = canonicalUuid(workspaceId, 'Workspace ID')
  const data = await invoke({
    action: 'credits-grant',
    workspace_id: canonicalWorkspaceId,
    amount: input.amount,
    reason: input.reason,
    note: input.note,
    grant_key: input.grantKey ?? crypto.randomUUID(),
  }, 'The credit grant could not be recorded.') as {
    success?: boolean
    granted?: number
    balance?: number | null
  }
  if (data?.success !== true || typeof data.granted !== 'number') {
    throw new Error('The credit grant could not be recorded.')
  }
  return { granted: data.granted, balance: typeof data.balance === 'number' ? data.balance : null }
}

/**
 * Platform-admin only: what this workspace is granted each month.
 *
 * The plan ladder carries an allowance too, but that one is only copied onto a
 * workspace when a subscription event fires — so for a workspace that has
 * never been billed, editing the plan changed nothing it would ever receive.
 * This writes the number the renewal actually reads.
 *
 * Takes effect at the next renewal: the current month has already been granted
 * under the old number.
 */
export async function setWorkspaceMonthlyAllowance(
  workspaceId: string,
  monthlyCreditAllowance: number,
  input: { reason: string; note: string },
): Promise<number> {
  const canonicalWorkspaceId = canonicalUuid(workspaceId, 'Workspace ID')
  const data = await invoke({
    action: 'billing-allowance-set',
    workspace_id: canonicalWorkspaceId,
    monthly_credit_allowance: monthlyCreditAllowance,
    reason: input.reason,
    note: input.note,
  }, 'The monthly allowance could not be saved.') as {
    success?: boolean
    monthly_credit_allowance?: number
  }
  if (data?.success !== true || typeof data.monthly_credit_allowance !== 'number') {
    throw new Error('The monthly allowance could not be saved.')
  }
  return data.monthly_credit_allowance
}

/**
 * Platform-admin only: take credits back off a workspace.
 *
 * Every other path into the ledger adds — a grant, a purchase, an allowance —
 * so a grant of the wrong size could only be undone in SQL. Refuses to take a
 * balance below zero rather than clamping, because an adjustment larger than
 * the balance is a mistake about the number.
 */
export async function adjustWorkspaceCredits(
  workspaceId: string,
  input: { amount: number; reason: string; note: string; adjustmentKey?: string },
): Promise<{ removed: number; balance: number | null }> {
  const canonicalWorkspaceId = canonicalUuid(workspaceId, 'Workspace ID')
  const data = await invoke({
    action: 'credits-adjust',
    workspace_id: canonicalWorkspaceId,
    amount: input.amount,
    reason: input.reason,
    note: input.note,
    adjustment_key: input.adjustmentKey ?? crypto.randomUUID(),
  }, 'The adjustment could not be recorded.') as {
    success?: boolean
    removed?: number
    balance?: number | null
  }
  if (data?.success !== true || typeof data.removed !== 'number') {
    throw new Error('The adjustment could not be recorded.')
  }
  return { removed: data.removed, balance: typeof data.balance === 'number' ? data.balance : null }
}

export type SubscriptionOperation = 'extend_trial' | 'change_plan' | 'make_comped' | 'cancel' | 'checkout_link'

export interface SubscriptionActionInput {
  operation: SubscriptionOperation
  reason: string
  note: string
  /** One per confirmed action: a retry with the same key is the same action. */
  actionKey: string
  trialEndsAt?: string
  planKey?: string
  emailOwner?: boolean
}

export interface SubscriptionActionResult {
  operation: SubscriptionOperation
  idempotent: boolean
  /** What changed. A checkout link carries url, expires_at, emailed and owner_email. */
  result: {
    url?: string
    expires_at?: string | null
    emailed?: 'sent' | 'failed' | 'skipped' | 'unknown' | 'not_requested'
    owner_email?: string | null
    [key: string]: unknown
  }
}

/** Platform-admin only: change a workspace's trial, plan or subscription. */
export async function runSubscriptionAction(
  workspaceId: string,
  input: SubscriptionActionInput,
): Promise<SubscriptionActionResult> {
  const canonicalWorkspaceId = canonicalUuid(workspaceId, 'Workspace ID')
  const data = await invoke({
    action: 'subscription-admin',
    workspace_id: canonicalWorkspaceId,
    operation: input.operation,
    reason: input.reason,
    note: input.note,
    action_key: input.actionKey,
    ...(input.trialEndsAt === undefined ? {} : { trial_ends_at: input.trialEndsAt }),
    ...(input.planKey === undefined ? {} : { plan_key: input.planKey }),
    ...(input.emailOwner === undefined ? {} : { email_owner: input.emailOwner }),
  }, 'The subscription could not be changed.') as {
    success?: boolean
    idempotent?: boolean
    operation?: SubscriptionOperation
    result?: SubscriptionActionResult['result']
  }
  if (data?.success !== true || !data.result || typeof data.result !== 'object') {
    throw new Error('The subscription could not be changed.')
  }
  return {
    operation: data.operation ?? input.operation,
    idempotent: data.idempotent === true,
    result: data.result,
  }
}

export type CreditLedgerType = 'all' | 'grant' | 'removal' | 'allowance' | 'spend' | 'purchase' | 'expiry'

export interface CreditLedgerEntry {
  id: string
  created_at: string
  type: Exclude<CreditLedgerType, 'all'>
  entry_type: string
  amount: number
  /** A reason key, an operation, a reference kind, or older free text. */
  reason: string | null
  note: string | null
  actor_email: string | null
  balance_after: number
}

export interface CreditLedgerPage {
  entries: CreditLedgerEntry[]
  total: number
  page: number
  pageSize: number
}

/** Platform-admin only: a workspace's whole ledger, newest first, a page at a time. */
export async function getWorkspaceCreditLedger(
  workspaceId: string,
  input: { type: CreditLedgerType; page: number },
): Promise<CreditLedgerPage> {
  const canonicalWorkspaceId = canonicalUuid(workspaceId, 'Workspace ID')
  const data = await invoke({
    action: 'credits-ledger',
    workspace_id: canonicalWorkspaceId,
    type: input.type,
    page: input.page,
  }, 'The credit ledger could not be loaded.') as {
    success?: boolean
    entries?: CreditLedgerEntry[]
    total?: number
    page?: number
    page_size?: number
  }
  if (data?.success !== true || !Array.isArray(data.entries)) {
    throw new Error('The credit ledger could not be loaded.')
  }
  return {
    entries: data.entries,
    total: Number(data.total) || 0,
    page: Number(data.page) || 0,
    pageSize: Number(data.page_size) || 25,
  }
}

export interface BillingPortfolioRow {
  workspace_id: string
  name: string
  billing_status: string
  plan_key: string | null
  monthly_credit_allowance: number
  balance: number
  credits_spent_this_month: number
  has_subscription: boolean
  cancel_at_period_end: boolean
  current_period_end: string | null
  /** The admin-set trial end, or the default length from creation. */
  trial_ends_at?: string | null
  /** What the workspace's plan grants by default; null if the plan is unknown. */
  plan_monthly_credit_allowance?: number | null
  plan_name?: string | null
  plan_base_price_cents?: number | null
  /** What Stripe charges, for a workspace with a subscription; null otherwise. */
  subscription_price_cents?: number | null
  owner_email?: string | null
  /** A credit pack was bought with a card. Stripe itself is not asked per row. */
  has_saved_card?: boolean
  /** Latest member sign-in or credit spent this month, whichever is later. */
  last_active_at?: string | null
}

/**
 * Platform-admin only: every workspace's money on one screen.
 *
 * The per-workspace overview answers "how is this agency doing". Nothing
 * answered "which agency needs me", so the questions an owner actually has —
 * who is nearly out, who is past due, who is burning credits — meant opening
 * each workspace in turn, and nobody does that.
 */
export async function getBillingPortfolio(
  workspaceId: string,
): Promise<{ enforcementEnabled: boolean; workspaces: BillingPortfolioRow[] }> {
  const canonicalWorkspaceId = canonicalUuid(workspaceId, 'Workspace ID')
  const data = await invoke({
    action: 'billing-portfolio',
    workspace_id: canonicalWorkspaceId,
  }, 'The billing portfolio could not be loaded.') as {
    success?: boolean
    enforcement_enabled?: boolean
    workspaces?: BillingPortfolioRow[]
  }
  if (data?.success !== true || !Array.isArray(data.workspaces)) {
    throw new Error('The billing portfolio could not be loaded.')
  }
  return {
    enforcementEnabled: data.enforcement_enabled === true,
    workspaces: data.workspaces,
  }
}

/**
 * Turn automatic top-ups on or off for a workspace.
 *
 * Both values together or both null: the table requires the pair, because half
 * a rule is a rule that cannot fire. Only packs actually on sale are accepted —
 * an arbitrary number has no price, and inventing one would charge a figure
 * nobody agreed to.
 */
export async function setWorkspaceAutoRefill(
  workspaceId: string,
  input: { thresholdCredits: number; packCredits: number; monthlyCapCents: number | null } | null,
): Promise<{ threshold: number | null; pack: number | null; monthlyCapCents: number | null }> {
  const canonicalWorkspaceId = canonicalUuid(workspaceId, 'Workspace ID')
  const data = await invoke({
    action: 'billing-autorefill-set',
    workspace_id: canonicalWorkspaceId,
    threshold_credits: input ? input.thresholdCredits : null,
    pack_credits: input ? input.packCredits : null,
    monthly_cap_cents: input ? input.monthlyCapCents : null,
  }, 'Automatic top-ups could not be saved.') as {
    success?: boolean
    refill_threshold_credits?: number | null
    refill_pack_credits?: number | null
    refill_monthly_cap_cents?: number | null
  }
  if (data?.success !== true) throw new Error('Automatic top-ups could not be saved.')
  return {
    threshold: data.refill_threshold_credits ?? null,
    pack: data.refill_pack_credits ?? null,
    monthlyCapCents: data.refill_monthly_cap_cents ?? null,
  }
}

export type WorkspacePlanKey = 'founding_member' | 'standard'

export interface BillingPlan {
  plan_key: string
  display_name: string
  base_price_cents: number
  monthly_credit_allowance: number
  stripe_price_id: string | null
  is_purchasable: boolean
  /** Every workspace on the plan: what an allowance backfill rewrites. */
  workspace_count?: number
  /** Workspaces with a live subscription, who stay on their Stripe price. */
  subscriber_count?: number
}

function readPlans(data: unknown): BillingPlan[] {
  const plans = (data as { plans?: unknown })?.plans
  if (!Array.isArray(plans)) throw new Error('The plan list response was invalid.')
  return plans as BillingPlan[]
}

/** Platform-admin only: the plan ladder and the Stripe Price each is sold at. */
export async function listBillingPlans(): Promise<BillingPlan[]> {
  const { data, error } = await supabase.functions.invoke('workspace-billing-portal', {
    body: { action: 'plans-list' },
  })
  if (error) throw await toFunctionError(error, 'The plans could not be loaded.')
  return readPlans(data)
}

/**
 * Platform-admin only. Stripe Prices are immutable, so this creates a new one
 * and repoints the plan at it; existing subscribers stay on the price they
 * signed up at until they move themselves. The allowance likewise reaches a
 * workspace only when its subscription next moves, unless
 * applyToExistingSubscribers is set, which writes it onto every workspace
 * already on the plan.
 */
export async function updateBillingPlanPrice(
  planKey: string,
  baseCents: number,
  monthlyCreditAllowance: number | undefined,
  options: { applyToExistingSubscribers?: boolean; reason: string; note: string; actionKey: string },
): Promise<BillingPlan[]> {
  const { data, error } = await supabase.functions.invoke('workspace-billing-portal', {
    body: {
      action: 'plans-update',
      plan_key: planKey,
      base_price_cents: baseCents,
      ...(monthlyCreditAllowance === undefined ? {} : { monthly_credit_allowance: monthlyCreditAllowance }),
      ...(options.applyToExistingSubscribers ? { apply_to_existing_subscribers: true } : {}),
      reason: options.reason,
      note: options.note,
      action_key: options.actionKey,
    },
  })
  if (error) throw await toFunctionError(error, 'The price could not be updated.')
  return readPlans(data)
}

/**
 * Opens Stripe's hosted Customer Portal, where the plan, payment method,
 * invoices and cancellation all live. Returns the URL to send the browser to;
 * nothing about the plan is decided here, and the subscription webhook is what
 * records whatever the customer ends up doing there.
 */
export async function createWorkspaceBillingPortal(workspaceId: string): Promise<string> {
  const { data, error } = await supabase.functions.invoke('workspace-billing-portal', {
    body: { action: 'portal-create', workspace_id: canonicalUuid(workspaceId, 'Workspace ID') },
  })
  if (error) throw await toFunctionError(error, 'The billing portal could not be opened.')
  if (!data || typeof data.url !== 'string') throw new Error('The billing portal response was invalid.')
  return data.url
}

/** Subscription checkout, for a workspace that has no subscription to manage yet. */
export async function createWorkspaceSubscriptionCheckout(
  workspaceId: string,
  planKey: WorkspacePlanKey,
): Promise<string> {
  const { data, error } = await supabase.functions.invoke('workspace-billing-portal', {
    body: {
      action: 'subscription-create',
      workspace_id: canonicalUuid(workspaceId, 'Workspace ID'),
      plan_key: planKey,
    },
  })
  if (error) throw await toFunctionError(error, 'The plan checkout could not be started.')
  if (!data || typeof data.url !== 'string') throw new Error('The plan checkout response was invalid.')
  return data.url
}

export async function createWorkspaceCreditCheckout(
  workspaceId: string,
  pack: 'starter' | 'growth' | 'scale',
): Promise<string> {
  const { data, error } = await supabase.functions.invoke('workspace-credit-checkout', {
    body: { action: 'checkout-create', workspace_id: canonicalUuid(workspaceId, 'Workspace ID'), pack },
  })
  if (error) throw await toFunctionError(error, 'The checkout could not be started.')
  if (!data || typeof data.url !== 'string') throw new Error('The checkout response was invalid.')
  return data.url
}

export interface LegacyCreditReview {
  status: 'requested' | 'reviewing' | 'resolved'
  requested_at: string
  purchased_remaining_at_request: number
  resolution_note: string | null
  updated_at: string
}
export interface LegacyCreditOverview {
  purchased_remaining: number
  review: LegacyCreditReview | null
}
export async function getLegacyCreditOverview(workspaceId: string): Promise<LegacyCreditOverview> {
  return await invoke({ action: 'legacy-credit-overview', workspace_id: canonicalUuid(workspaceId, 'Workspace ID') }, 'Your historical purchased balance could not be loaded.') as LegacyCreditOverview
}
export async function requestLegacyCreditReview(workspaceId: string): Promise<LegacyCreditOverview> {
  return await invoke({ action: 'legacy-credit-review-request', workspace_id: canonicalUuid(workspaceId, 'Workspace ID') }, 'Your balance review could not be requested.') as LegacyCreditOverview
}
export async function updateLegacyCreditReview(workspaceId: string, status: 'reviewing' | 'resolved', note?: string): Promise<LegacyCreditOverview> {
  return await invoke({ action: 'legacy-credit-review-update', workspace_id: canonicalUuid(workspaceId, 'Workspace ID'), status, ...(note ? { resolution_note: note } : {}) }, 'The balance review could not be updated.') as LegacyCreditOverview
}
export interface LegacyCreditReviewQueueItem extends LegacyCreditReview {
  workspace_id: string
  workspace_name: string
}
export async function listLegacyCreditReviews(workspaceId: string): Promise<LegacyCreditReviewQueueItem[]> {
  const data = await invoke({ action: 'legacy-credit-review-queue', workspace_id: canonicalUuid(workspaceId, 'Workspace ID') }, 'Balance review requests could not be loaded.') as { requests: LegacyCreditReviewQueueItem[] }
  return data.requests
}

export async function setWorkspaceAiProvider(workspaceId: string, provider: WorkspaceAiProvider): Promise<void> {
  const data = await invoke({ action: 'ai-provider-set', workspace_id: canonicalUuid(workspaceId, 'Workspace ID'), provider }, 'The default AI provider could not be saved.') as { success?: boolean }
  if (data?.success !== true) throw new Error('The default AI provider could not be saved.')
}
