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
  writeAuditOrRefuse,
} from '../_shared/workspaceAuth.ts'
import { checkDomain, DOMAIN_CHECK_COLUMNS } from '../_shared/domainCheck.ts'
import { hostnamePointsAt, readHostname, workspaceTarget } from '../_shared/domainDns.ts'
import {
  createProviderDomain,
  deleteProviderDomain,
  type DomainProvider,
  providerForNewDomains,
  providerOfRow,
} from '../_shared/domainProviders.ts'
import { platformOrigin } from '../_shared/workspaceOrigin.ts'

/**
 * A workspace owner putting their client pages on their own web address.
 *
 * Until now only a platform administrator could attach a hostname
 * (`workspace-domains`), so an agency that wanted its clients to stop seeing
 * the platform's address had to ask, wait for a DNS record to be sent to them,
 * and had no way to see where it had got to. Their client emails and portal
 * stayed on the platform's address in the meantime, and nothing told them.
 * This is the same job, scoped to the caller's own workspace:
 *
 *   status   the workspace's address, the DNS record it needs, and its state
 *   add      register a hostname for this workspace
 *   check    ask the provider now, rather than at the next scheduled check
 *   remove   hand the hostname back
 *
 * `workspace-domains` stays the operator's surface and is not changed by this.
 * The differences here are deliberate: every action names one workspace and is
 * refused outside it, a workspace holds one address through this door, and a
 * hostname somebody else has claimed is refused without saying who holds it.
 *
 * Opening this to owners is what makes hostname ownership a question, and
 * the answer is a DNS target of the workspace's own (`_shared/domainDns.ts`).
 * The record an owner creates names their workspace, so:
 *
 *   - an address goes live only when its record names the workspace holding
 *     it, which a record made for another agency, or left behind by one,
 *     never does;
 *   - typing a hostname in first earns nothing: a caller whose target the
 *     record already names takes the hostname from whoever claimed it;
 *   - nobody without the domain's DNS can take or keep one.
 *
 * Where the platform is not set up to hand those targets out
 * (`CLOUDFLARE_SAAS_CNAME_BASE` unset, or Railway), every agency's record
 * looks the same and `add` falls back to what can be told from outside: a
 * hostname that last served a different workspace is not handed over, and
 * neither is one whose record already points here before anybody added it.
 */
const METHODS = ['POST'] as const
const MAX_HOSTNAME_LENGTH = 253
// agency.co.uk, agency.com.au: a registrable name under a country's second
// level. The browser holds the full list; this is the common shape of it, so
// the rule does not rest on the browser alone.
const COUNTRY_SECOND_LEVELS = new Set(['co', 'com', 'net', 'org', 'gov', 'edu', 'ac'])
// Each attempt may look a name up, register a hostname at the provider and
// release another, whether or not it ends in an address. So attempts are what
// is limited, with room for an owner who mistypes or adds before their record
// has spread.
const MAX_ADD_ATTEMPTS_PER_DAY = 10
const DOMAIN_COLUMNS = 'id,hostname,status,is_primary,dns_record_type,dns_record_name,dns_record_value,last_error,last_checked_at,activated_at,created_at'

// Mirrors normalizeHostname in workspace-domains exactly; the edge contract
// holds the two to the same pattern and the same reserved names.
function normalizeHostname(value: string): string {
  const hostname = value
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//u, '')
    .split('/')[0]
    .split(':')[0]
    .replace(/\.$/u, '')
  if (
    hostname.length < 4
    || hostname.length > MAX_HOSTNAME_LENGTH
    || !/^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/u.test(hostname)
  ) {
    throw new HttpError(400, 'INVALID_HOSTNAME', 'Enter an address such as podcasts.youragency.com')
  }
  if (hostname === 'getonapod.com' || hostname.endsWith('.getonapod.com')) {
    throw new HttpError(400, 'RESERVED_HOSTNAME', 'That address belongs to the platform. Use one on your own domain')
  }
  // A root domain is the one the agency's website and email already run on.
  // An operator can still attach one deliberately; an owner following a setup
  // step is far more likely to be taking their own site down by accident.
  // agency.co.uk is a root too: three labels, the last two a country's own.
  const labels = hostname.split('.')
  const countryRoot = labels.length === 3 && labels[2].length === 2 && COUNTRY_SECOND_LEVELS.has(labels[1])
  if (labels.length < 3 || countryRoot || hostname.startsWith('www.')) {
    throw new HttpError(400, 'SUBDOMAIN_REQUIRED', 'Use a subdomain such as podcasts.youragency.com, not the address your website is on')
  }
  return hostname
}

function canManage(access: WorkspaceFeatureAccess): boolean {
  // An operator viewing a workspace may already attach a domain to it from
  // the operator's own page, so this is no wider than what they hold.
  return access.role === 'owner' || access.role === 'platform_admin'
}

function requireManager(access: WorkspaceFeatureAccess): void {
  if (!canManage(access)) {
    throw new HttpError(403, 'WORKSPACE_OWNER_REQUIRED', 'Only the workspace owner can change the workspace address')
  }
}

// deno-lint-ignore no-explicit-any
type AdminClient = any

/**
 * The workspace a hostname last served, from the append-only audit trail.
 * Null when it has never gone live. The trail outlives the row, which is the
 * point: a removed address leaves nothing else behind to say whose it was.
 *
 * `primary_set` is written only for a serving address, by the check that
 * first finds it live or by an operator choosing it for links. Adding and
 * removing are not counted: anybody can add a hostname they do not control,
 * and that must neither earn a way past the record check below nor keep the
 * domain's real holder out once the claim is gone.
 */
async function lastServedWorkspace(admin: AdminClient, hostname: string): Promise<string | null> {
  const { data, error } = await admin
    .from('workspace_audit_log')
    .select('workspace_id')
    .eq('action', 'workspace.domain.primary_set')
    .eq('metadata->>hostname', hostname)
    .order('created_at', { ascending: false })
    .limit(1)
  if (error) throw new HttpError(503, 'DOMAIN_UNAVAILABLE', 'The workspace address could not be read')
  const row = Array.isArray(data) ? data[0] : null
  return typeof row?.workspace_id === 'string' ? row.workspace_id : null
}

/**
 * The DNS target of this workspace's own, or null where addresses still share
 * one. Railway hands out a target per hostname already.
 */
function ownTargetFor(provider: DomainProvider, workspaceId: string): Promise<string | null> {
  return provider === 'cloudflare' ? workspaceTarget(workspaceId) : Promise.resolve(null)
}

/**
 * Take one of the day's attempts, or refuse.
 *
 * Written before anything outside the database is touched, and counted after
 * it is written. Counting successes let a caller whose attempts all failed
 * (and each failure had still registered and released a provider hostname)
 * go round as often as they liked. Counting before writing would let a burst
 * of requests all read the same total. An attempt that cannot be recorded is
 * not made.
 */
async function reserveAddAttempt(admin: AdminClient, workspaceId: string, actorUserId: string, hostname: string): Promise<void> {
  await writeAuditOrRefuse(admin, {
    workspaceId,
    actorUserId,
    action: 'workspace.domain.add_attempted',
    entityType: 'workspace',
    entityId: workspaceId,
    metadata: { hostname },
  })
  const { count, error } = await admin
    .from('workspace_audit_log')
    .select('id', { count: 'exact', head: true })
    .eq('workspace_id', workspaceId)
    .eq('action', 'workspace.domain.add_attempted')
    .gte('created_at', new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString())
  // A total that cannot be read is not a total under the limit.
  if (error || typeof count !== 'number') {
    throw new HttpError(503, 'DOMAIN_UNAVAILABLE', 'The workspace address could not be read')
  }
  if (count > MAX_ADD_ATTEMPTS_PER_DAY) {
    throw new HttpError(429, 'DOMAIN_RATE_LIMITED', 'That is a lot of address changes for one day. Try again tomorrow, or contact support')
  }
}

function platformHost(): string {
  return new URL(platformOrigin()).hostname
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
    // Seeing the address and taking it away must outlive the subscription: a
    // lapsed workspace still holds somebody's hostname. Attaching one is a
    // feature like any other.
    const access = await requireWorkspaceFeatureAccess(context, workspaceId, {
      billingRecovery: action !== 'add',
    })
    if (access.role === 'member') {
      throw new HttpError(403, 'WORKSPACE_MANAGER_REQUIRED', 'Workspace settings are managed by owners and admins')
    }

    if (action === 'status') {
      requireOnlyKeys(body, ['action', 'workspace_id'])
      const { data, error } = await admin
        .from('workspace_domains')
        .select(DOMAIN_COLUMNS)
        .eq('workspace_id', workspaceId)
        // The address links are built from first, then the newest.
        .order('is_primary', { ascending: false })
        .order('created_at', { ascending: false })
      if (error) throw new HttpError(503, 'DOMAIN_UNAVAILABLE', 'The workspace address could not be read')
      return jsonResponse(req, METHODS, 200, {
        success: true,
        can_manage: canManage(access),
        // The address client links use until the workspace's own is serving.
        platform_host: platformHost(),
        // The record that proves a hostname is this workspace's, known before
        // any address is added. Null where addresses share one target.
        cname_target: await ownTargetFor(providerForNewDomains(), workspaceId),
        domains: data ?? [],
      })
    }

    if (action === 'add') {
      requireOnlyKeys(body, ['action', 'workspace_id', 'hostname'])
      requireManager(access)
      const hostname = normalizeHostname(
        requireString(body.hostname, 'hostname', { max: MAX_HOSTNAME_LENGTH + 16 }),
      )
      const operator = access.role === 'platform_admin'

      // One address per workspace through this door. A second one would wait
      // for a deliberate "use for links" click that only the operator's page
      // has, and would sit registered at the provider doing nothing.
      const { data: held, error: heldError } = await admin
        .from('workspace_domains')
        .select('id')
        .eq('workspace_id', workspaceId)
        .limit(1)
      if (heldError) throw new HttpError(503, 'DOMAIN_UNAVAILABLE', 'The workspace address could not be read')
      if (Array.isArray(held) && held.length > 0) {
        throw new HttpError(409, 'DOMAIN_LIMIT_REACHED', 'This workspace already has an address. Remove it before adding a different one')
      }

      // Everything from here asks something outside the database.
      if (!operator) await reserveAddAttempt(admin, workspaceId, user.id, hostname)

      const provider = providerForNewDomains()
      const ownTarget = await ownTargetFor(provider, workspaceId)
      if (ownTarget) {
        // The record handed out below is only any use if the platform's
        // wildcard record is behind it. Without one, say so now rather than
        // send an owner to their DNS host with a value that leads nowhere.
        const reachable = await readHostname(ownTarget).then((reading) => reading.addresses.length > 0).catch(() => false)
        if (!reachable) {
          throw new HttpError(503, 'DOMAIN_SETUP_INCOMPLETE', 'Adding an address is not available right now. Contact support')
        }
      }

      // Claimed already? The answer never says by whom: the holder is another
      // agency.
      const { data: existing, error: existingError } = await admin
        .from('workspace_domains')
        .select('id,workspace_id,status,provider,provider_domain_id')
        .eq('hostname', hostname)
        .maybeSingle()
      if (existingError) throw new HttpError(503, 'DOMAIN_UNAVAILABLE', 'The workspace address could not be read')
      if (existing) {
        // A claim is only a claim. With targets of their own, the domain's
        // record says which workspace its holder means, so a caller whose
        // target the record already names takes the hostname, and one whose
        // it does not is refused. Typing a hostname first earns nothing, and
        // nobody without the domain's DNS can take one. An address an operator
        // turned off stays the operator's to release.
        if (!ownTarget || existing.status === 'disabled' || existing.workspace_id === workspaceId) {
          throw new HttpError(409, 'HOSTNAME_TAKEN', 'That address is already in use. If it is yours, contact support')
        }
        const named = await readHostname(hostname).then((reading) => reading.aliases.includes(ownTarget)).catch(() => null)
        if (named === null) {
          throw new HttpError(503, 'DOMAIN_UNVERIFIABLE', 'That address could not be checked just now. Try again in a minute')
        }
        if (!named) {
          throw new HttpError(409, 'HOSTNAME_TAKEN', 'That address is already claimed. If the domain is yours, create the DNS record shown, wait a few minutes, then add it again')
        }
        if (existing.provider_domain_id) {
          await deleteProviderDomain(providerOfRow(existing.provider), existing.provider_domain_id)
        }
        const { error: displaceError } = await admin
          .from('workspace_domains')
          .delete()
          .eq('id', existing.id)
          .eq('hostname', hostname)
        if (displaceError) throw new HttpError(500, 'DOMAIN_ADD_FAILED', 'The address could not be saved. Try again')
        // Written on the workspace that lost it, and silent about who took it.
        await writeAudit(admin, {
          workspaceId: existing.workspace_id,
          actorUserId: user.id,
          action: 'workspace.domain.displaced',
          entityType: 'workspace_domain',
          entityId: existing.id,
          metadata: { hostname, reason: 'The DNS record names another workspace' },
        })
      }

      // Without targets of their own, every agency's record looks the same,
      // and what follows is the best that can be said from the outside.
      // Live for somebody else before? Then it is theirs to hand over, not
      // this caller's to take. An operator moves one deliberately, from the
      // operator's page.
      const lastHolder = operator || ownTarget ? workspaceId : await lastServedWorkspace(admin, hostname)
      if (lastHolder && lastHolder !== workspaceId) {
        throw new HttpError(409, 'HOSTNAME_REVIEW_REQUIRED', 'That address needs a manual check before it can be added. Contact support')
      }

      const created = await createProviderDomain(provider, hostname)
      // The record is only handed out below, so a hostname that already
      // points here was set up for some earlier claim. Whoever asks first
      // would go live on it at once. The workspace it last served may take it
      // back; anybody else removes the record first, which only the domain's
      // real holder can do. With a target of its own the question does not
      // arise: a record made for anybody else never proves this workspace.
      if (lastHolder !== workspaceId && created.dnsRecordValue) {
        const alreadyPointed = await hostnamePointsAt(hostname, created.dnsRecordValue).catch(() => null)
        if (alreadyPointed !== false) {
          await deleteProviderDomain(provider, created.id).catch(() => undefined)
          if (alreadyPointed === null) {
            throw new HttpError(503, 'DOMAIN_UNVERIFIABLE', 'That address could not be checked just now. Try again in a minute')
          }
          throw new HttpError(409, 'HOSTNAME_ALREADY_POINTED', 'That address already has a DNS record pointing here. Remove the record at your DNS host, add the address again, then create the record shown')
        }
      }

      const { data: inserted, error: insertError } = await admin
        .from('workspace_domains')
        .insert({
          workspace_id: workspaceId,
          hostname,
          status: 'awaiting_dns',
          provider,
          provider_domain_id: created.id,
          dns_record_type: created.dnsRecordType,
          dns_record_name: created.dnsRecordName,
          // The workspace's own target where there is one. The shared check
          // will not call the address live until the record names it.
          dns_record_value: ownTarget ?? created.dnsRecordValue,
        })
        .select(DOMAIN_COLUMNS)
        .maybeSingle()
      if (insertError || !inserted) {
        // The provider holds a hostname this database will not serve. Hand it
        // back rather than leaving an orphan that blocks the name for good.
        await deleteProviderDomain(provider, created.id).catch(() => undefined)
        throw new HttpError(500, 'DOMAIN_ADD_FAILED', 'The address could not be saved. Try again')
      }

      // The one-address check above is a read, and two requests can both pass
      // it. Look again now that the row exists: the earliest row stands, and
      // a later one undoes itself. Both requests see the same order, so they
      // cannot both keep theirs or both give way.
      const { data: rows, error: rowsError } = await admin
        .from('workspace_domains')
        .select('id')
        .eq('workspace_id', workspaceId)
        .order('created_at', { ascending: true })
        .order('id', { ascending: true })
      if (rowsError || !Array.isArray(rows) || rows[0]?.id !== inserted.id) {
        await admin.from('workspace_domains').delete().eq('workspace_id', workspaceId).eq('id', inserted.id)
        await deleteProviderDomain(provider, created.id).catch(() => undefined)
        // Not knowing is not the same as losing: say which it was.
        if (rowsError || !Array.isArray(rows)) {
          throw new HttpError(500, 'DOMAIN_ADD_FAILED', 'The address could not be saved. Try again')
        }
        throw new HttpError(409, 'DOMAIN_LIMIT_REACHED', 'This workspace already has an address. Remove it before adding a different one')
      }

      await writeAudit(admin, {
        workspaceId,
        actorUserId: user.id,
        action: 'workspace.domain.added',
        entityType: 'workspace_domain',
        entityId: inserted.id,
        metadata: { hostname, by: access.role, ...(existing ? { displaced: true } : {}) },
      })
      return jsonResponse(req, METHODS, 200, { success: true, domain: inserted })
    }

    // Every read and write below names this workspace as well as the domain,
    // so a domain id from another workspace finds nothing to act on.
    requireOnlyKeys(body, ['action', 'workspace_id', 'domain_id'])
    const domainId = requireUuid(body.domain_id, 'domain_id')

    if (action === 'check') {
      const { data: domain, error: domainError } = await admin
        .from('workspace_domains')
        .select(DOMAIN_CHECK_COLUMNS)
        .eq('workspace_id', workspaceId)
        .eq('id', domainId)
        .maybeSingle()
      if (domainError) throw new HttpError(503, 'DOMAIN_UNAVAILABLE', 'The workspace address could not be read')
      if (!domain || !domain.provider_domain_id) {
        throw new HttpError(404, 'DOMAIN_NOT_FOUND', 'That address is not set up for this workspace')
      }
      if (domain.status === 'disabled') {
        throw new HttpError(409, 'DOMAIN_DISABLED', 'That address has been turned off. Contact support')
      }
      const { status } = await checkDomain(admin, domain, user.id, writeAudit)
      return jsonResponse(req, METHODS, 200, { success: true, status })
    }

    if (action !== 'remove') {
      throw new HttpError(400, 'UNKNOWN_ACTION', 'That action is not supported')
    }
    requireManager(access)
    const { data: domain, error: domainError } = await admin
      .from('workspace_domains')
      .select('id,hostname,status,provider,provider_domain_id')
      .eq('workspace_id', workspaceId)
      .eq('id', domainId)
      .maybeSingle()
    if (domainError) throw new HttpError(503, 'DOMAIN_UNAVAILABLE', 'The workspace address could not be read')
    if (!domain) throw new HttpError(404, 'DOMAIN_NOT_FOUND', 'That address is not set up for this workspace')
    // An operator turned this one off. Removing it and adding it again would
    // turn it back on, so that stays the operator's to undo.
    if (domain.status === 'disabled' && access.role !== 'platform_admin') {
      throw new HttpError(409, 'DOMAIN_DISABLED', 'That address has been turned off. Contact support')
    }

    if (domain.provider_domain_id) {
      await deleteProviderDomain(providerOfRow(domain.provider), domain.provider_domain_id)
    }
    const { error: deleteError } = await admin
      .from('workspace_domains')
      .delete()
      .eq('workspace_id', workspaceId)
      .eq('id', domainId)
    if (deleteError) throw new HttpError(500, 'DOMAIN_REMOVE_FAILED', 'The address could not be removed')

    await writeAudit(admin, {
      workspaceId,
      actorUserId: user.id,
      action: 'workspace.domain.removed',
      entityType: 'workspace_domain',
      entityId: domainId,
      metadata: { hostname: domain.hostname, by: access.role },
    })
    return jsonResponse(req, METHODS, 200, { success: true })
  } catch (error) {
    return errorResponse(req, METHODS, error)
  }
})
