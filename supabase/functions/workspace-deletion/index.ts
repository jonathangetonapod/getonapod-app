import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'

import { HttpError } from '../_shared/httpError.ts'
import { decryptInstantlyApiKey } from '../_shared/instantly.ts'
import { type OutreachProvider, OutreachProviderError } from '../_shared/outreachProvider.ts'
import { createOutreachProvider, requireProviderKind } from '../_shared/outreachProviderFactory.ts'
import { deleteProviderDomain, providerOfRow } from '../_shared/domainProviders.ts'
import { releaseGmailGrant } from '../_shared/gmailConnection.ts'
import {
  createAdminClient,
  errorResponse,
  jsonResponse,
  optionalString,
  optionsResponse,
  parseJsonObject,
  requireAuthenticatedUser,
  requireOnlyKeys,
  requireUuid,
  requireWorkspaceFeatureAccess,
  writeAudit,
} from '../_shared/workspaceAuth.ts'

const METHODS = ['POST', 'OPTIONS'] as const

/**
 * Delete a workspace, and undo it while there is still time.
 *
 * The order here is the whole function. A workspace holds state in four places
 * that this database cannot reach — a Stripe subscription, Instantly campaigns
 * mid-flight, domains provisioned at Railway or Cloudflare, and Auth users —
 * and every one of them is keyed by an id stored on the rows being deleted.
 * Settle them first or lose the ability to settle them at all.
 *
 * Not every failure weighs the same, so they are not all handled the same:
 *
 *   Stripe   — abort. Revoking access while the card keeps being charged is the
 *              worst outcome available, and it is the one nobody notices until
 *              the next statement.
 *   Instantly — abort. Campaigns left running send mail on behalf of a client
 *              who has left, from the customer's own mailboxes, with nothing in
 *              the product still showing it happening.
 *   Domains  — record and continue. A stranded custom domain costs a little
 *              money and serves a workspace that now refuses every request. It
 *              is worth a line in the audit, not a blocked deletion.
 *
 *   Gmail    — record and continue, after the mark. The owner's permission to
 *              send from their own mailbox is handed back to Google once the
 *              workspace is closed, never before: a deletion that failed
 *              earlier must leave a working workspace exactly as it was.
 *   Mailbox  — record and continue, after the mark, for the same reason. The
 *              stored password to a mailbox that is not Gmail is deleted.
 *
 * Marking comes after everything that can refuse, because it is the step that
 * cannot be retried from the outside once the identifiers are gone.
 */
serve(async (req) => {
  if (req.method === 'OPTIONS') return optionsResponse(req, METHODS)

  try {
    const context = await requireAuthenticatedUser(req)
    const body = await parseJsonObject(req, 4_096)
    requireOnlyKeys(body, ['action', 'workspace_id', 'reason'])

    const action = body.action
    if (action !== 'delete' && action !== 'restore') {
      throw new HttpError(400, 'ACTION_INVALID', 'Unknown action')
    }

    const workspaceId = requireUuid(body.workspace_id, 'workspace_id')
    const admin = createAdminClient()

    const { data: workspace, error: workspaceError } = await admin
      .from('workspaces')
      .select('id,name,slug,status,is_default,purge_after')
      .eq('id', workspaceId)
      .maybeSingle()

    if (workspaceError) {
      throw new HttpError(500, 'WORKSPACE_LOOKUP_FAILED', 'The workspace could not be read')
    }
    if (!workspace) {
      throw new HttpError(404, 'WORKSPACE_NOT_FOUND', 'Workspace not found')
    }

    /*
     * Who may do this. An owner may close their own workspace; a platform admin
     * may close anyone's.
     *
     * Restoring is deliberately platform-admin only, and not because owners are
     * not trusted with it: marking a workspace deleted revokes their access in
     * the same statement, so by the time they want it back they cannot sign in
     * to ask. Someone on this side has to do it either way.
     */
    const platformAdmin = context.platformAdmin === true
    if (!platformAdmin) {
      if (action === 'restore') {
        throw new HttpError(
          403,
          'RESTORE_REQUIRES_PLATFORM_ADMIN',
          'Contact Get On A Pod support to restore this workspace',
        )
      }

      // The same gate every other tenant mutation passes: a fresh credential,
      // a token issued after the workspace's and the membership's access
      // epochs, and an active membership. Checking only the membership row let
      // a session the platform had already cut off (password reset, rotated
      // credential, bumped epoch) still close the workspace and cancel its
      // Stripe subscription. billingRecovery: an owner whose subscription has
      // lapsed may still close the workspace rather than pay to leave it.
      const access = await requireWorkspaceFeatureAccess(context, workspaceId, { billingRecovery: true })
      if (access.role !== 'owner') {
        throw new HttpError(403, 'OWNER_REQUIRED', 'Only the workspace owner can delete it')
      }
    }

    if (action === 'restore') {
      const { data: restored, error: restoreError } = await admin.rpc('restore_workspace_v1', {
        p_workspace_id: workspaceId,
        p_actor_user_id: context.user.id,
      })
      if (restoreError) {
        const message = (restoreError.message ?? '').toLowerCase()
        if (message.includes('recovery window')) {
          throw new HttpError(
            410,
            'RECOVERY_WINDOW_PASSED',
            'This workspace is past the point where it can be brought back',
          )
        }
        if (message.includes('only a deleted')) {
          throw new HttpError(409, 'WORKSPACE_NOT_DELETED', 'This workspace is not deleted')
        }
        throw new HttpError(500, 'RESTORE_FAILED', 'The workspace could not be restored')
      }

      await writeAudit(admin, {
        workspaceId,
        actorUserId: context.user.id,
        action: 'workspace.restored',
        entityType: 'workspace',
        entityId: workspaceId,
        metadata: { name: workspace.name },
      })

      return jsonResponse(req, METHODS, 200, { workspace: restored })
    }

    if (workspace.is_default) {
      throw new HttpError(409, 'DEFAULT_WORKSPACE', 'The default workspace cannot be deleted')
    }
    if (workspace.status === 'deleted') {
      // Already on its way out. Saying so is friendlier than tearing down a
      // second time against ids that are already settled.
      return jsonResponse(req, METHODS, 200, { workspace, already_deleted: true })
    }

    const reason = optionalString(body.reason, 'reason', 500)

    // ---------------------------------------------------------------------
    // 1. The outreach provider (Instantly, Email Bison or ReachInbox). Abort on failure.
    //
    // Sending is paused before billing is cancelled because a pause can be
    // undone and a cancellation cannot: with the order reversed, an Instantly
    // failure left the subscription gone while the workspace stayed live.
    // ---------------------------------------------------------------------
    const { data: integration } = await admin
      .from('workspace_instantly_integrations')
      .select('api_key_ciphertext,api_key_iv,provider,provider_base_url')
      .eq('workspace_id', workspaceId)
      .maybeSingle()

    let campaignsPaused = 0
    if (integration?.api_key_ciphertext && integration?.api_key_iv) {
      // The client's own campaigns AND the extra ones this app built for them
      // (provisioned links): both send pitches written here.
      const [{ data: campaigns, error: campaignsError }, { data: links, error: linksError }] = await Promise.all([
        admin
          .from('workspace_client_campaigns')
          .select('instantly_campaign_id')
          .eq('workspace_id', workspaceId)
          .not('instantly_campaign_id', 'is', null),
        admin
          .from('client_instantly_campaign_links')
          .select('instantly_campaign_id')
          .eq('workspace_id', workspaceId)
          .not('provisioned_at', 'is', null),
      ])
      if (campaignsError || linksError) {
        throw new HttpError(
          502,
          'OUTREACH_STOP_FAILED',
          'The campaigns to stop could not be listed, so nothing was deleted. Try again',
        )
      }

      const ids = [...new Set([...(campaigns ?? []), ...(links ?? [])]
        .map((row) => row.instantly_campaign_id)
        .filter((id): id is string => typeof id === 'string' && id.length > 0))]

      if (ids.length > 0) {
        let provider: OutreachProvider
        try {
          const apiKey = await decryptInstantlyApiKey({
            ciphertext: integration.api_key_ciphertext,
            iv: integration.api_key_iv,
          })
          provider = await createOutreachProvider(
            requireProviderKind(integration.provider ?? 'instantly'),
            apiKey,
            integration.provider_base_url ?? null,
          )
        } catch {
          throw new HttpError(
            502,
            'OUTREACH_STOP_FAILED',
            'Sending could not be stopped, so nothing was deleted. Contact us',
          )
        }

        for (const id of ids) {
          try {
            await provider.pauseCampaign(id)
            campaignsPaused += 1
          } catch (error) {
            // Deleted at the provider already: nothing is sending from it, so
            // it must not hold the whole deletion hostage.
            if (error instanceof OutreachProviderError && error.status === 404) continue
            // One campaign left running is one client still being mailed on
            // behalf of an agency that has closed. That is not a partial
            // success, so it stops here with everything still intact.
            throw new HttpError(
              502,
              'OUTREACH_STOP_FAILED',
              'Sending could not be stopped for every campaign, so nothing was deleted. Try again',
            )
          }
        }
      }
    }

    // ---------------------------------------------------------------------
    // 2. Stripe. Abort on failure.
    // ---------------------------------------------------------------------
    const { data: billing } = await admin
      .from('workspace_billing_profiles')
      .select('stripe_subscription_id')
      .eq('workspace_id', workspaceId)
      .maybeSingle()

    const subscriptionId = typeof billing?.stripe_subscription_id === 'string'
      ? billing.stripe_subscription_id.trim()
      : ''

    if (subscriptionId) {
      const stripeKey = Deno.env.get('STRIPE_SECRET_KEY')?.trim()
      if (!stripeKey) {
        throw new HttpError(
          503,
          'BILLING_UNAVAILABLE',
          'Billing is not configured, so the subscription cannot be ended. Nothing was deleted; sending was paused and can be resumed from each campaign',
        )
      }

      // Cancels now rather than at period end: the workspace stops working the
      // moment this returns, so billing for the remainder would be for nothing.
      const cancelled = await fetch(
        `https://api.stripe.com/v1/subscriptions/${encodeURIComponent(subscriptionId)}`,
        {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${stripeKey}` },
          signal: AbortSignal.timeout(20_000),
        },
      ).catch(() => null)

      // A subscription Stripe no longer has is already in the state we want.
      if (!cancelled || (!cancelled.ok && cancelled.status !== 404)) {
        throw new HttpError(
          502,
          'SUBSCRIPTION_CANCEL_FAILED',
          'The subscription could not be ended, so nothing was deleted. Sending was paused and can be resumed from each campaign. Try again',
        )
      }
    }

    // ---------------------------------------------------------------------
    // 3. Domains. Recorded, not fatal.
    // ---------------------------------------------------------------------
    const { data: domains } = await admin
      .from('workspace_domains')
      .select('id,hostname,provider,provider_domain_id')
      .eq('workspace_id', workspaceId)

    const strandedDomains: string[] = []
    for (const domain of domains ?? []) {
      if (typeof domain.provider_domain_id !== 'string' || !domain.provider_domain_id) continue
      try {
        await deleteProviderDomain(providerOfRow(domain.provider), domain.provider_domain_id)
      } catch {
        strandedDomains.push(String(domain.hostname ?? domain.id))
      }
    }

    // ---------------------------------------------------------------------
    // 4. Mark it. Access ends here.
    // ---------------------------------------------------------------------
    const { data: deleted, error: deleteError } = await admin.rpc('begin_workspace_deletion_v1', {
      p_workspace_id: workspaceId,
      p_actor_user_id: context.user.id,
      p_reason: reason ?? null,
    })
    if (deleteError) {
      throw new HttpError(500, 'DELETE_FAILED', 'The workspace could not be closed')
    }

    // ---------------------------------------------------------------------
    // 5. The owner's Gmail. Recorded, not fatal.
    //
    // After the mark, so a deletion that failed above leaves a live workspace
    // still sending from its own address. A closed workspace sends nothing,
    // and a permission to send from somebody's personal mailbox is not ours to
    // keep through the recovery window: restoring means connecting again.
    // ---------------------------------------------------------------------
    let gmailGrant: 'none' | 'revoked' | 'shared' | 'unconfirmed' = 'none'
    try {
      const { data: gmail } = await admin
        .from('workspace_gmail_connections')
        .select('workspace_id,google_subject,refresh_token_ciphertext,refresh_token_iv')
        .eq('workspace_id', workspaceId)
        .maybeSingle()
      if (gmail) {
        gmailGrant = await releaseGmailGrant(admin, gmail)
        const { error: gmailDeleteError } = await admin
          .from('workspace_gmail_connections')
          .delete()
          .eq('workspace_id', workspaceId)
        if (gmailDeleteError) gmailGrant = 'unconfirmed'
      }
    } catch {
      gmailGrant = 'unconfirmed'
    }

    // ---------------------------------------------------------------------
    // 6. A mailbox that is not Gmail. Recorded, not fatal.
    //
    // The same reasoning: the password to somebody's mailbox is not ours to
    // keep through the recovery window. The row would only go when the
    // workspace is finally purged, so it goes now.
    // ---------------------------------------------------------------------
    let mailboxConnection: 'none' | 'deleted' | 'unconfirmed' = 'none'
    try {
      const { data: removedMailbox, error: mailboxDeleteError } = await admin
        .from('workspace_smtp_connections')
        .delete()
        .eq('workspace_id', workspaceId)
        .select('workspace_id')
      if (mailboxDeleteError) mailboxConnection = 'unconfirmed'
      else if (Array.isArray(removedMailbox) && removedMailbox.length > 0) mailboxConnection = 'deleted'
    } catch {
      mailboxConnection = 'unconfirmed'
    }

    await writeAudit(admin, {
      workspaceId,
      actorUserId: context.user.id,
      action: 'workspace.deleted',
      entityType: 'workspace',
      entityId: workspaceId,
      metadata: {
        name: workspace.name,
        by_platform_admin: platformAdmin,
        subscription_cancelled: Boolean(subscriptionId),
        campaigns_paused: campaignsPaused,
        // Written down because nothing else will notice: these still exist at
        // the provider and still cost money.
        stranded_domains: strandedDomains,
        gmail_grant: gmailGrant,
        mailbox_connection: mailboxConnection,
        reason: reason ?? null,
      },
    })

    return jsonResponse(req, METHODS, 200, {
      workspace: deleted,
      campaigns_paused: campaignsPaused,
      stranded_domains: strandedDomains,
    })
  } catch (error) {
    return errorResponse(req, METHODS, error)
  }
})
