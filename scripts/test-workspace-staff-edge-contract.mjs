import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'

const source = readFileSync('supabase/functions/manage-workspace-staff/index.ts', 'utf8')
const config = readFileSync('supabase/config.toml', 'utf8')
const workspaceAuth = readFileSync('supabase/functions/_shared/workspaceAuth.ts', 'utf8')
const migration = readFileSync(
  'supabase/migrations/20260722000100_subagency_workspace_foundation.sql',
  'utf8',
)
const forwardMigration = readFileSync(
  'supabase/migrations/20260722000200_platform_owner_workspace_management.sql',
  'utf8',
)
const passwordMigration = readFileSync(
  'supabase/migrations/20260722000300_workspace_staff_temporary_passwords.sql',
  'utf8',
)
const brandingMigration = readFileSync(
  'supabase/migrations/20260722000400_workspace_branding.sql',
  'utf8',
)
const clientBrandingMigration = readFileSync(
  'supabase/migrations/20260723000700_workspace_client_branding.sql',
  'utf8',
)
const workspaceNameMigration = readFileSync(
  'supabase/migrations/20260723000800_workspace_name_management.sql',
  'utf8',
)
const ownerPasswordMigration = readFileSync(
  'supabase/migrations/20260723000500_workspace_owner_password_management.sql',
  'utf8',
)

const cutoverGuardIndex = migration.indexOf('DO $cutover_claim_guard$')
assert.ok(cutoverGuardIndex > 0, 'provider-claim cutover guard must remain installed')
for (const claimTable of [
  'workspace_account_credential_claims',
  'workspace_auth_lifecycle_claims',
  'workspace_invite_delivery_claims',
]) {
  const lockIndex = migration.indexOf(
    `LOCK TABLE public.${claimTable}\n  IN SHARE ROW EXCLUSIVE MODE;`,
  )
  assert.ok(lockIndex >= 0 && lockIndex < cutoverGuardIndex, `${claimTable} must be write-locked before the cutover guard`)
}

function sqlPattern(value) {
  return new RegExp(
    value.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&').replaceAll(/\s+/gu, '\\s+'),
    'u',
  )
}

assert.match(source, /if \(req\.method === "OPTIONS"\) return optionsResponse\(req, METHODS\)/u)
assert.match(source, /return errorResponse\(req, METHODS, error\)/u)
assert.match(source, /const authContext = await requireAuthenticatedUser\(req\)/u)
assert.match(source, /if \(!workspaceCredentialIsFresh\(authContext\)\)/u)
assert.match(source, /const workspaceId = requireUuid\(body\.workspace_id, "workspace_id"\)/u)
assert.doesNotMatch(source, /PREVIEW_READ_ONLY/u)
assert.match(source, /if \(result\.capabilities\.read_only\) \{[\s\S]*?invalidRpcResponse/u)
assert.match(source, /actorIsPlatformAdmin: platformAdmin/u)
assert.match(source, /reauthentication_required: !platformAdmin/u)

for (const rpc of [
  'workspace_staff_list_v1',
  'begin_workspace_staff_invite_v1',
  'claim_workspace_staff_invite_delivery_v1',
  'find_workspace_staff_invite_auth_user_v1',
  'finalize_workspace_staff_invite_v1',
  'revoke_workspace_staff_account_v1',
  'claim_workspace_staff_auth_lifecycle_v1',
  'complete_workspace_staff_auth_lifecycle_v1',
  'update_workspace_staff_role_v1',
  'transfer_workspace_owner_v1',
]) {
  assert.match(source, new RegExp(`"${rpc}"`, 'u'), `${rpc} must remain version-pinned`)
  assert.match(
    forwardMigration,
    new RegExp(`CREATE OR REPLACE FUNCTION public\\.${rpc}\\(`, 'u'),
    `${rpc} must be upgraded for already-applied foundation databases`,
  )
}

for (const rpc of [
  'claim_workspace_staff_password_reset_v1',
  'cancel_workspace_staff_password_reset_v1',
  'complete_workspace_staff_password_reset_v1',
]) {
  assert.match(source, new RegExp(`"${rpc}"`, 'u'), `${rpc} must remain version-pinned`)
  assert.match(
    ownerPasswordMigration,
    new RegExp(`CREATE OR REPLACE FUNCTION public\\.${rpc}\\(`, 'u'),
    `${rpc} must be installed by the owner-password migration`,
  )
}

assert.match(source, /"set_workspace_logo_v1", \{\s*p_workspace_id: input\.workspaceId,\s*p_expected_logo_path: input\.expectedLogoPath,\s*p_logo_path: input\.logoPath,\s*p_actor_user_id: input\.actorUserId,\s*p_token_issued_at: input\.tokenIssuedAt/u)
assert.match(
  brandingMigration,
  sqlPattern('CREATE OR REPLACE FUNCTION public.set_workspace_logo_v1( p_workspace_id UUID, p_expected_logo_path TEXT, p_logo_path TEXT, p_actor_user_id UUID, p_token_issued_at BIGINT )'),
)
assert.match(
  brandingMigration,
  sqlPattern('REVOKE ALL ON FUNCTION public.set_workspace_logo_v1( UUID, TEXT, TEXT, UUID, BIGINT ) FROM PUBLIC, anon, authenticated, service_role;'),
)
assert.match(
  brandingMigration,
  sqlPattern('GRANT EXECUTE ON FUNCTION public.set_workspace_logo_v1( UUID, TEXT, TEXT, UUID, BIGINT ) TO service_role;'),
)

for (const rpc of [
  'begin_workspace_staff_password_account_v1',
  'claim_workspace_staff_password_delivery_v1',
  'finalize_workspace_staff_password_account_v1',
  'cancel_workspace_staff_password_account_v1',
]) {
  assert.match(source, new RegExp(`"${rpc}"`, 'u'), `${rpc} must remain version-pinned`)
  assert.match(
    passwordMigration,
    new RegExp(`CREATE OR REPLACE FUNCTION public\\.${rpc}\\(`, 'u'),
    `${rpc} must be installed by the temporary-password migration`,
  )
}

assert.match(forwardMigration, /'read_only', false/u)
assert.match(forwardMigration, /WHEN 'platform_admin' THEN jsonb_build_array\('admin', 'member'\)/u)
assert.doesNotMatch(
  forwardMigration,
  /workspace_staff_actor_role_v1\([\s\S]{0,180}?p_token_issued_at, false/u,
  'every upgraded staff operation must explicitly permit platform-owner management',
)

for (const edgeCall of [
  /"workspace_staff_list_v1", \{\s*p_workspace_id: workspaceId,\s*p_actor_user_id: actorUserId,\s*p_token_issued_at: tokenIssuedAt/u,
  /"begin_workspace_staff_invite_v1", \{\s*p_workspace_id: input\.workspaceId,\s*p_email: input\.email,\s*p_full_name: input\.fullName,\s*p_role: input\.role,\s*p_actor_user_id: input\.actorUserId,\s*p_token_issued_at: input\.tokenIssuedAt/u,
  /"claim_workspace_staff_invite_delivery_v1",\s*\{\s*p_workspace_id: input\.workspaceId,\s*p_membership_id: input\.membershipId,\s*p_actor_user_id: input\.actorUserId,\s*p_token_issued_at: input\.tokenIssuedAt,\s*p_lock_token: input\.lockToken/u,
  /"find_workspace_staff_invite_auth_user_v1",\s*\{\s*p_workspace_id: input\.workspaceId,\s*p_membership_id: input\.membershipId,\s*p_actor_user_id: input\.actorUserId,\s*p_token_issued_at: input\.tokenIssuedAt,\s*p_lock_token: input\.lockToken/u,
  /"finalize_workspace_staff_invite_v1",\s*\{\s*p_workspace_id: input\.workspaceId,\s*p_membership_id: input\.membershipId,\s*p_actor_user_id: input\.actorUserId,\s*p_token_issued_at: input\.tokenIssuedAt,\s*p_lock_token: input\.lockToken,\s*p_auth_user_id: input\.authUserId/u,
  /"revoke_workspace_staff_account_v1",\s*\{\s*p_workspace_id: input\.workspaceId,\s*p_membership_id: input\.membershipId,\s*p_actor_user_id: input\.actorUserId,\s*p_token_issued_at: input\.tokenIssuedAt,\s*p_lock_token: lockToken/u,
  /"claim_workspace_staff_auth_lifecycle_v1",\s*\{\s*p_workspace_id: input\.workspaceId,\s*p_membership_id: input\.membershipId,\s*p_action: input\.action,\s*p_actor_user_id: input\.actorUserId,\s*p_token_issued_at: input\.tokenIssuedAt,\s*p_lock_token: input\.lockToken/u,
  /"complete_workspace_staff_auth_lifecycle_v1",\s*\{\s*p_workspace_id: input\.workspaceId,\s*p_membership_id: input\.membershipId,\s*p_action: input\.action,\s*p_actor_user_id: input\.actorUserId,\s*p_token_issued_at: input\.tokenIssuedAt,\s*p_lock_token: input\.lockToken/u,
  /"update_workspace_staff_role_v1", \{\s*p_workspace_id: input\.workspaceId,\s*p_membership_id: input\.membershipId,\s*p_role: input\.role,\s*p_actor_user_id: input\.actorUserId,\s*p_token_issued_at: input\.tokenIssuedAt/u,
  /"transfer_workspace_owner_v1", \{\s*p_workspace_id: input\.workspaceId,\s*p_membership_id: input\.membershipId,\s*p_actor_user_id: input\.actorUserId,\s*p_token_issued_at: input\.tokenIssuedAt/u,
  /"begin_workspace_staff_password_account_v1",\s*\{\s*p_workspace_id: input\.workspaceId,\s*p_email: input\.email,\s*p_full_name: input\.fullName,\s*p_role: input\.role,\s*p_actor_user_id: input\.actorUserId,\s*p_token_issued_at: input\.tokenIssuedAt/u,
  /"claim_workspace_staff_password_delivery_v1",\s*\{\s*p_workspace_id: input\.workspaceId,\s*p_membership_id: input\.membershipId,\s*p_actor_user_id: input\.actorUserId,\s*p_token_issued_at: input\.tokenIssuedAt,\s*p_lock_token: input\.lockToken/u,
  /"finalize_workspace_staff_password_account_v1",\s*\{\s*p_workspace_id: input\.workspaceId,\s*p_membership_id: input\.membershipId,\s*p_actor_user_id: input\.actorUserId,\s*p_token_issued_at: input\.tokenIssuedAt,\s*p_lock_token: input\.lockToken,\s*p_auth_user_id: input\.authUserId/u,
  /"cancel_workspace_staff_password_account_v1",\s*\{\s*p_workspace_id: input\.workspaceId,\s*p_membership_id: input\.membershipId,\s*p_actor_user_id: input\.actorUserId,\s*p_token_issued_at: input\.tokenIssuedAt,\s*p_lock_token: input\.lockToken/u,
]) {
  assert.match(source, edgeCall, 'Edge RPC argument map must match the SQL contract')
}

const passwordSqlContracts = [
  ['begin_workspace_staff_password_account_v1', 'p_workspace_id UUID, p_email TEXT, p_full_name TEXT, p_role TEXT, p_actor_user_id UUID, p_token_issued_at BIGINT', 'UUID, TEXT, TEXT, TEXT, UUID, BIGINT'],
  ['claim_workspace_staff_password_delivery_v1', 'p_workspace_id UUID, p_membership_id UUID, p_actor_user_id UUID, p_token_issued_at BIGINT, p_lock_token UUID', 'UUID, UUID, UUID, BIGINT, UUID'],
  ['finalize_workspace_staff_password_account_v1', 'p_workspace_id UUID, p_membership_id UUID, p_actor_user_id UUID, p_token_issued_at BIGINT, p_lock_token UUID, p_auth_user_id UUID', 'UUID, UUID, UUID, BIGINT, UUID, UUID'],
  ['cancel_workspace_staff_password_account_v1', 'p_workspace_id UUID, p_membership_id UUID, p_actor_user_id UUID, p_token_issued_at BIGINT, p_lock_token UUID', 'UUID, UUID, UUID, BIGINT, UUID'],
]

for (const [name, namedSignature, typeSignature] of passwordSqlContracts) {
  assert.match(
    passwordMigration,
    sqlPattern(`CREATE OR REPLACE FUNCTION public.${name}( ${namedSignature} )`),
    `${name} SQL named signature must match Edge`,
  )
  assert.match(
    passwordMigration,
    sqlPattern(`REVOKE ALL ON FUNCTION public.${name}( ${typeSignature} ) FROM PUBLIC, anon, authenticated, service_role;`),
    `${name} must be revoked before its narrow grant`,
  )
  assert.match(
    passwordMigration,
    sqlPattern(`GRANT EXECUTE ON FUNCTION public.${name}( ${typeSignature} ) TO service_role;`),
    `${name} must be service-role-only`,
  )
}

const ownerPasswordSqlContracts = [
  ['claim_workspace_staff_password_reset_v1', 'p_workspace_id UUID, p_membership_id UUID, p_actor_user_id UUID, p_token_issued_at BIGINT, p_attempt_id UUID, p_execution_id UUID', 'UUID, UUID, UUID, BIGINT, UUID, UUID'],
  ['cancel_workspace_staff_password_reset_v1', 'p_workspace_id UUID, p_membership_id UUID, p_actor_user_id UUID, p_token_issued_at BIGINT, p_attempt_id UUID, p_execution_id UUID', 'UUID, UUID, UUID, BIGINT, UUID, UUID'],
  ['complete_workspace_staff_password_reset_v1', 'p_workspace_id UUID, p_membership_id UUID, p_actor_user_id UUID, p_token_issued_at BIGINT, p_attempt_id UUID, p_execution_id UUID, p_credential_version BIGINT', 'UUID, UUID, UUID, BIGINT, UUID, UUID, BIGINT'],
]

for (const [name, namedSignature, typeSignature] of ownerPasswordSqlContracts) {
  assert.match(
    ownerPasswordMigration,
    sqlPattern(`CREATE OR REPLACE FUNCTION public.${name}( ${namedSignature} )`),
    `${name} SQL named signature must match Edge`,
  )
  assert.match(
    ownerPasswordMigration,
    sqlPattern(`REVOKE ALL ON FUNCTION public.${name}( ${typeSignature} ) FROM PUBLIC, anon, authenticated, service_role;`),
    `${name} must be revoked before its narrow grant`,
  )
  assert.match(
    ownerPasswordMigration,
    sqlPattern(`GRANT EXECUTE ON FUNCTION public.${name}( ${typeSignature} ) TO service_role;`),
    `${name} must be service-role-only`,
  )
}

const sqlContracts = [
  ['workspace_staff_list_v1', 'p_workspace_id UUID, p_actor_user_id UUID, p_token_issued_at BIGINT', 'UUID, UUID, BIGINT'],
  ['begin_workspace_staff_invite_v1', 'p_workspace_id UUID, p_email TEXT, p_full_name TEXT, p_role TEXT, p_actor_user_id UUID, p_token_issued_at BIGINT', 'UUID, TEXT, TEXT, TEXT, UUID, BIGINT'],
  ['claim_workspace_staff_invite_delivery_v1', 'p_workspace_id UUID, p_membership_id UUID, p_actor_user_id UUID, p_token_issued_at BIGINT, p_lock_token UUID', 'UUID, UUID, UUID, BIGINT, UUID'],
  ['find_workspace_staff_invite_auth_user_v1', 'p_workspace_id UUID, p_membership_id UUID, p_actor_user_id UUID, p_token_issued_at BIGINT, p_lock_token UUID', 'UUID, UUID, UUID, BIGINT, UUID'],
  ['finalize_workspace_staff_invite_v1', 'p_workspace_id UUID, p_membership_id UUID, p_actor_user_id UUID, p_token_issued_at BIGINT, p_lock_token UUID, p_auth_user_id UUID', 'UUID, UUID, UUID, BIGINT, UUID, UUID'],
  ['revoke_workspace_staff_account_v1', 'p_workspace_id UUID, p_membership_id UUID, p_actor_user_id UUID, p_token_issued_at BIGINT, p_lock_token UUID', 'UUID, UUID, UUID, BIGINT, UUID'],
  ['claim_workspace_staff_auth_lifecycle_v1', 'p_workspace_id UUID, p_membership_id UUID, p_action TEXT, p_actor_user_id UUID, p_token_issued_at BIGINT, p_lock_token UUID', 'UUID, UUID, TEXT, UUID, BIGINT, UUID'],
  ['complete_workspace_staff_auth_lifecycle_v1', 'p_workspace_id UUID, p_membership_id UUID, p_action TEXT, p_actor_user_id UUID, p_token_issued_at BIGINT, p_lock_token UUID', 'UUID, UUID, TEXT, UUID, BIGINT, UUID'],
  ['update_workspace_staff_role_v1', 'p_workspace_id UUID, p_membership_id UUID, p_role TEXT, p_actor_user_id UUID, p_token_issued_at BIGINT', 'UUID, UUID, TEXT, UUID, BIGINT'],
  ['transfer_workspace_owner_v1', 'p_workspace_id UUID, p_membership_id UUID, p_actor_user_id UUID, p_token_issued_at BIGINT', 'UUID, UUID, UUID, BIGINT'],
]

for (const [name, namedSignature, typeSignature] of sqlContracts) {
  assert.match(
    migration,
    sqlPattern(`CREATE OR REPLACE FUNCTION public.${name}( ${namedSignature} )`),
    `${name} SQL named signature must match Edge`,
  )
  assert.match(
    migration,
    sqlPattern(`REVOKE ALL ON FUNCTION public.${name}( ${typeSignature} ) FROM PUBLIC, anon, authenticated;`),
    `${name} must not be browser-callable`,
  )
  assert.match(
    migration,
    sqlPattern(`GRANT EXECUTE ON FUNCTION public.${name}( ${typeSignature} ) TO service_role;`),
    `${name} must be service-role-only`,
  )
}

for (const parameter of [
  'p_workspace_id: input.workspaceId',
  'p_actor_user_id: input.actorUserId',
  'p_token_issued_at: input.tokenIssuedAt',
]) {
  assert.match(source, new RegExp(parameter.replaceAll('.', '\\.'), 'u'))
}

assert.match(source, /const lockToken = crypto\.randomUUID\(\)/u)
assert.match(source, /"release_workspace_invite_delivery_claim"/u)
assert.match(source, /admin\.auth\.admin[\s\S]*?\.inviteUserByEmail/u)
assert.match(source, /import \{ generateTemporaryPassword \} from "\.\.\/_shared\/workspaceCredentials\.ts"/u)
assert.match(source, /const temporaryPassword = generateTemporaryPassword\(\)/u)
assert.match(source, /admin\.auth\.admin\.createUser\(\{[\s\S]*?password: temporaryPassword,[\s\S]*?email_confirm: true/u)
assert.match(source, /workspace_provisioning_method: "admin_temporary_password"/u)
assert.match(source, /workspace_password_change_required: true/u)
assert.match(source, /workspace_credential_version: 1/u)
assert.match(source, /workspace_credential_attempt_id: lockToken/u)
assert.match(source, /temporary_password: issued\.temporaryPassword/u)
assert.match(source, /action === "create_password"/u)
assert.match(source, /action === "retry_password"/u)
assert.match(source, /action === "reset_password"/u)
assert.match(source, /const temporaryPassword = generateTemporaryPassword\(\)[\s\S]*?password: temporaryPassword, app_metadata: nextMetadata/u)
assert.match(source, /workspace_password_change_required: true/u)
assert.match(source, /"complete_workspace_staff_password_reset_v1"/u)
assert.match(ownerPasswordMigration, /'reset_password'/u)
assert.match(ownerPasswordMigration, /claim_kind = 'staff_password_reset'/u)
assert.match(ownerPasswordMigration, /status = 'invited',[\s\S]*?password_change_required = true/u)
assert.doesNotMatch(ownerPasswordMigration, /temporary_password\s+(?:TEXT|VARCHAR)/iu)
assert.match(source, /capabilities\.can_generate_password \?\? false/u)
assert.match(source, /capabilities\.can_manage_branding \?\? false/u)
assert.match(source, /capabilities\.can_manage_client_branding \?\? false/u)
assert.match(source, /capabilities\.can_manage_workspace_name \?\? false/u)
assert.match(source, /action === "update_logo"/u)
assert.match(source, /action === "remove_logo"/u)
assert.match(source, /action === "update_brand"/u)
assert.match(source, /action === "update_workspace_name"/u)
assert.match(source, /"set_workspace_client_brand_v1", \{\s*p_workspace_id: input\.workspaceId,\s*p_expected_brand_updated_at: input\.expectedBrandUpdatedAt,\s*p_client_brand_name: input\.clientBrandName,\s*p_client_brand_primary_color: input\.primaryColor,\s*p_client_brand_accent_color: input\.accentColor,\s*p_actor_user_id: input\.actorUserId,\s*p_token_issued_at: input\.tokenIssuedAt/u)
assert.match(source, /"set_workspace_name_v1", \{\s*p_workspace_id: input\.workspaceId,\s*p_expected_updated_at: input\.expectedUpdatedAt,\s*p_workspace_name: input\.workspaceName,\s*p_actor_user_id: input\.actorUserId,\s*p_token_issued_at: input\.tokenIssuedAt/u)
assert.match(source, /function schemaObjectUnavailable\([\s\S]*?PGRST202[\s\S]*?PGRST204/u)
assert.match(source, /const canManageWorkspaceBranding = staff\.capabilities\.can_generate_password/u)
assert.match(source, /function requireWorkspaceManager\([\s\S]*?WORKSPACE_MANAGER_REQUIRED/u)
assert.match(source, /requireWorkspaceManager\(staff\)/u)
assert.match(source, /\.from\("workspaces"\)[\s\S]*?\.update\(\{ name: input\.workspaceName \}\)[\s\S]*?\.eq\("updated_at", input\.expectedUpdatedAt\)/u)
assert.match(source, /\.from\("workspace_audit_log"\)\.insert\(\{[\s\S]*?action: "workspace\.branding\.client_identity_updated"/u)
assert.match(source, /parseJsonObject\(req, MAX_WORKSPACE_LOGO_REQUEST_BYTES\)/u)
assert.match(source, /MAX_WORKSPACE_LOGO_BYTES = 2 \* 1024 \* 1024/u)
assert.match(source, /"image\/jpeg": "jpg"[\s\S]*?"image\/png": "png"[\s\S]*?"image\/webp": "webp"/u)
assert.match(source, /\.from\(WORKSPACE_LOGO_BUCKET\)[\s\S]*?\.upload\(logoPath, image\.bytes/u)
assert.match(source, /cacheControl: "31536000"[\s\S]*?upsert: false/u)
assert.match(source, /await removeWorkspaceLogoObject\(admin, logoPath\)[\s\S]*?throw error/u)
assert.match(source, /currentBranding\.logo_path !== expectedLogoPath/u)
assert.match(passwordMigration, /'can_generate_password', actor_role IN/u)
assert.match(brandingMigration, /'workspace-logos',[\s\S]*?true,[\s\S]*?2097152/u)
assert.match(brandingMigration, /ARRAY\['image\/jpeg', 'image\/png', 'image\/webp'\]/u)
assert.match(brandingMigration, /workspace\.logo_path IS NOT DISTINCT FROM p_expected_logo_path/u)
assert.match(brandingMigration, /workspace\.branding\.logo_updated/u)
assert.match(brandingMigration, /workspace\.branding\.logo_removed/u)
assert.match(clientBrandingMigration, /ADD COLUMN IF NOT EXISTS client_brand_name TEXT/u)
assert.match(clientBrandingMigration, /client_brand_primary_color TEXT NOT NULL DEFAULT '#0D1B2A'/u)
assert.match(clientBrandingMigration, /client_brand_accent_color TEXT NOT NULL DEFAULT '#C7794F'/u)
assert.match(
  clientBrandingMigration,
  sqlPattern('CREATE OR REPLACE FUNCTION public.set_workspace_client_brand_v1( p_workspace_id UUID, p_expected_brand_updated_at TIMESTAMPTZ, p_client_brand_name TEXT, p_client_brand_primary_color TEXT, p_client_brand_accent_color TEXT, p_actor_user_id UUID, p_token_issued_at BIGINT )'),
)
assert.match(clientBrandingMigration, /actor_role NOT IN \('owner', 'admin', 'platform_admin'\)/u)
assert.match(clientBrandingMigration, /workspace\.branding\.client_identity_updated/u)
assert.match(
  clientBrandingMigration,
  sqlPattern('REVOKE ALL ON FUNCTION public.set_workspace_client_brand_v1( UUID, TIMESTAMPTZ, TEXT, TEXT, TEXT, UUID, BIGINT ) FROM PUBLIC, anon, authenticated, service_role;'),
)
assert.match(
  clientBrandingMigration,
  sqlPattern('GRANT EXECUTE ON FUNCTION public.set_workspace_client_brand_v1( UUID, TIMESTAMPTZ, TEXT, TEXT, TEXT, UUID, BIGINT ) TO service_role;'),
)
assert.match(
  workspaceNameMigration,
  sqlPattern('CREATE OR REPLACE FUNCTION public.set_workspace_name_v1( p_workspace_id UUID, p_expected_updated_at TIMESTAMPTZ, p_workspace_name TEXT, p_actor_user_id UUID, p_token_issued_at BIGINT )'),
)
assert.match(workspaceNameMigration, /actor_role NOT IN \('owner', 'admin', 'platform_admin'\)/u)
assert.match(workspaceNameMigration, /workspace\.identity\.name_updated/u)
assert.match(
  workspaceNameMigration,
  sqlPattern('REVOKE ALL ON FUNCTION public.set_workspace_name_v1( UUID, TIMESTAMPTZ, TEXT, UUID, BIGINT ) FROM PUBLIC, anon, authenticated, service_role;'),
)
assert.match(
  workspaceNameMigration,
  sqlPattern('GRANT EXECUTE ON FUNCTION public.set_workspace_name_v1( UUID, TIMESTAMPTZ, TEXT, UUID, BIGINT ) TO service_role;'),
)
assert.doesNotMatch(source, /console\.[a-z]+\([^\n]*temporaryPassword/u)
assert.match(source, /data: \{[\s\S]*?workspace_id: membership\.workspace_id,[\s\S]*?workspace_membership_id: membership\.id/u)
assert.match(source, /app_metadata: \{[\s\S]*?workspace_id: membership\.workspace_id,[\s\S]*?workspace_membership_id: membership\.id/u)
assert.match(source, /markerMatches\(data\.user\.app_metadata, membership\)/u)
assert.match(source, /const safeUntrustedInviteMarker = allowInviteMarker &&[\s\S]*?Boolean\(data\.user\.invited_at\)[\s\S]*?!data\.user\.confirmed_at[\s\S]*?!data\.user\.last_sign_in_at/u)
assert.match(source, /admin\.auth\.admin\.deleteUser\(authUserId\)/u)
assert.match(source, /ban_duration: desiredStatus === "suspended" \? "876000h" : "none"/u)
assert.doesNotMatch(source, /reconcile_active|reconcile_suspended/u)
assert.match(source, /"transfer_workspace_owner_v1", \{[\s\S]*?p_membership_id: input\.membershipId/u)
assert.match(source, /message\.includes\("active selected workspace"\)/u)
assert.match(source, /message\.includes\("auth identity is not ready"\)/u)
assert.match(source, /\["22023", "23505", "42501", "55000", "55P03", "P0002"\]\.includes/u)
assert.match(source, /let sawTransportUncertainty = false/u)
assert.match(source, /if \(sawTransportUncertainty\) break;[\s\S]*?sawTransportUncertainty = true/u)
assert.match(source, /if \(!sawTransportUncertainty && notReadyResponses === 2\) return null/u)
assert.match(source, /"INVITE_FINALIZE_UNCERTAIN"[\s\S]*?requires operator review/u)
assert.match(source, /error\.code === "INVITE_FINALIZE_UNCERTAIN"[\s\S]*?throw error/u)
assert.match(migration, /RAISE EXCEPTION 'workspace staff invitation Auth identity is not ready'/u)
assert.ok(
  migration.indexOf("workspace staff invitation Auth identity is not ready") <
    migration.indexOf("workspace staff invitation Auth identity is unsafe"),
  'transient missing Auth markers must be distinguished before unsafe identity mismatches',
)

const publicMemberProjection = source.match(
  /function memberDto[\s\S]*?return \{([\s\S]*?)\n  \};\n\}/u,
)?.[1]
assert.ok(publicMemberProjection, 'memberDto must use an explicit public projection')
for (const key of [
  'id',
  'email',
  'full_name',
  'role',
  'status',
  'setup_method',
  'invited_at',
  'invite_expires_at',
  'accepted_at',
  'suspended_at',
  'pending_review',
  'allowed_actions',
]) {
  assert.match(publicMemberProjection, new RegExp(`\\b${key}\\b`, 'u'))
}
for (const forbidden of [
  'user_id',
  'workspace_id',
  'lock_token',
  'actor_user_id',
  'workspace_access_not_before_epoch',
  'provisioning_method',
  'password_change_required',
]) {
  assert.doesNotMatch(
    publicMemberProjection,
    new RegExp(`\\b${forbidden}\\b`, 'u'),
    `public staff DTO must exclude ${forbidden}`,
  )
}

assert.match(config, /\[functions\.manage-workspace-staff\]\s+verify_jwt = true/u)

// --- Member-avatar surface (added 2026-08-07 after the settings audit) ---
// The whole avatar surface was previously unpinned.
const avatarMigration = readFileSync(
  'supabase/migrations/20260807000500_settings_audit_hardening.sql',
  'utf8',
)
// The RPC is the entire authorization gate for the avatar actions, so it must
// stay service-role only, and the write must be blocked before authorization
// by an active-membership probe (no arbitrary cross-tenant bucket writes).
assert.match(
  avatarMigration,
  /REVOKE ALL ON FUNCTION public\.set_membership_avatar_v1\(UUID, TEXT, TEXT, UUID, BIGINT\)\s*\n\s*FROM PUBLIC, anon, authenticated, service_role;/u,
  'set_membership_avatar_v1 must be revoked from anon/authenticated',
)
// The forced-password-change wall the avatar RPC previously skipped.
assert.match(
  avatarMigration,
  /membership_provisioning = 'admin_temporary_password'\s*\n\s*AND COALESCE\(membership_password_change, FALSE\)/u,
  'the avatar RPC must enforce the forced-password-change wall',
)
// The avatar_path shape/pairing CHECK, matching the logo column.
assert.match(avatarMigration, /workspace_memberships_avatar_state_check/u)
// Buckets are no longer publicly enumerable.
assert.match(avatarMigration, /DROP POLICY IF EXISTS workspace_logos_public_read ON storage\.objects;/u)
assert.match(avatarMigration, /DROP POLICY IF EXISTS member_avatars_public_read ON storage\.objects;/u)
// The edge action authorizes with an active-membership probe BEFORE the
// service-role upload — no arbitrary cross-tenant bucket writes.
assert.match(source, /const \{ data: avatarMembership \} = await admin[\s\S]{0,200}?\.eq\("status", "active"\)/u)
assert.match(source, /if \(!avatarMembership\) \{[\s\S]{0,160}?WORKSPACE_ACCESS_REQUIRED/u)
assert.ok(
  source.indexOf('if (!avatarMembership)') < source.indexOf('.upload(avatarPath'),
  'update_avatar must probe active membership before uploading',
)

// The list response must carry booking_embed_url, or the settings box loads
// empty and a saved link can never be cleared (Save disables on an empty box).
assert.match(source, /booking_embed_url: branding\.booking_embed_url,/u)
assert.match(source, /booking_embed_url: string \| null;/u)
// The booking-link audit records the URL served, for incident scoping.
assert.match(source, /metadata: \{ booking_embed_url: rawBookingUrl \|\| null \}/u)

process.stdout.write('Workspace Staff Edge contract checks passed\n')

// Platform access is anchored to the caller's membership ON THE DEFAULT
// WORKSPACE, not to their having exactly one membership anywhere. The stricter
// form made platform admin mutually exclusive with owning a workspace: a
// sub-agency owner added to the default workspace held two active memberships
// and every workspace call 403'd. public.is_platform_admin_identity has always
// joined to the default workspace instead of counting, so this keeps the
// TypeScript gate from being stricter than the SQL one.
assert.match(workspaceAuth, /\.eq\('workspaces\.is_default', true\)/u)
// Exactly one is still required — two memberships on the single default
// workspace is ambiguous data with no knowable identity to anchor to.
assert.match(workspaceAuth, /homeMembershipData\.length !== 1/u)
// The path is unreachable unless the caller is already a platform admin by the
// SQL definition, so widening the anchor cannot grant anyone new access.
assert.match(workspaceAuth, /if \(!context\.platformAdmin \|\| workspace\.is_default\) \{/u)
// Defence in depth: the anchor workspace is re-checked explicitly after the
// join, so a filter change alone cannot admit a non-default workspace.
assert.match(workspaceAuth, /homeWorkspaceData\.is_default !== true/u)
// On the default workspace a platform admin is always also a member, so the
// membership role must not hide platform access there: an admin or member
// seat resolves to platform_admin (an owner stays owner), matching
// public.workspace_settings_actor_role_v1.
assert.match(
  workspaceAuth,
  /role: memberWorkspaceRole\(targetMembership\.role, workspace\.is_default, context\.platformAdmin\)/u,
)
// The portal-password routine must agree with that gate on the default
// workspace, or the Edge check passes and set/clear fail underneath it.
const platformAdminPortalPasswordMigration = readFileSync(
  'supabase/migrations/20261204000100_platform_admin_default_portal_password.sql',
  'utf8',
)
assert.match(
  platformAdminPortalPasswordMigration,
  /membership\.role = 'owner'\s+OR public\.is_platform_admin_identity\(p_actor_user_id, actor_email\)/u,
)
assert.match(
  platformAdminPortalPasswordMigration,
  /p_token_issued_at >= membership\.workspace_access_not_before_epoch/u,
)
assert.match(
  platformAdminPortalPasswordMigration,
  /GRANT EXECUTE ON FUNCTION public\.manage_client_portal_password\(\s+UUID, UUID, TEXT, TEXT, UUID, BIGINT\s+\) TO service_role;/u,
)

// One booking link per workspace, pasted in settings, offered to every
// prospect dashboard that has no call-to-action of its own.
const bookingMigration = readFileSync(
  'supabase/migrations/20260728002000_workspace_booking_link.sql',
  'utf8',
)
const prospectPublic = readFileSync('supabase/functions/get-prospect-dashboard/index.ts', 'utf8')
const prospectView = readFileSync('src/pages/prospect/ProspectView.tsx', 'utf8')
const schedulerEmbed = readFileSync('src/lib/schedulerEmbed.ts', 'utf8')

assert.match(bookingMigration, /ADD COLUMN IF NOT EXISTS booking_embed_url TEXT/u)
// https only at the column, so a link that cannot be framed never gets saved.
assert.match(bookingMigration, /booking_embed_url ~ '\^https:/u)
assert.match(bookingMigration, /CREATE OR REPLACE FUNCTION public\.set_workspace_booking_link_v1/u)
assert.match(bookingMigration, /actor_role NOT IN \('owner', 'admin', 'platform_admin'\)/u)
// Never the default platform workspace, like every other workspace setting.
assert.match(bookingMigration, /AND NOT workspace\.is_default/u)
assert.match(bookingMigration, /REVOKE ALL ON FUNCTION public\.set_workspace_booking_link_v1\(UUID, TEXT, UUID, BIGINT\)\s*\n\s*FROM PUBLIC, anon, authenticated;/u)

// A workspace without a booking link is the normal case, not a malformed
// response. Reading it as non-nullable made every settings load 500.
for (const call of source.matchAll(/booking_embed_url: responseText\(([^\n]*)\)/gu)) {
  assert.match(
    call[1],
    /,\s*true$/u,
    'the booking link must be read as nullable, or settings breaks for every workspace that has not set one',
  )
}

assert.match(source, /action === "update_booking_link"/u)
assert.match(source, /requireWorkspaceManager\(staff\)[\s\S]{0,400}set_workspace_booking_link_v1/u)
assert.match(prospectPublic, /booking_embed_url/u)
assert.match(prospectPublic, /startsWith\('https:\/\/'\)/u)

// Only schedulers that publish an embed are framed; every other link still
// works as a button rather than being refused.
assert.match(schedulerEmbed, /const EMBEDDABLE_HOSTS = new Set\(\[/u)
// A scheduler's "embed code" is a block of script, so that is what gets
// pasted. The link is taken out of it rather than the paste refused.
assert.match(schedulerEmbed, /export function bookingLinkFromPaste\(/u)
assert.match(schedulerEmbed, /calLink\\s\*:/u)
assert.match(schedulerEmbed, /const EMBED_ASSET =/u)
const staffPage = readFileSync('src/pages/app/WorkspaceStaff.tsx', 'utf8')
// The field lives in the Email & booking section and waits for the review;
// what is saved is the link taken out of the paste, never the pasted script.
const bookingSection = readFileSync('src/components/workspace/settings/EmailBookingSection.tsx', 'utf8')
const draftFields = readFileSync('src/components/workspace/settings/settingsDraftFields.ts', 'utf8')
const settingsDraft = readFileSync('src/components/workspace/settings/useSettingsDraft.ts', 'utf8')
assert.match(staffPage, /<EmailBookingSection/u)
assert.match(bookingSection, /Booking link or embed code/u)
assert.match(draftFields, /bookingLink: \(value\) => bookingLinkFromPaste\(value\) \?\? value\.trim\(\)/u)
assert.match(settingsDraft, /updateWorkspaceBookingLink\(workspaceId, /u)
assert.match(schedulerEmbed, /url\.protocol === 'https:'/u)
// The scheduler frames itself when there is one to frame — and not onto a
// dashboard whose operator asked for no call to action at all.
assert.match(prospectView, /bookingEmbedUrl && dashboard\.cta_type !== 'none' && \(/u)
assert.match(prospectView, /sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox"/u)
// The embed spans the section, under the copy: a scheduler beside a paragraph
// is too narrow to pick a time in.
assert.match(prospectView, /lg:col-span-2/u)
assert.match(prospectView, /Open the scheduler in a new tab/u)

// The default platform workspace runs real clients, so it holds the same
// settings surface as a tenant workspace: name, client-facing brand, logo, and
// booking link. The opening is narrow on purpose.
const defaultWorkspaceSettings = readFileSync(
  'supabase/migrations/20260728002100_default_workspace_settings.sql',
  'utf8',
)
assert.match(
  defaultWorkspaceSettings,
  /CREATE OR REPLACE FUNCTION public\.workspace_settings_actor_role_v1\(/u,
)
// A private workspace is authorized exactly as before — the settings gate
// delegates rather than reimplementing the staff rules.
assert.match(
  defaultWorkspaceSettings,
  /IF NOT workspace_is_default THEN\s+RETURN public\.workspace_staff_actor_role_v1\(/u,
)
// Platform admin is decided by admin_users plus an active default-workspace
// membership, never by the role that membership happens to carry.
assert.match(
  defaultWorkspaceSettings,
  /IF public\.is_platform_admin_identity\(p_actor_user_id, actor_email\) THEN\s+RETURN 'platform_admin';/u,
)

// Every settings entry point moves to the new gate...
for (const settingsFunction of [
  'workspace_staff_list_v1',
  'set_workspace_name_v1',
  'set_workspace_logo_v1',
  'set_workspace_client_brand_v1',
  'set_workspace_booking_link_v1',
]) {
  const body = defaultWorkspaceSettings.slice(
    defaultWorkspaceSettings.indexOf(`CREATE OR REPLACE FUNCTION public.${settingsFunction}(`),
  )
  const scoped = body.slice(0, body.indexOf('\n$$;'))
  assert.ok(
    scoped.includes('public.workspace_settings_actor_role_v1('),
    `${settingsFunction} must authorize through the settings gate`,
  )
  // ...and stops repeating the predicate that shut the default workspace out.
  assert.ok(
    !scoped.includes('NOT workspace.is_default'),
    `${settingsFunction} must not exclude the default workspace`,
  )
}

// Staff MUTATIONS stay closed to it. enforce_private_workspace_staff_invariants
// skips the default workspace, so there is no last-owner protection there, and
// platform admin identity is anchored on an active membership in it: removing
// the wrong row would take away the access that authorizes removing it.
assert.doesNotMatch(
  defaultWorkspaceSettings,
  /FUNCTION public\.(begin_workspace_staff_invite_v1|workspace_staff_update_role_v1|workspace_staff_transfer_owner_v1)\(/u,
)
// The roster the default workspace serves carries no action at all, so the page
// never offers a button whose mutation would be refused underneath it.
assert.match(defaultWorkspaceSettings, /WHEN workspace_is_default THEN '\[\]'::JSONB/u)
assert.match(defaultWorkspaceSettings, /'can_update_roles', NOT workspace_is_default/u)
assert.match(defaultWorkspaceSettings, /'can_transfer_owner', NOT workspace_is_default/u)

// The edge function refuses a default-workspace response that claims otherwise.
assert.match(source, /const isDefaultWorkspace = workspace\.is_default === true;/u)
assert.match(
  source,
  /isDefaultWorkspace &&\s+\(inviteRoles\.length > 0 \|\|[\s\S]*?allowed_actions\.length > 0\)\)/u,
)
// Exactly one live owner mirrors a private-workspace invariant the database
// does not apply to the default workspace, so the assertion follows it.
assert.match(source, /!isDefaultWorkspace && members\.filter\(/u)
// The branding read and the name fallback no longer exclude it.
assert.doesNotMatch(source, /\.eq\("is_default", false\)/u)

// The settings page is reached on the default workspace, and says where the
// platform operator accounts are actually managed.
const settingsEntry = readFileSync('src/pages/app/MyWorkspaceSettings.tsx', 'utf8')
assert.match(settingsEntry, /isPlatformAdmin && workspace\?\.is_default/u)
assert.match(staffPage, /const platformRoster = data\?\.workspace\.is_default === true/u)
assert.match(staffPage, /\/app\/manage-workspaces/u)

// The roster parser must admit every provisioning method the database can
// store. It knew two of the three, and the third — 'platform_bootstrap', which
// the default workspace's own memberships were backfilled with — made the
// settings page answer 500 the moment that workspace was first served. Derive
// the list from the constraint instead of restating it, so the next value added
// in SQL fails here rather than in production.
const manualAccountsMigration = readFileSync(
  'supabase/migrations/20260721000100_manual_workspace_accounts.sql',
  'utf8',
)
const provisioningCheck = manualAccountsMigration.match(
  /workspace_memberships_provisioning_method_check CHECK \(\s*provisioning_method IN \(([\s\S]*?)\)\s*\)/u,
)
assert.ok(provisioningCheck, 'provisioning_method CHECK constraint not found')
const allowedProvisioningMethods = [...provisioningCheck[1].matchAll(/'([a-z_]+)'/gu)]
  .map((match) => match[1])
assert.deepEqual(
  allowedProvisioningMethods,
  ['platform_bootstrap', 'email_invite', 'admin_temporary_password'],
)
const provisioningEnum = source.match(/const PROVISIONING_METHODS = \[([\s\S]*?)\] as const;/u)
assert.ok(provisioningEnum, 'PROVISIONING_METHODS not found in the edge function')
for (const method of allowedProvisioningMethods) {
  assert.match(provisioningEnum[1], new RegExp(`"${method}"`, 'u'))
}
// Admitting it is a read-only widening: every mutation still demands an invite
// or a temporary password by name, so a bootstrapped row reaches none of them.
assert.match(source, /membership\.provisioning_method !== "email_invite"/u)
assert.match(source, /membership\.provisioning_method !== "admin_temporary_password"/u)

// The frontend carries the same three values — in the type AND in the array
// that actually runs. Widening only the type left the client rejecting the
// roster the edge function had just been fixed to serve: the annotation
// `WorkspaceStaffSetupMethod[]` accepts a subset, so nothing failed to compile.
const staffService = readFileSync('src/services/workspaceStaff.ts', 'utf8')
const setupMethodType = staffService.match(
  /export type WorkspaceStaffSetupMethod = ([^\n]+)/u,
)
assert.ok(setupMethodType, 'WorkspaceStaffSetupMethod not found')
const setupMethodConst = staffService.match(
  /const SETUP_METHODS: WorkspaceStaffSetupMethod\[\] = \[([^\]]*)\]/u,
)
assert.ok(setupMethodConst, 'SETUP_METHODS not found')
for (const method of allowedProvisioningMethods) {
  assert.match(setupMethodType[1], new RegExp(`'${method}'`, 'u'))
  assert.match(setupMethodConst[1], new RegExp(`'${method}'`, 'u'))
}

// A rejected response names the failing check in the logs. Every validator
// raised one indistinguishable message, so an invalid roster could not be told
// from invalid branding without querying the database by hand.
assert.match(source, /function invalidRpcResponse\(where\?: string\): never \{/u)
assert.match(source, /console\.error\(`\[manage-workspace-staff\] invalid RPC response: \$\{where\}`\)/u)
assert.match(source, /"member\.setup_method",/u)

// Billing: a saved card is Stripe's answer, with a lot bought by a real
// payment as the fallback. Any stripe:… ledger key no longer counts, because
// free checkouts and reversals carry it with no card behind them.
assert.doesNotMatch(source, /\.like\("idempotency_key", "stripe:%"\)/u)
assert.match(source, /async function stripeHasSavedCard\(customerId: string\): Promise<boolean \| null>/u)
assert.match(source, /https:\/\/api\.stripe\.com\/v1\/payment_methods\?/u)
assert.match(source, /hasSavedCard = stripeAnswer === null \? Boolean\(cardProofResult\.data\) : stripeAnswer;/u)
assert.match(source, /\.eq\("source", "purchase"\)\s*\n\s*\.not\("stripe_payment_ref", "is", null\)/u)
assert.match(source, /has_saved_card: hasSavedCard,/u)
// The billing portfolio pages every read to the end, so PostgREST's row cap
// cannot truncate its totals, and any failed page fails the whole read.
const portfolio = source.slice(source.indexOf('if (action === "billing-portfolio")'), source.indexOf('if (action === "credits-ledger")'))
assert.match(source, /async function readAllPages\(/u)
assert.equal((portfolio.match(/readAllPages\(\(from, to\) => admin\.from\(/gu) ?? []).length, 6)
assert.match(portfolio, /workspacesResult\.error \|\| profilesResult\.error \|\| lotsResult\.error \|\| spendResult\.error\s*\n\s*\|\| plansResult\.error/u)

// The price a workspace pays is Stripe's, never the profile column: that one
// is a default until the first subscription event and goes stale on repricing.
const overview = source.slice(source.indexOf('if (action === "billing-overview")'), source.indexOf('if (action === "credits-grant")'))
assert.match(source, /async function stripeSubscriptionPriceCents\(subscriptionId: string\): Promise<number \| null>/u)
assert.match(overview, /subscription_price_cents: subscriptionPriceCents,/u)
assert.match(overview, /plan_base_price_cents:/u)
assert.match(overview, /plan_monthly_credit_allowance:/u)
// A trial ends: the admin-set date, otherwise TRIAL_LENGTH_DAYS after creation.
assert.match(source, /const TRIAL_LENGTH_DAYS = 14;/u)
assert.match(overview, /trial_ends_at: effectiveTrialEndsAt\(/u)
assert.match(portfolio, /trial_ends_at: effectiveTrialEndsAt\(profile\?\.trial_ends_at, workspace\.created_at\)/u)
assert.match(portfolio, /plan_monthly_credit_allowance: typeof plan\?\.monthly_credit_allowance === "number"/u)
// The table's extra columns: card on file from the purchase proof (never a
// Stripe call per row), the owner, last activity, and Stripe's price for MRR.
assert.match(portfolio, /owner_email: owners\.get\(id\) \?\? null,/u)
assert.match(portfolio, /has_saved_card: cardOnFile\.has\(id\),/u)
assert.match(portfolio, /last_active_at:/u)
assert.match(portfolio, /subscription_price_cents: subscriptionPrices\.get\(id\) \?\? null,/u)
assert.doesNotMatch(portfolio, /stripeHasSavedCard\(/u)

// Billing admin credit management. The ledger is platform-admin only, filters
// by an allowlisted type, and pages; every write says why and is audited.
const ledger = source.slice(source.indexOf('if (action === "credits-ledger")'), source.indexOf('if (action === "credits-adjust")'))
assert.match(ledger, /requireOnlyKeys\(body, \["action", "workspace_id", "type", "page"\]\)/u)
assert.match(ledger, /if \(!platformAdmin\) \{\s*\n\s*throw new HttpError\(403, "PLATFORM_ADMIN_REQUIRED"/u)
assert.match(ledger, /if \(!LEDGER_TYPES\.includes\(type\)\)/u)
assert.match(ledger, /if \(ledgerResult\.error \|\| auditResult\.error\)/u)
assert.match(source, /const LEDGER_TYPES = \["all", "grant", "removal", "allowance", "spend", "purchase", "expiry"\] as const;/u)
const adjust = source.slice(source.indexOf('if (action === "credits-adjust")'), source.indexOf('if (action === "billing-allowance-set")'))
assert.match(adjust, /requireOnlyKeys\(body, \["action", "workspace_id", "amount", "reason", "note", "adjustment_key"\]\)/u)
assert.match(adjust, /metadata: \{ amount: -amount, reason, note: adjustNote, adjustment_key: adjustmentKey \}/u)
const allowanceSet = source.slice(source.indexOf('if (action === "billing-allowance-set")'), source.indexOf('if (action === "ai-provider-set" ||'))
assert.match(allowanceSet, /const allowanceReason = requireString\(body\.reason, "reason", \{ min: 1, max: 60 \}\);/u)
assert.match(allowanceSet, /actorUserId: user\.id,/u)
assert.match(allowanceSet, /reason: allowanceReason,/u)
assert.match(source, /balance_by_expiry:/u)

// Subscription actions: platform admin only, a reason on every one, one
// action key that makes a repeat a no-op and keys every Stripe write.
const subscriptionAdmin = source.slice(source.indexOf('if (action === "subscription-admin")'), source.indexOf('if (action === "credits-ledger")'))
assert.match(subscriptionAdmin, /if \(!platformAdmin\) \{\s*\n\s*throw new HttpError\(403, "PLATFORM_ADMIN_REQUIRED"/u)
assert.match(subscriptionAdmin, /const reason = requireString\(body\.reason, "reason", \{ min: 1, max: 60 \}\);/u)
assert.match(subscriptionAdmin, /\.contains\("metadata", \{ action_key: actionKey \}\)/u)
assert.match(subscriptionAdmin, /action: "workspace\.subscription\.admin_action",/u)
assert.match(subscriptionAdmin, /actorUserId: user\.id,/u)
for (const suffix of ['plan', 'comp', 'cancel']) {
  assert.match(subscriptionAdmin, new RegExp(`\`\\$\\{actionKey\\}:${suffix}\``, 'u'))
}
assert.match(subscriptionAdmin, /ensureWorkspaceBillingCustomer\(admin, stripeRequest, workspaceId/u)
assert.match(subscriptionAdmin, /getOrCreateWorkspaceCheckout\(admin, stripeRequest,/u)
assert.doesNotMatch(subscriptionAdmin, /stripeRequest\("POST", "checkout\/sessions"/u)
assert.match(subscriptionAdmin, /if \(done && !checkoutReplay\)/u)
assert.match(subscriptionAdmin, /if \(!checkoutReplay && body\.email_owner === true\)/u)
assert.match(subscriptionAdmin, /if \(!checkoutReplay\) await writeAudit/u)
assert.match(subscriptionAdmin, /checkoutEmailOutcome\(admin, workspaceId, actionKey\)/u)
assert.match(subscriptionAdmin, /sendCheckoutEmail\(admin, \{\s*workspaceId,\s*actionKey,/u)
assert.match(subscriptionAdmin, /if \(checkoutUrl\) delete auditResult\.owner_email/u)
assert.match(subscriptionAdmin, /metadata: \{ operation, reason, note, action_key: actionKey, result: auditResult \}/u)
// Cancelling is always at period end, and a plan change is prorated.
assert.match(subscriptionAdmin, /cancel_at_period_end: "true"/u)
assert.doesNotMatch(subscriptionAdmin, /stripeRequest\("DELETE"/u)
assert.match(subscriptionAdmin, /proration_behavior: "create_prorations"/u)
// The checkout link is a bearer credential: it goes back to the admin, never into the audit log.
assert.match(subscriptionAdmin, /result = \{ plan_key: target\.plan_key, expires_at: expiresAt, emailed, owner_email: ownerEmail \|\| null \};/u)
assert.match(source, /headers\["Idempotency-Key"\] = idempotencyKey;/u)

// Extending a cancelled workspace restores access under the subscription gate.
// Execute the handler branch with its IO stubbed, including the guard that
// prevents changing a live Stripe subscription's own trial dates.
const trialActionStart = subscriptionAdmin.indexOf('if (operation === "extend_trial") {')
const trialAction = subscriptionAdmin.slice(
  trialActionStart + 'if (operation === "extend_trial") {'.length,
  subscriptionAdmin.indexOf('} else if (operation === "change_plan")', trialActionStart),
)
assert.ok(trialActionStart >= 0 && trialAction.includes('writeProfile'))
const until = new Date(Date.now() + 7 * 86_400_000).toISOString()
for (const [billingStatus, expected] of [
  ['suspended', 'trialing'], ['past_due', 'trialing'], ['trialing', 'trialing'],
  ['active', undefined], ['comped', undefined], [undefined, 'trialing'],
]) {
  const writes = []
  await runInNewContext(`(async () => { let result; ${trialAction}; return result })()`, {
    liveSubscription: false,
    profile: billingStatus ? { billing_status: billingStatus } : null,
    body: { trial_ends_at: until },
    writeProfile: async (fields) => writes.push(fields),
  })
  assert.equal(writes.length, 1)
  assert.equal(writes[0].trial_ends_at, until)
  assert.equal(writes[0].billing_status, expected, `trial extension for ${billingStatus}`)
}
await assert.rejects(runInNewContext(`(async () => { let result; ${trialAction}; return result })()`, {
  liveSubscription: true,
  HttpError: class extends Error { constructor(status, code) { super(code); this.status = status } },
}), { message: 'SUBSCRIPTION_EXISTS' })

// The webhook keeps an admin-comped workspace comped while its subscription runs out.
const subscriptionWebhook = readFileSync('supabase/functions/workspace-subscription-webhook/index.ts', 'utf8')
assert.match(subscriptionWebhook, /const keepComped = storedStatus === 'comped' && !isCreation/u)
assert.match(subscriptionWebhook, /billing_status: keepComped \? 'comped' : billingStatus,/u)
assert.match(subscriptionWebhook, /if \(keepComped\) \{/u)

// Testing a saved AI key: owner or platform admin only, the workspace's own
// stored key only (the platform key would always pass), and an outage is not
// reported as a bad key.
const aiKeys = source.slice(source.indexOf('if (action === "ai-provider-set" ||'), source.indexOf('if (action === "ai-keys-status") {'))
assert.match(aiKeys, /action === "ai-keys-test"/u)
assert.match(aiKeys, /if \(!\["owner", "platform_admin"\]\.includes\(access\.role\)\)/u)
const aiKeyTest = source.slice(source.indexOf('if (action === "ai-keys-test") {'), source.indexOf('if (action === "ai-keys-set") {'))
assert.match(aiKeyTest, /requireOnlyKeys\(body, \["action", "workspace_id", "provider"\]\)/u)
assert.match(aiKeyTest, /readStoredAiKey\(admin, workspaceId, provider\)/u)
assert.doesNotMatch(aiKeyTest, /resolveAiKey/u)
assert.match(aiKeyTest, /probeAiKeyResult\(provider, stored\.apiKey\)/u)
assert.match(aiKeyTest, /"AI_KEY_NOT_CONFIGURED"/u)
const aiKeysShared = readFileSync('supabase/functions/_shared/workspaceAiKeys.ts', 'utf8')
assert.match(aiKeysShared, /response\.status === 401 \|\| response\.status === 403 \? 'invalid' : 'unreachable'/u)

// Selecting the agency default is inside the same owner-only access boundary,
// accepts only a provider name, and records no credential in its audit metadata.
assert.match(aiKeys, /action === "ai-provider-set"/u)
assert.match(aiKeys, /requireWorkspaceFeatureAccess\(authContext, workspaceId, \{ billingRecovery: true \}\)/u)
const providerSet = source.slice(source.indexOf('if (action === "ai-provider-set") {'), source.indexOf('// Whether the saved key still works'))
assert.match(providerSet, /requireOnlyKeys\(body, \["action", "workspace_id", "provider"\]\)/u)
assert.match(providerSet, /requireProvider\(body\.provider\)/u)
assert.match(providerSet, /setWorkspaceTextAiProvider\(admin, workspaceId, provider\)/u)
assert.match(providerSet, /action: "workspace\.ai_provider\.set"[\s\S]*?metadata: \{ provider \}/u)
assert.doesNotMatch(providerSet, /api_key|apiKey|Deno\.env/u)
