import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'

import {
  errorResponse,
  HttpError,
  jsonResponse,
  optionsResponse,
  parseJsonObject,
  requireAuthenticatedUser,
  requireOnlyKeys,
  requireString,
  requireUuid,
  requireWorkspaceFeatureAccess,
  type WorkspaceFeatureAccess,
  writeAudit,
} from '../_shared/workspaceAuth.ts'
import {
  encryptGmailRefreshToken,
  exchangeGmailAuthorizationCode,
  gmailAuthorizationUrl,
  GMAIL_OAUTH_STATE_TTL_MS,
  gmailOAuthStateHash,
  googleOAuthSettings,
  newGmailOAuthState,
  releaseGmailGrant,
  retireGmailConnectionIfOrphaned,
  sendGmailTestEmail,
} from '../_shared/gmailConnection.ts'
import { validEmailAddress } from '../_shared/appEmail.ts'
import { platformOrigin } from '../_shared/workspaceOrigin.ts'

/**
 * Connects a workspace owner's Gmail so the emails their clients receive come
 * from the owner's own address rather than the platform mailbox.
 *
 *   status      who is connected, and whether this caller may change it
 *   start       the Google consent URL for a new connection
 *   complete    exchange the code Google sent back and store the grant
 *   test        send the owner one email from the connected mailbox
 *   disconnect  revoke the grant and forget it
 *
 * The owner decides this and nobody else: the connection sends mail in their
 * name from their personal mailbox. Admins may see the state, so the person
 * asked "why did that come from getonapod.com" can answer it; they cannot
 * change it. A platform administrator viewing a tenant cannot either, because
 * platform access never extends to acting as that workspace's owner.
 */
const METHODS = ['POST'] as const
const CONNECTION_COLUMNS = 'workspace_id,google_email,google_subject,refresh_token_ciphertext,refresh_token_iv,status,last_error,last_error_at,last_sent_at,connected_at,connected_by'

function canManage(access: WorkspaceFeatureAccess): boolean {
  // The default workspace is the platform's own, and its administrators hold
  // the owner's settings there (see workspaceRole.ts).
  return access.role === 'owner' || (access.role === 'platform_admin' && access.workspace.is_default === true)
}

function requireManager(access: WorkspaceFeatureAccess): void {
  if (!canManage(access)) {
    throw new HttpError(403, 'WORKSPACE_OWNER_REQUIRED', 'Only the workspace owner can connect or disconnect Gmail')
  }
}

function requireSettings() {
  const settings = googleOAuthSettings()
  if (!settings) {
    throw new HttpError(503, 'GMAIL_NOT_CONFIGURED', 'Connecting Gmail is not available yet')
  }
  return settings
}

serve(async (req) => {
  if (req.method === 'OPTIONS') return optionsResponse(req, METHODS)

  try {
    if (req.method !== 'POST') {
      throw new HttpError(405, 'METHOD_NOT_ALLOWED', 'Only POST is allowed')
    }
    const body = await parseJsonObject(req)
    const action = typeof body.action === 'string' ? body.action : ''
    const context = await requireAuthenticatedUser(req)
    const { admin, user } = context
    const workspaceId = requireUuid(body.workspace_id, 'workspace_id')
    // Seeing the connection and removing it must outlive the subscription: a
    // workspace whose plan lapsed still holds somebody's permission to send
    // from their mailbox, and they have to be able to take it back. Making a
    // new connection is a feature like any other.
    const access = await requireWorkspaceFeatureAccess(context, workspaceId, {
      billingRecovery: action === 'status' || action === 'disconnect',
    })
    if (access.role === 'member' && action !== 'disconnect') {
      throw new HttpError(403, 'WORKSPACE_MANAGER_REQUIRED', 'Workspace settings are managed by owners and admins')
    }

    if (action === 'status') {
      requireOnlyKeys(body, ['action', 'workspace_id'])
      const { data: found, error } = await admin
        .from('workspace_gmail_connections')
        .select(CONNECTION_COLUMNS)
        .eq('workspace_id', workspaceId)
        .maybeSingle()
      if (error) throw new HttpError(503, 'GMAIL_CONNECTION_UNAVAILABLE', 'The Gmail connection could not be read')
      // A connection made by somebody who no longer owns the workspace is
      // handed back here as well as at send time, so the card never shows a
      // former owner's address as the one in use.
      let row = found
      if (row && await retireGmailConnectionIfOrphaned(admin, row) === 'retired') {
        await writeAudit(admin, {
          workspaceId,
          actorUserId: null,
          action: 'workspace.gmail.retired',
          entityType: 'workspace_gmail_connection',
          entityId: workspaceId,
          metadata: { google_email: row.google_email, reason: 'connector_no_longer_owner' },
        })
        row = null
      }
      // Where a client's reply lands, so the card can say so truthfully: the
      // address set in Client branding wins over the connected mailbox.
      const { data: contact } = await admin
        .from('workspaces')
        .select('client_contact_email')
        .eq('id', workspaceId)
        .maybeSingle()
      return jsonResponse(req, METHODS, 200, {
        success: true,
        connection: {
          // False until the platform's Google OAuth client is set up.
          available: googleOAuthSettings() !== null,
          can_manage: canManage(access),
          // Google only returns the browser to this origin, so the page has to
          // start the connection from here even when it is open on a
          // workspace's own domain.
          connect_origin: platformOrigin(),
          connected: row?.status === 'connected',
          status: row?.status ?? null,
          google_email: row?.google_email ?? null,
          connected_at: row?.connected_at ?? null,
          last_error: row?.last_error ?? null,
          last_error_at: row?.last_error_at ?? null,
          // Null until the workflow has confirmed a send from this mailbox.
          last_sent_at: row?.last_sent_at ?? null,
          reply_to: validEmailAddress(contact?.client_contact_email),
          // Until Google has reviewed the app, owners meet a warning screen on
          // the way through. The card prepares them for it while this is unset.
          google_verified: Deno.env.get('GOOGLE_OAUTH_APP_VERIFIED')?.trim() === 'true',
        },
      })
    }

    if (action === 'start') {
      requireOnlyKeys(body, ['action', 'workspace_id'])
      requireManager(access)
      const settings = requireSettings()

      // A workspace sends from one mailbox. Said before the trip to Google
      // rather than after it.
      const { data: mailbox, error: mailboxError } = await admin
        .from('workspace_smtp_connections')
        .select('workspace_id')
        .eq('workspace_id', workspaceId)
        .maybeSingle()
      if (mailboxError) throw new HttpError(503, 'GMAIL_CONNECTION_UNAVAILABLE', 'The connection could not be started')
      if (mailbox) {
        throw new HttpError(409, 'MAILBOX_CONNECTED', 'This workspace sends from another mailbox. Disconnect it first to use Gmail')
      }

      // One pending attempt per person and workspace: starting again retires
      // whatever was left open, and anything expired goes with it.
      const pending = () => admin.from('workspace_gmail_oauth_states').delete().eq('workspace_id', workspaceId)
      const [{ error: clearError }, { error: expiredError }] = await Promise.all([
        pending().eq('user_id', user.id),
        pending().lt('expires_at', new Date().toISOString()),
      ])
      if (clearError || expiredError) {
        throw new HttpError(503, 'GMAIL_CONNECTION_UNAVAILABLE', 'The connection could not be started')
      }

      const { state, hash } = await newGmailOAuthState()
      const { error: stateError } = await admin
        .from('workspace_gmail_oauth_states')
        .insert({
          state_hash: hash,
          workspace_id: workspaceId,
          user_id: user.id,
          expires_at: new Date(Date.now() + GMAIL_OAUTH_STATE_TTL_MS).toISOString(),
        })
      if (stateError) throw new HttpError(503, 'GMAIL_CONNECTION_UNAVAILABLE', 'The connection could not be started')

      return jsonResponse(req, METHODS, 200, {
        success: true,
        authorization_url: gmailAuthorizationUrl(settings, state),
      })
    }

    if (action === 'complete') {
      requireOnlyKeys(body, ['action', 'workspace_id', 'code', 'state'])
      requireManager(access)
      const settings = requireSettings()
      const code = requireString(body.code, 'code', { max: 2048 })
      const state = requireString(body.state, 'state', { min: 20, max: 200 })

      // Single use, and only for the person and workspace that started it.
      // Deleting is the check: a second presentation finds nothing.
      const { data: claimed, error: claimError } = await admin
        .from('workspace_gmail_oauth_states')
        .delete()
        .eq('state_hash', await gmailOAuthStateHash(state))
        .eq('workspace_id', workspaceId)
        .eq('user_id', user.id)
        .gt('expires_at', new Date().toISOString())
        .select('state_hash')
        .maybeSingle()
      if (claimError) throw new HttpError(503, 'GMAIL_CONNECTION_UNAVAILABLE', 'The connection could not be completed')
      if (!claimed) {
        throw new HttpError(400, 'GMAIL_STATE_INVALID', 'That connection attempt has expired. Start again from Connect Gmail')
      }

      const grant = await exchangeGmailAuthorizationCode(settings, code)

      const { data: previous } = await admin
        .from('workspace_gmail_connections')
        .select(CONNECTION_COLUMNS)
        .eq('workspace_id', workspaceId)
        .maybeSingle()

      const encrypted = await encryptGmailRefreshToken(grant.refreshToken)
      const now = new Date().toISOString()
      const { error: storeError } = await admin
        .from('workspace_gmail_connections')
        .upsert({
          workspace_id: workspaceId,
          google_email: grant.email,
          google_subject: grant.subject,
          refresh_token_ciphertext: encrypted.ciphertext,
          refresh_token_iv: encrypted.iv,
          status: 'connected',
          last_error: null,
          last_error_at: null,
          connected_by: user.id,
          connected_at: now,
        }, { onConflict: 'workspace_id' })
      if (storeError) {
        throw new HttpError(503, 'GMAIL_CONNECTION_UNAVAILABLE', 'The Gmail connection could not be saved. Try connecting again')
      }

      // A different Google account replaced the old one: hand the old grant
      // back. The same account is left alone, because revoking its earlier
      // token would end the grant that was just issued.
      if (previous && previous.google_subject !== grant.subject) {
        await releaseGmailGrant(admin, previous)
      }

      await writeAudit(admin, {
        workspaceId,
        actorUserId: user.id,
        action: 'workspace.gmail.connected',
        entityType: 'workspace_gmail_connection',
        entityId: workspaceId,
        metadata: { google_email: grant.email, replaced: Boolean(previous) },
      })
      return jsonResponse(req, METHODS, 200, {
        success: true,
        connection: { connected: true, status: 'connected', google_email: grant.email, connected_at: now },
      })
    }

    if (action === 'test') {
      requireOnlyKeys(body, ['action', 'workspace_id'])
      requireManager(access)
      const test = await sendGmailTestEmail(admin, workspaceId)
      return jsonResponse(req, METHODS, 200, {
        success: true,
        test: { status: test.status, sent_via: test.sentVia },
      })
    }

    requireOnlyKeys(body, ['action', 'workspace_id'])
    if (action !== 'disconnect') {
      throw new HttpError(400, 'UNKNOWN_ACTION', 'That action is not supported')
    }

    const { data: connection, error: readError } = await admin
      .from('workspace_gmail_connections')
      .select(CONNECTION_COLUMNS)
      .eq('workspace_id', workspaceId)
      .maybeSingle()
    if (readError) throw new HttpError(503, 'GMAIL_CONNECTION_UNAVAILABLE', 'The Gmail connection could not be read')
    // The owner, or the person whose mailbox it is whatever their role is now:
    // nobody should need another person's help to stop mail leaving from
    // their own address.
    if (!canManage(access) && !(connection && connection.connected_by === user.id)) {
      throw new HttpError(403, 'WORKSPACE_OWNER_REQUIRED', 'Only the workspace owner can connect or disconnect Gmail')
    }
    if (!connection) return jsonResponse(req, METHODS, 200, { success: true, revoked: false })

    // Revoke first, while the token is still ours to present. Whatever Google
    // answers, the row goes: an owner who asked to disconnect must not keep
    // sending from that mailbox because a revocation call timed out.
    const released = await releaseGmailGrant(admin, connection)
    const { error: deleteError } = await admin
      .from('workspace_gmail_connections')
      .delete()
      .eq('workspace_id', workspaceId)
    if (deleteError) throw new HttpError(503, 'GMAIL_CONNECTION_UNAVAILABLE', 'Gmail could not be disconnected. Try again')

    await writeAudit(admin, {
      workspaceId,
      actorUserId: user.id,
      action: 'workspace.gmail.disconnected',
      entityType: 'workspace_gmail_connection',
      entityId: workspaceId,
      metadata: { google_email: connection.google_email, grant: released },
    })
    return jsonResponse(req, METHODS, 200, { success: true, revoked: released === 'revoked' })
  } catch (error) {
    return errorResponse(req, METHODS, error)
  }
})
