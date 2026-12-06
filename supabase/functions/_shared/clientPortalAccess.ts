// Switches a workspace client's portal on without giving it a password.
//
// An enabled portal with no credential admits nobody by password: login
// refuses it as "password not set". What it does allow is what the agency
// needs from day one: an owner can preview it as the client, and a setup
// link or invitation lets the client choose their own password. So every
// client with an email gets a portal as soon as it is created, instead of
// waiting for someone to plant a password first.
//
// Two database rules can refuse it, and both leave the client as it was:
// - clients_portal_access_email_check: a portal needs a login email.
// - clients_one_enabled_portal_email_idx: one enabled portal per email across
//   the whole platform, since the email is the login.

export type ClientPortalEnableStatus =
  | 'enabled'
  | 'already_enabled'
  | 'email_required'
  | 'email_in_use'
  | 'failed'

interface PortalAccessRow {
  id: string
  email: string | null
  portal_access_enabled: boolean | null
}

// deno-lint-ignore no-explicit-any
type AdminClient = any

export async function enableClientPortalAccess(
  admin: AdminClient,
  workspaceId: string,
  clientId: string,
): Promise<ClientPortalEnableStatus> {
  const { data: client, error: readError } = await admin
    .from('clients')
    .select('id, email, portal_access_enabled')
    .eq('id', clientId)
    .eq('workspace_id', workspaceId)
    .maybeSingle()
  if (readError || !client) return 'failed'
  const row = client as PortalAccessRow
  if (row.portal_access_enabled) return 'already_enabled'
  if (typeof row.email !== 'string' || !row.email.trim()) return 'email_required'

  // Guarded on the email as read: an edit that changed it in between keeps
  // its own outcome instead of having this switch it back on.
  const { data: updated, error: updateError } = await admin
    .from('clients')
    .update({ portal_access_enabled: true })
    .eq('id', clientId)
    .eq('workspace_id', workspaceId)
    .eq('email', row.email)
    .not('portal_access_enabled', 'is', true)
    .select('id')
  if (updateError) {
    const code = (updateError as { code?: string }).code
    if (code === '23505') return 'email_in_use'
    if (code === '23514') return 'email_required'
    console.error('[Client Portal Access] Enable failed')
    return 'failed'
  }
  return Array.isArray(updated) && updated.length > 0 ? 'enabled' : 'failed'
}

export const PORTAL_ENABLE_MESSAGES: Record<Exclude<ClientPortalEnableStatus, 'enabled' | 'already_enabled'>, string> = {
  email_required: 'Add a client email before turning on the portal',
  email_in_use: 'Another client portal already signs in with this email. Each portal needs its own email',
  failed: 'The client portal could not be turned on',
}
