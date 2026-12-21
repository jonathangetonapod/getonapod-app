// Who stands behind a workspace's own mailbox.
//
// A connected mailbox, Gmail or any other, is one person's permission to send
// from their own address. Both kinds ask the same question before every use.

// deno-lint-ignore no-explicit-any
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AdminClient = any

function embeddedRow(value: unknown): Record<string, unknown> | null {
  const row = Array.isArray(value) ? value[0] : value
  return row !== null && typeof row === 'object' ? row as Record<string, unknown> : null
}

/**
 * Whether the person who connected the mailbox still owns the workspace.
 * null when that could not be read, which is not the same as no.
 *
 * On the platform's own default workspace an administrator holds the owner's
 * settings, so an active owner or admin there counts.
 */
export async function connectorStillOwnsWorkspace(
  admin: AdminClient,
  workspaceId: string,
  connectedBy: unknown,
): Promise<boolean | null> {
  // The account was deleted: nobody stands behind this connection any more.
  if (typeof connectedBy !== 'string' || !connectedBy) return false
  const { data, error } = await admin
    .from('workspace_memberships')
    .select('role,status,workspaces!inner(is_default)')
    .eq('workspace_id', workspaceId)
    .eq('user_id', connectedBy)
    .eq('status', 'active')
    .limit(2)
  if (error || !Array.isArray(data)) return null
  return data.some((row: { role?: unknown; workspaces?: unknown }) =>
    row.role === 'owner' || (row.role === 'admin' && embeddedRow(row.workspaces)?.is_default === true))
}
