import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'

import {
  errorResponse,
  HttpError,
  jsonResponse,
  optionsResponse,
  parseJsonObject,
  requireAuthenticatedUser,
  requireOnlyKeys,
  requireUuid,
  requireWorkspaceFeatureAccess,
  type WorkspaceFeatureAccess,
  writeAudit,
} from '../_shared/workspaceAuth.ts'
import {
  checkSmtpMailbox,
  encryptSmtpPassword,
  normalizeSmtpSettings,
  retireSmtpConnectionIfOrphaned,
  sendSmtpTestEmail,
} from '../_shared/smtpConnection.ts'
import { validEmailAddress } from '../_shared/appEmail.ts'

/**
 * Connects a workspace owner's own mailbox, when it is not a Gmail account,
 * so the emails their clients receive come from the owner's address rather
 * than the platform mailbox.
 *
 *   status      which mailbox is connected, and whether this caller may change it
 *   connect     sign in to the mail server once, then store the connection
 *   test        send the owner one email from the connected mailbox
 *   disconnect  forget the connection and its password
 *
 * The owner decides this and nobody else: the connection sends mail in their
 * name from their own mailbox. Admins may see the state; they cannot change
 * it. A platform administrator viewing a tenant cannot either, because
 * platform access never extends to acting as that workspace's owner.
 *
 * The password goes in once and never comes back out: no action returns it,
 * and nothing here logs it.
 */
const METHODS = ['POST'] as const
// Never the password columns: nothing in this function needs them.
const CONNECTION_COLUMNS = 'workspace_id,host,port,username,from_email,status,last_error,last_error_at,last_sent_at,connected_at,connected_by'

function canManage(access: WorkspaceFeatureAccess): boolean {
  // The default workspace is the platform's own, and its administrators hold
  // the owner's settings there (see workspaceRole.ts).
  return access.role === 'owner' || (access.role === 'platform_admin' && access.workspace.is_default === true)
}

function requireManager(access: WorkspaceFeatureAccess): void {
  if (!canManage(access)) {
    throw new HttpError(403, 'WORKSPACE_OWNER_REQUIRED', 'Only the workspace owner can connect or disconnect a mailbox')
  }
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
    // workspace whose plan lapsed still holds somebody's mailbox password,
    // and they have to be able to take it back. Making a new connection is a
    // feature like any other.
    const access = await requireWorkspaceFeatureAccess(context, workspaceId, {
      billingRecovery: action === 'status' || action === 'disconnect',
    })
    if (access.role === 'member' && action !== 'disconnect') {
      throw new HttpError(403, 'WORKSPACE_MANAGER_REQUIRED', 'Workspace settings are managed by owners and admins')
    }

    if (action === 'status') {
      requireOnlyKeys(body, ['action', 'workspace_id'])
      const { data: found, error } = await admin
        .from('workspace_smtp_connections')
        .select(CONNECTION_COLUMNS)
        .eq('workspace_id', workspaceId)
        .maybeSingle()
      if (error) throw new HttpError(503, 'MAILBOX_CONNECTION_UNAVAILABLE', 'The mailbox connection could not be read')
      // A connection made by somebody who no longer owns the workspace is
      // forgotten here as well as at send time, so the card never shows a
      // former owner's address as the one in use.
      let row = found
      if (row && await retireSmtpConnectionIfOrphaned(admin, row) === 'retired') {
        await writeAudit(admin, {
          workspaceId,
          actorUserId: null,
          action: 'workspace.mailbox.retired',
          entityType: 'workspace_smtp_connection',
          entityId: workspaceId,
          metadata: { from_email: row.from_email, reason: 'connector_no_longer_owner' },
        })
        row = null
      }
      // A workspace sends from one mailbox. While Gmail is connected this
      // kind is not offered, and the card says where to look instead.
      const [{ data: contact }, { data: gmail }] = await Promise.all([
        admin.from('workspaces').select('client_contact_email').eq('id', workspaceId).maybeSingle(),
        admin.from('workspace_gmail_connections').select('workspace_id').eq('workspace_id', workspaceId).maybeSingle(),
      ])
      return jsonResponse(req, METHODS, 200, {
        success: true,
        connection: {
          can_manage: canManage(access),
          connected: row?.status === 'connected',
          status: row?.status ?? null,
          host: row?.host ?? null,
          username: row?.username ?? null,
          from_email: row?.from_email ?? null,
          connected_at: row?.connected_at ?? null,
          last_error: row?.last_error ?? null,
          last_error_at: row?.last_error_at ?? null,
          // Null until this mailbox has sent a message.
          last_sent_at: row?.last_sent_at ?? null,
          reply_to: validEmailAddress(contact?.client_contact_email),
          gmail_connected: Boolean(gmail),
        },
      })
    }

    if (action === 'connect') {
      requireOnlyKeys(body, ['action', 'workspace_id', 'host', 'username', 'password', 'from_email'])
      requireManager(access)
      const settings = normalizeSmtpSettings({
        host: body.host,
        username: body.username,
        password: body.password,
        from_email: body.from_email,
      })

      const { data: gmail, error: gmailError } = await admin
        .from('workspace_gmail_connections')
        .select('workspace_id')
        .eq('workspace_id', workspaceId)
        .maybeSingle()
      if (gmailError) throw new HttpError(503, 'MAILBOX_CONNECTION_UNAVAILABLE', 'The mailbox could not be connected. Try again')
      if (gmail) {
        throw new HttpError(409, 'GMAIL_CONNECTED', 'This workspace sends from a Gmail account. Disconnect Gmail first to use another mailbox')
      }

      // Signed in to for real before anything is stored: a connection that
      // cannot send is worse than none, because it would look connected.
      await checkSmtpMailbox(settings)

      const { data: previous } = await admin
        .from('workspace_smtp_connections')
        .select('workspace_id')
        .eq('workspace_id', workspaceId)
        .maybeSingle()
      const encrypted = await encryptSmtpPassword(settings.password)
      const now = new Date().toISOString()
      const { error: storeError } = await admin
        .from('workspace_smtp_connections')
        .upsert({
          workspace_id: workspaceId,
          host: settings.host,
          port: settings.port,
          username: settings.username,
          from_email: settings.fromEmail,
          password_ciphertext: encrypted.ciphertext,
          password_iv: encrypted.iv,
          status: 'connected',
          last_error: null,
          last_error_at: null,
          last_sent_at: null,
          connected_by: user.id,
          connected_at: now,
        }, { onConflict: 'workspace_id' })
      if (storeError) {
        throw new HttpError(503, 'MAILBOX_CONNECTION_UNAVAILABLE', 'The mailbox could not be saved. Try connecting again')
      }

      await writeAudit(admin, {
        workspaceId,
        actorUserId: user.id,
        action: 'workspace.mailbox.connected',
        entityType: 'workspace_smtp_connection',
        entityId: workspaceId,
        metadata: { from_email: settings.fromEmail, host: settings.host, replaced: Boolean(previous) },
      })
      return jsonResponse(req, METHODS, 200, {
        success: true,
        connection: { connected: true, status: 'connected', from_email: settings.fromEmail, connected_at: now },
      })
    }

    if (action === 'test') {
      requireOnlyKeys(body, ['action', 'workspace_id'])
      requireManager(access)
      const test = await sendSmtpTestEmail(admin, workspaceId)
      return jsonResponse(req, METHODS, 200, {
        success: true,
        test: { status: test.status, reason: test.reason },
      })
    }

    requireOnlyKeys(body, ['action', 'workspace_id'])
    if (action !== 'disconnect') {
      throw new HttpError(400, 'UNKNOWN_ACTION', 'That action is not supported')
    }

    const { data: connection, error: readError } = await admin
      .from('workspace_smtp_connections')
      .select(CONNECTION_COLUMNS)
      .eq('workspace_id', workspaceId)
      .maybeSingle()
    if (readError) throw new HttpError(503, 'MAILBOX_CONNECTION_UNAVAILABLE', 'The mailbox connection could not be read')
    // The owner, or the person whose mailbox it is whatever their role is now:
    // nobody should need another person's help to stop mail leaving from
    // their own address.
    if (!canManage(access) && !(connection && connection.connected_by === user.id)) {
      throw new HttpError(403, 'WORKSPACE_OWNER_REQUIRED', 'Only the workspace owner can connect or disconnect a mailbox')
    }
    if (!connection) return jsonResponse(req, METHODS, 200, { success: true, disconnected: false })

    const { error: deleteError } = await admin
      .from('workspace_smtp_connections')
      .delete()
      .eq('workspace_id', workspaceId)
    if (deleteError) throw new HttpError(503, 'MAILBOX_CONNECTION_UNAVAILABLE', 'The mailbox could not be disconnected. Try again')

    await writeAudit(admin, {
      workspaceId,
      actorUserId: user.id,
      action: 'workspace.mailbox.disconnected',
      entityType: 'workspace_smtp_connection',
      entityId: workspaceId,
      metadata: { from_email: connection.from_email },
    })
    return jsonResponse(req, METHODS, 200, { success: true, disconnected: true })
  } catch (error) {
    return errorResponse(req, METHODS, error)
  }
})
