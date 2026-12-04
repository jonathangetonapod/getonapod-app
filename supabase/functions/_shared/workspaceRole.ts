export type WorkspaceMembershipRole = 'owner' | 'admin' | 'member'
export type WorkspaceViewerRole = WorkspaceMembershipRole | 'platform_admin'

/**
 * The role a caller with a valid, active membership acts with in a workspace.
 *
 * Every platform admin is also a member of the default workspace —
 * public.is_platform_admin_identity requires that membership — so on the
 * default workspace the membership role used to hide platform access: a
 * platform admin seated there as "admin" could not do what platform admins do
 * everywhere else (for example manage client portal passwords). This matches
 * public.workspace_settings_actor_role_v1, which already answers
 * 'platform_admin' for a platform admin on the default workspace.
 *
 * An owner keeps 'owner': every gate that accepts 'platform_admin' also
 * accepts 'owner', and a few owner-only paths key on it. Other workspaces are
 * unchanged — there a member's own role is the role they act with.
 */
export function memberWorkspaceRole(
  membershipRole: WorkspaceMembershipRole,
  workspaceIsDefault: boolean,
  platformAdmin: boolean,
): WorkspaceViewerRole {
  if (workspaceIsDefault === true && platformAdmin === true && membershipRole !== 'owner') {
    return 'platform_admin'
  }
  return membershipRole
}
